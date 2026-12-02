import { parse } from 'yaml';

const origin = 'https://www.skills.sh';
const resultLimit = 12;
const keyPart = /^[a-z0-9][a-z0-9._-]{0,100}$/i;
const maxResponseBytes = 8 * 1024 * 1024;

export interface CatalogSkill {
  id: string;
  name: string;
  source: string;
  installs: number;
  url: string;
  description: string | null;
}

export interface SkillSnapshot {
  files: { path: string; contents: string }[];
  hash: string;
}

export class CatalogError extends Error {
  readonly code: 'invalid-query' | 'invalid-id' | 'unavailable' | 'source-unavailable';

  constructor(code: CatalogError['code']) {
    super(code);
    this.code = code;
  }
}

export class SkillsCatalog {
  private readonly fetchFromNetwork: typeof fetch;

  constructor(fetchFromNetwork: typeof fetch = fetch) {
    this.fetchFromNetwork = fetchFromNetwork;
  }

  async search(query: string, signal?: AbortSignal): Promise<CatalogSkill[]> {
    const q = query.trim();
    if (q.length < 2 || q.length > 150) {
      throw new CatalogError('invalid-query');
    }

    const payload = await this.get('/api/search', { q, limit: String(resultLimit) }, signal);
    if (!object(payload) || !Array.isArray(payload.skills)) {
      throw new CatalogError('unavailable');
    }
    const results = payload.skills.flatMap((item) => {
      if (
        !object(item) || !validId(item.id) || typeof item.name !== 'string'
        || item.source !== item.id.slice(0, item.id.lastIndexOf('/'))
        || typeof item.installs !== 'number' || !Number.isSafeInteger(item.installs)
        || item.installs < 0
      ) {
        return [];
      }
      return [{ id: item.id, name: item.name, source: item.source, installs: item.installs }];
    }).slice(0, resultLimit);

    return Promise.all(results.map(async (skill) => {
      let description: string | null = null;
      try {
        const snapshot = await this.snapshot(skill.id, signal);
        const definition = snapshot.files.find((file) => file.path === 'SKILL.md');
        description = readDefinition(definition?.contents)?.description ?? null;
      } catch {
        signal?.throwIfAborted();
      }
      return { ...skill, description, url: `${origin}/${skill.id}` };
    }));
  }

  async snapshot(id: string, signal?: AbortSignal): Promise<SkillSnapshot> {
    if (!validId(id)) throw new CatalogError('invalid-id');
    const payload = await this.get(`/api/download/${id}`, {}, signal);
    if (!object(payload) || typeof payload.hash !== 'string' || !Array.isArray(payload.files)) {
      throw new CatalogError('source-unavailable');
    }
    const files = payload.files.filter((file): file is SkillSnapshot['files'][number] =>
      object(file) && typeof file.path === 'string' && typeof file.contents === 'string');
    if (files.length !== payload.files.length || !files.some((file) => file.path === 'SKILL.md')) {
      throw new CatalogError('source-unavailable');
    }
    return { files, hash: payload.hash };
  }

  private async get(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
    const url = new URL(path, origin);
    url.search = new URLSearchParams(params).toString();
    const timeout = AbortSignal.timeout(8_000);
    try {
      const response = await this.fetchFromNetwork(url, {
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.status === 404 && path.startsWith('/api/download/')) {
        throw new CatalogError('source-unavailable');
      }
      if (!response.ok || !response.body) throw new CatalogError('unavailable');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let text = '';
      let bytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxResponseBytes) {
            await reader.cancel();
            throw new CatalogError('unavailable');
          }
          text += decoder.decode(value, { stream: true });
        }
      } finally {
        reader.releaseLock();
      }
      return JSON.parse(text + decoder.decode()) as unknown;
    } catch (error) {
      if (error instanceof CatalogError) throw error;
      throw new CatalogError('unavailable');
    }
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const parts = value.split('/');
  return (parts.length === 2 || parts.length === 3) && parts.every((part) => keyPart.test(part));
}

export function readDefinition(contents?: string): { name: string | null; description: string | null } | null {
  const header = contents?.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1];
  if (!header) return null;
  try {
    const data: unknown = parse(header, { maxAliasCount: 0 });
    if (object(data)) {
      return {
        name: typeof data.name === 'string' ? data.name.trim() || null : null,
        description: typeof data.description === 'string' ? data.description.trim() || null : null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

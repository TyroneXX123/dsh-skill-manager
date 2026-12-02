import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { join } from 'node:path';
import { CatalogError, SkillsCatalog } from './catalog.ts';
import { SkillStore, StoreError } from './store.ts';

type Dispose = () => Promise<void>;
interface HostContext {
  effect(register: () => Dispose, label: string): void;
  connection: {
    fetch: {
      register(route: {
        path: string;
        methods: ['GET'] | ['POST'];
        requestBody: 'buffered';
        fetch: (request: Request) => Promise<Response>;
      }): Dispose;
    };
  };
}

export const inject = ['connection'];

export function apply(ctx: HostContext): void {
  const catalog = new SkillsCatalog();
  const store = new SkillStore(join(resolveDshHome(), 'skills'));
  const register = (
    path: string, method: 'GET' | 'POST', handle: (request: Request) => Promise<Response>,
  ) => {
    ctx.effect(() => ctx.connection.fetch.register({
      path: `/api/dsh-skill-manager/${path}`,
      methods: method === 'GET' ? ['GET'] : ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          return await handle(request);
        } catch (error) {
          return failure(error);
        }
      },
    }), `dsh-skill-manager: ${path}`);
  };

  register('search', 'GET', async (request) => {
    const query = new URL(request.url).searchParams.get('q') ?? '';
    return json({ skills: await catalog.search(query, request.signal) });
  });
  register('managed', 'GET', async () => json({ skills: await store.list() }));
  register('install', 'POST', async (request) => {
    const input = await request.json().catch(() => null) as { id?: unknown; overwriteHash?: unknown } | null;
    if (typeof input?.id !== 'string' || (input.overwriteHash !== undefined && typeof input.overwriteHash !== 'string')) {
      return json({ error: 'invalid-id' }, 400);
    }
    const snapshot = await catalog.snapshot(input.id, request.signal);
    request.signal.throwIfAborted();
    const installed = await store.install(input.id, snapshot, { overwriteHash: input.overwriteHash });
    return json({ installed }, 201);
  });
  register('check-update', 'GET', async (request) => {
    const id = new URL(request.url).searchParams.get('id') ?? '';
    const installed = await store.get(id);
    const snapshot = await catalog.snapshot(installed.id, request.signal);
    return json({
      available: snapshot.hash !== installed.hash,
      installedHash: installed.hash,
      snapshotHash: snapshot.hash,
    });
  });
  register('update', 'POST', async (request) => {
    const input = await confirmedChange(request);
    if (typeof input.snapshotHash !== 'string' || !input.snapshotHash) {
      return json({ error: 'confirmation-required' }, 400);
    }
    const installed = await store.get(input.id);
    if (installed.hash !== input.installedHash) throw new StoreError('install-changed');
    const snapshot = await catalog.snapshot(installed.id, request.signal);
    if (snapshot.hash !== input.snapshotHash) return json({ error: 'upstream-changed' }, 409);
    request.signal.throwIfAborted();
    if (snapshot.hash === installed.hash) return json({ installed });
    return json({ installed: await store.install(installed.id, snapshot, { overwriteHash: installed.hash }) });
  });
  register('uninstall', 'POST', async (request) => {
    const { id, installedHash } = await confirmedChange(request);
    await store.uninstall(id, installedHash);
    return json({ uninstalled: true });
  });
}

class ConfirmationRequired extends Error {}

async function confirmedChange(request: Request) {
  const data = await request.json().catch(() => null) as {
    id?: unknown; confirmed?: unknown; installedHash?: unknown; snapshotHash?: unknown;
  } | null;
  if (typeof data?.id !== 'string' || data.confirmed !== true
    || typeof data.installedHash !== 'string' || !data.installedHash) {
    throw new ConfirmationRequired();
  }
  return { id: data.id, installedHash: data.installedHash, snapshotHash: data.snapshotHash };
}

function failure(error: unknown): Response {
  if (error instanceof ConfirmationRequired) return json({ error: 'confirmation-required' }, 400);
  if (error instanceof CatalogError) {
    const status = { 'invalid-query': 400, 'invalid-id': 400, unavailable: 502, 'source-unavailable': 404 }[error.code];
    return json({ error: error.code }, status);
  }
  if (error instanceof StoreError) {
    const status = {
      'unsafe-path': 422, 'invalid-skill': 422, 'already-installed': 409,
      'name-conflict': 409, 'install-changed': 409, 'not-installed': 404, 'write-failed': 500,
    }[error.code];
    return json({ error: error.code, installed: error.installed }, status);
  }
  return json({ error: 'write-failed' }, 500);
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

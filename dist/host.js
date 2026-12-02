// src/catalog.ts
import { parse } from "yaml";
var origin = "https://www.skills.sh";
var resultLimit = 12;
var keyPart = /^[a-z0-9][a-z0-9._-]{0,100}$/i;
var maxResponseBytes = 8 * 1024 * 1024;
var CatalogError = class extends Error {
  code;
  constructor(code) {
    super(code);
    this.code = code;
  }
};
var SkillsCatalog = class {
  fetchFromNetwork;
  constructor(fetchFromNetwork = fetch) {
    this.fetchFromNetwork = fetchFromNetwork;
  }
  async search(query, signal) {
    const q = query.trim();
    if (q.length < 2 || q.length > 150) {
      throw new CatalogError("invalid-query");
    }
    const payload = await this.get("/api/search", { q, limit: String(resultLimit) }, signal);
    if (!object(payload) || !Array.isArray(payload.skills)) {
      throw new CatalogError("unavailable");
    }
    const results = payload.skills.flatMap((item) => {
      if (!object(item) || !validId(item.id) || typeof item.name !== "string" || item.source !== item.id.slice(0, item.id.lastIndexOf("/")) || typeof item.installs !== "number" || !Number.isSafeInteger(item.installs) || item.installs < 0) {
        return [];
      }
      return [{ id: item.id, name: item.name, source: item.source, installs: item.installs }];
    }).slice(0, resultLimit);
    return Promise.all(results.map(async (skill) => {
      let description = null;
      try {
        const snapshot = await this.snapshot(skill.id, signal);
        const definition = snapshot.files.find((file) => file.path === "SKILL.md");
        description = readDescription(definition?.contents);
      } catch {
        signal?.throwIfAborted();
      }
      return { ...skill, description, url: `${origin}/${skill.id}` };
    }));
  }
  async snapshot(id, signal) {
    if (!validId(id)) throw new CatalogError("invalid-id");
    const payload = await this.get(`/api/download/${id}`, {}, signal);
    if (!object(payload) || typeof payload.hash !== "string" || !Array.isArray(payload.files)) {
      throw new CatalogError("source-unavailable");
    }
    const files = payload.files.filter((file) => object(file) && typeof file.path === "string" && typeof file.contents === "string");
    if (files.length !== payload.files.length || !files.some((file) => file.path === "SKILL.md")) {
      throw new CatalogError("source-unavailable");
    }
    return { files, hash: payload.hash };
  }
  async get(path, params, signal) {
    const url = new URL(path, origin);
    url.search = new URLSearchParams(params).toString();
    const timeout = AbortSignal.timeout(8e3);
    try {
      const response = await this.fetchFromNetwork(url, {
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      });
      if (response.status === 404 && path.startsWith("/api/download/")) {
        throw new CatalogError("source-unavailable");
      }
      if (!response.ok || !response.body) throw new CatalogError("unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      let bytes = 0;
      try {
        for (; ; ) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxResponseBytes) {
            await reader.cancel();
            throw new CatalogError("unavailable");
          }
          text += decoder.decode(value, { stream: true });
        }
      } finally {
        reader.releaseLock();
      }
      return JSON.parse(text + decoder.decode());
    } catch (error) {
      if (error instanceof CatalogError) throw error;
      throw new CatalogError("unavailable");
    }
  }
};
function object(value) {
  return typeof value === "object" && value !== null;
}
function validId(value) {
  if (typeof value !== "string") return false;
  const parts = value.split("/");
  return (parts.length === 2 || parts.length === 3) && parts.every((part) => keyPart.test(part));
}
function readDescription(contents) {
  const header = contents?.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1];
  if (!header) return null;
  try {
    const data = parse(header, { maxAliasCount: 0 });
    if (object(data) && typeof data.description === "string") {
      return data.description.trim() || null;
    }
  } catch {
    return null;
  }
  return null;
}

// src/host.ts
var inject = ["connection"];
function apply(ctx) {
  const catalog = new SkillsCatalog();
  ctx.effect(() => ctx.connection.fetch.register({
    path: "/api/dsh-skill-manager/search",
    methods: ["GET"],
    requestBody: "buffered",
    async fetch(request) {
      const query = new URL(request.url).searchParams.get("q") ?? "";
      try {
        return Response.json({ skills: await catalog.search(query, request.signal) }, {
          headers: { "Cache-Control": "no-store" }
        });
      } catch (error) {
        const invalid = error instanceof CatalogError && error.code === "invalid-query";
        return Response.json({ error: invalid ? "invalid-query" : "unavailable" }, {
          status: invalid ? 400 : 502,
          headers: { "Cache-Control": "no-store" }
        });
      }
    }
  }), "dsh-skill-manager: Skills.sh search");
}
export {
  apply,
  inject
};

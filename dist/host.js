// src/host.ts
import { resolveDshHome } from "@deepseek-ai/dsh-home-paths";
import { join as join2 } from "node:path";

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
        description = readDefinition(definition?.contents)?.description ?? null;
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
function readDefinition(contents) {
  const header = contents?.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1];
  if (!header) return null;
  try {
    const data = parse(header, { maxAliasCount: 0 });
    if (object(data)) {
      return {
        name: typeof data.name === "string" ? data.name.trim() || null : null,
        description: typeof data.description === "string" ? data.description.trim() || null : null
      };
    }
  } catch {
    return null;
  }
  return null;
}

// src/store.ts
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
var marker = ".dsh-skill-manager.json";
var skillName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var invalidSegment = /[<>:"|?*\\\x00-\x1f]|[. ]$/;
var reservedDevice = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
var StoreError = class extends Error {
  code;
  installed;
  constructor(code, installed) {
    super(code);
    this.code = code;
    this.installed = installed;
  }
};
var SkillStore = class {
  directory;
  writes = Promise.resolve();
  constructor(directory) {
    this.directory = resolve(directory);
  }
  async list() {
    await this.writes;
    const root = await this.root();
    return root ? this.listAt(root) : [];
  }
  async get(id) {
    const installed = (await this.list()).find((skill) => skill.id === id);
    if (!installed) throw new StoreError("not-installed");
    return installed;
  }
  install(id, snapshot, options = {}) {
    return this.write(async () => {
      const files = checkedFiles(snapshot);
      const definition = readDefinition(files.find((file) => file.path === "SKILL.md")?.contents);
      const name = definition?.name;
      if (!name || name.length > 64 || !skillName.test(name) || reservedDevice.test(name) || !definition.description) {
        throw new StoreError("invalid-skill");
      }
      const root = await this.root(true);
      if (root === null) throw new StoreError("write-failed");
      const target = join(root, name);
      const installed = (await this.listAt(root)).find((skill) => skill.id === id);
      if (installed && installed.name !== name) throw new StoreError("name-conflict");
      if (await status(target) && !installed) throw new StoreError("name-conflict");
      if (options.overwriteHash === void 0 && installed) throw new StoreError("already-installed", installed);
      if (options.overwriteHash !== void 0 && options.overwriteHash !== installed?.hash) {
        throw new StoreError("install-changed");
      }
      const record = { id, name, description: definition.description, hash: snapshot.hash };
      await this.replace(root, target, installed, files, record);
      return record;
    });
  }
  uninstall(id, expectedHash) {
    return this.write(async () => {
      const root = await this.root();
      const installed = root && (await this.listAt(root)).find((skill) => skill.id === id);
      if (!root || !installed) throw new StoreError("not-installed");
      if (installed.hash !== expectedHash) throw new StoreError("install-changed");
      const target = join(root, installed.name);
      const transaction = await newTransaction(root);
      try {
        const current = await readRecord(target, installed.name);
        if (current?.id !== id || current.hash !== expectedHash) throw new StoreError("install-changed");
        await rename(target, join(transaction, "removed"));
      } catch (error) {
        if (error instanceof StoreError) throw error;
        throw new StoreError("write-failed");
      } finally {
        await cleanTransaction(transaction);
      }
    });
  }
  write(operation) {
    const result = this.writes.then(operation);
    this.writes = result.then(() => {
    }, () => {
    });
    return result;
  }
  async root(create = false) {
    if (create && !await status(this.directory)) await makeDirectory(this.directory);
    const entry = await status(this.directory);
    if (!entry) return null;
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw new StoreError("unsafe-path");
    return realpath(this.directory);
  }
  async listAt(root) {
    const skills = await Promise.all((await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory() && skillName.test(entry.name)).map((entry) => readRecord(join(root, entry.name), entry.name)));
    return skills.filter((value) => value !== null).sort((a, b) => a.name.localeCompare(b.name));
  }
  async replace(root, target, installed, files, record) {
    const transaction = await newTransaction(root);
    const staged = join(transaction, "new");
    const previous = join(transaction, "previous");
    let backup = false;
    try {
      await mkdir(staged);
      for (const file of files) {
        const destination = join(staged, ...file.path.split("/"));
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, file.contents, { flag: "wx" });
      }
      await writeFile(join(staged, marker), JSON.stringify(record), { flag: "wx" });
      if (installed) {
        const prior = await readRecord(target, record.name);
        if (prior?.id !== installed.id || prior.hash !== installed.hash) throw new StoreError("install-changed");
        await rename(target, previous);
        backup = true;
      } else if (await status(target)) {
        throw new StoreError("name-conflict");
      }
      await rename(staged, target);
      backup = false;
    } catch (error) {
      if (backup) {
        try {
          await rename(previous, target);
          backup = false;
        } catch {
        }
      }
      if (error instanceof StoreError) throw error;
      throw new StoreError("write-failed");
    } finally {
      if (!backup) await cleanTransaction(transaction);
    }
  }
};
async function newTransaction(root) {
  const scratch = join(root, ".system");
  await makeDirectory(scratch);
  const entry = await lstat(scratch);
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new StoreError("unsafe-path");
  return mkdtemp(join(scratch, "dsh-skill-manager-"));
}
async function cleanTransaction(path) {
  await rm(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }).catch(() => {
  });
}
function checkedFiles(snapshot) {
  const entries = /* @__PURE__ */ new Map();
  if (!snapshot.hash || !snapshot.files.some((file) => file.path === "SKILL.md")) {
    throw new StoreError("invalid-skill");
  }
  for (const { path } of snapshot.files) {
    const parts = path.split("/");
    if (parts.some((part) => !part || invalidSegment.test(part) || reservedDevice.test(part)) || parts[0]?.toLowerCase() === marker) {
      throw new StoreError("unsafe-path");
    }
    for (let end = 1; end <= parts.length; end++) {
      const name = parts.slice(0, end).join("/");
      const key = name.toLowerCase();
      const file = end === parts.length;
      const entry = entries.get(key);
      if (entry && (file || entry.file || entry.path !== name)) throw new StoreError("unsafe-path");
      entries.set(key, { path: name, file });
    }
  }
  return snapshot.files;
}
async function readRecord(folder, name) {
  const entry = await status(folder);
  if (!entry?.isDirectory() || entry.isSymbolicLink()) return null;
  const metadata = join(folder, marker);
  const file = await status(metadata);
  if (!file?.isFile() || file.size > 16384) return null;
  if (!(await status(join(folder, "SKILL.md")))?.isFile()) return null;
  try {
    const data = JSON.parse(await readFile(metadata, "utf8"));
    if (data?.name !== name || typeof data.id !== "string" || typeof data.hash !== "string" || typeof data.description !== "string" && data.description !== null) return null;
    return { id: data.id, name, hash: data.hash, description: data.description };
  } catch (error) {
    if (error instanceof SyntaxError || isNodeError(error, "ENOENT")) return null;
    throw error;
  }
}
async function status(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (isNodeError(error, "ENOENT")) return null;
    throw error;
  }
}
async function makeDirectory(path) {
  try {
    await mkdir(path);
  } catch (error) {
    if (!isNodeError(error, "EEXIST")) throw error;
  }
}
function isNodeError(error, code) {
  return error instanceof Error && "code" in error && error.code === code;
}

// src/host.ts
var inject = ["connection"];
function apply(ctx) {
  const catalog = new SkillsCatalog();
  const store = new SkillStore(join2(resolveDshHome(), "skills"));
  const register = (path, method, handle) => {
    ctx.effect(() => ctx.connection.fetch.register({
      path: `/api/dsh-skill-manager/${path}`,
      methods: method === "GET" ? ["GET"] : ["POST"],
      requestBody: "buffered",
      async fetch(request) {
        try {
          return await handle(request);
        } catch (error) {
          return failure(error);
        }
      }
    }), `dsh-skill-manager: ${path}`);
  };
  register("search", "GET", async (request) => {
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return json({ skills: await catalog.search(query, request.signal) });
  });
  register("managed", "GET", async () => json({ skills: await store.list() }));
  register("install", "POST", async (request) => {
    const input = await request.json().catch(() => null);
    if (typeof input?.id !== "string" || input.overwriteHash !== void 0 && typeof input.overwriteHash !== "string") {
      return json({ error: "invalid-id" }, 400);
    }
    const snapshot = await catalog.snapshot(input.id, request.signal);
    request.signal.throwIfAborted();
    const installed = await store.install(input.id, snapshot, { overwriteHash: input.overwriteHash });
    return json({ installed }, 201);
  });
  register("check-update", "GET", async (request) => {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    const installed = await store.get(id);
    const snapshot = await catalog.snapshot(installed.id, request.signal);
    return json({
      available: snapshot.hash !== installed.hash,
      installedHash: installed.hash,
      snapshotHash: snapshot.hash
    });
  });
  register("update", "POST", async (request) => {
    const input = await confirmedChange(request);
    if (typeof input.snapshotHash !== "string" || !input.snapshotHash) {
      return json({ error: "confirmation-required" }, 400);
    }
    const installed = await store.get(input.id);
    if (installed.hash !== input.installedHash) throw new StoreError("install-changed");
    const snapshot = await catalog.snapshot(installed.id, request.signal);
    if (snapshot.hash !== input.snapshotHash) return json({ error: "upstream-changed" }, 409);
    request.signal.throwIfAborted();
    if (snapshot.hash === installed.hash) return json({ installed });
    return json({ installed: await store.install(installed.id, snapshot, { overwriteHash: installed.hash }) });
  });
  register("uninstall", "POST", async (request) => {
    const { id, installedHash } = await confirmedChange(request);
    await store.uninstall(id, installedHash);
    return json({ uninstalled: true });
  });
}
var ConfirmationRequired = class extends Error {
};
async function confirmedChange(request) {
  const data = await request.json().catch(() => null);
  if (typeof data?.id !== "string" || data.confirmed !== true || typeof data.installedHash !== "string" || !data.installedHash) {
    throw new ConfirmationRequired();
  }
  return { id: data.id, installedHash: data.installedHash, snapshotHash: data.snapshotHash };
}
function failure(error) {
  if (error instanceof ConfirmationRequired) return json({ error: "confirmation-required" }, 400);
  if (error instanceof CatalogError) {
    const status2 = { "invalid-query": 400, "invalid-id": 400, unavailable: 502, "source-unavailable": 404 }[error.code];
    return json({ error: error.code }, status2);
  }
  if (error instanceof StoreError) {
    const status2 = {
      "unsafe-path": 422,
      "invalid-skill": 422,
      "already-installed": 409,
      "name-conflict": 409,
      "install-changed": 409,
      "not-installed": 404,
      "write-failed": 500
    }[error.code];
    return json({ error: error.code, installed: error.installed }, status2);
  }
  return json({ error: "write-failed" }, 500);
}
function json(data, status2 = 200) {
  return Response.json(data, { status: status2, headers: { "Cache-Control": "no-store" } });
}
export {
  apply,
  inject
};

import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { readDefinition, type SkillSnapshot } from './catalog.ts';

const marker = '.dsh-skill-manager.json';
const skillName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const invalidSegment = /[<>:"|?*\\\x00-\x1f]|[. ]$/;
const reservedDevice = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;

export interface ManagedSkill {
  id: string;
  name: string;
  description: string | null;
  hash: string;
}

export class StoreError extends Error {
  readonly code: 'unsafe-path' | 'invalid-skill' | 'already-installed' | 'name-conflict'
    | 'install-changed' | 'not-installed' | 'write-failed';
  readonly installed?: ManagedSkill;

  constructor(code: StoreError['code'], installed?: ManagedSkill) {
    super(code);
    this.code = code;
    this.installed = installed;
  }
}

export class SkillStore {
  private readonly directory: string;
  private writes: Promise<void> = Promise.resolve();

  constructor(directory: string) {
    this.directory = resolve(directory);
  }

  async list(): Promise<ManagedSkill[]> {
    await this.writes;
    const root = await this.root();
    return root ? this.listAt(root) : [];
  }

  async get(id: string): Promise<ManagedSkill> {
    const installed = (await this.list()).find((skill) => skill.id === id);
    if (!installed) throw new StoreError('not-installed');
    return installed;
  }

  install(id: string, snapshot: SkillSnapshot, options: { overwriteHash?: string } = {}): Promise<ManagedSkill> {
    return this.write(async () => {
      const files = checkedFiles(snapshot);
      const definition = readDefinition(files.find((file) => file.path === 'SKILL.md')?.contents);
      const name = definition?.name;
      if (!name || name.length > 64 || !skillName.test(name) || reservedDevice.test(name)
        || !definition.description) {
        throw new StoreError('invalid-skill');
      }
      const root = await this.root(true);
      if (root === null) throw new StoreError('write-failed');
      const target = join(root, name);
      const installed = (await this.listAt(root)).find((skill) => skill.id === id);
      if (installed && installed.name !== name) throw new StoreError('name-conflict');
      if (await status(target) && !installed) throw new StoreError('name-conflict');
      if (options.overwriteHash === undefined && installed) throw new StoreError('already-installed', installed);
      if (options.overwriteHash !== undefined && options.overwriteHash !== installed?.hash) {
        throw new StoreError('install-changed');
      }

      const record = { id, name, description: definition.description, hash: snapshot.hash };
      await this.replace(root, target, installed, files, record);
      return record;
    });
  }

  uninstall(id: string, expectedHash: string): Promise<void> {
    return this.write(async () => {
      const root = await this.root();
      const installed = root && (await this.listAt(root)).find((skill) => skill.id === id);
      if (!root || !installed) throw new StoreError('not-installed');
      if (installed.hash !== expectedHash) throw new StoreError('install-changed');
      const target = join(root, installed.name);
      const transaction = await newTransaction(root);
      try {
        const current = await readRecord(target, installed.name);
        if (current?.id !== id || current.hash !== expectedHash) throw new StoreError('install-changed');
        await rename(target, join(transaction, 'removed'));
      } catch (error) {
        if (error instanceof StoreError) throw error;
        throw new StoreError('write-failed');
      } finally {
        await cleanTransaction(transaction);
      }
    });
  }

  private write<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.writes.then(operation);
    this.writes = result.then(() => {}, () => {});
    return result;
  }

  private async root(create = false): Promise<string | null> {
    if (create && !await status(this.directory)) await makeDirectory(this.directory);
    const entry = await status(this.directory);
    if (!entry) return null;
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw new StoreError('unsafe-path');
    return realpath(this.directory);
  }

  private async listAt(root: string): Promise<ManagedSkill[]> {
    const skills = await Promise.all((await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && skillName.test(entry.name))
      .map((entry) => readRecord(join(root, entry.name), entry.name)));
    return skills.filter((value) => value !== null).sort((a, b) => a.name.localeCompare(b.name));
  }

  private async replace(
    root: string, target: string, installed: ManagedSkill | undefined,
    files: SkillSnapshot['files'], record: ManagedSkill,
  ): Promise<void> {
    const transaction = await newTransaction(root);
    const staged = join(transaction, 'new');
    const previous = join(transaction, 'previous');
    let backup = false;
    try {
      await mkdir(staged);
      for (const file of files) {
        const destination = join(staged, ...file.path.split('/'));
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, file.contents, { flag: 'wx' });
      }
      await writeFile(join(staged, marker), JSON.stringify(record), { flag: 'wx' });
      if (installed) {
        const prior = await readRecord(target, record.name);
        if (prior?.id !== installed.id || prior.hash !== installed.hash) throw new StoreError('install-changed');
        await rename(target, previous);
        backup = true;
      } else if (await status(target)) {
        throw new StoreError('name-conflict');
      }
      await rename(staged, target);
      backup = false;
    } catch (error) {
      if (backup) {
        try {
          await rename(previous, target);
          backup = false;
        } catch {
          // Keep the previous copy in the transaction directory for recovery.
        }
      }
      if (error instanceof StoreError) throw error;
      throw new StoreError('write-failed');
    } finally {
      if (!backup) await cleanTransaction(transaction);
    }
  }
}

async function newTransaction(root: string): Promise<string> {
  const scratch = join(root, '.system');
  await makeDirectory(scratch);
  const entry = await lstat(scratch);
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new StoreError('unsafe-path');
  return mkdtemp(join(scratch, 'dsh-skill-manager-'));
}

async function cleanTransaction(path: string): Promise<void> {
  // A committed move is visible to DSH even if antivirus temporarily holds the scratch files.
  await rm(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }).catch(() => {});
}

function checkedFiles(snapshot: SkillSnapshot): SkillSnapshot['files'] {
  const entries = new Map<string, { path: string; file: boolean }>();
  if (!snapshot.hash || !snapshot.files.some((file) => file.path === 'SKILL.md')) {
    throw new StoreError('invalid-skill');
  }
  for (const { path } of snapshot.files) {
    const parts = path.split('/');
    if (parts.some((part) => !part || invalidSegment.test(part) || reservedDevice.test(part))
      || parts[0]?.toLowerCase() === marker) {
      throw new StoreError('unsafe-path');
    }
    for (let end = 1; end <= parts.length; end++) {
      const name = parts.slice(0, end).join('/');
      const key = name.toLowerCase();
      const file = end === parts.length;
      const entry = entries.get(key);
      if (entry && (file || entry.file || entry.path !== name)) throw new StoreError('unsafe-path');
      entries.set(key, { path: name, file });
    }
  }
  return snapshot.files;
}

async function readRecord(folder: string, name: string): Promise<ManagedSkill | null> {
  const entry = await status(folder);
  if (!entry?.isDirectory() || entry.isSymbolicLink()) return null;
  const metadata = join(folder, marker);
  const file = await status(metadata);
  if (!file?.isFile() || file.size > 16_384) return null;
  if (!(await status(join(folder, 'SKILL.md')))?.isFile()) return null;
  try {
    const data = JSON.parse(await readFile(metadata, 'utf8')) as Partial<ManagedSkill> | null;
    if (data?.name !== name || typeof data.id !== 'string' || typeof data.hash !== 'string'
      || (typeof data.description !== 'string' && data.description !== null)) return null;
    return { id: data.id, name, hash: data.hash, description: data.description };
  } catch (error) {
    if (error instanceof SyntaxError || isNodeError(error, 'ENOENT')) return null;
    throw error;
  }
}

async function status(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (isNodeError(error, 'ENOENT')) return null;
    throw error;
  }
}

async function makeDirectory(path: string): Promise<void> {
  try {
    await mkdir(path);
  } catch (error) {
    if (!isNodeError(error, 'EEXIST')) throw error;
  }
}

function isNodeError(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

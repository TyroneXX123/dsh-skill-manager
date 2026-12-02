import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { SkillSnapshot } from '../src/catalog.ts';
import { SkillStore } from '../src/store.ts';

const id = 'example/tools/sample';
function snapshot(hash = 'v1'): SkillSnapshot {
  return {
    hash,
    files: [
      { path: 'SKILL.md', contents: '---\nname: sample\ndescription: A sample skill\n---\n# Example\n' },
      { path: 'references/data.txt', contents: hash },
    ],
  };
}

async function fixture(t: TestContext) {
  const home = await mkdtemp(join(tmpdir(), 'dsh-skill-manager-'));
  t.after(() => rm(home, { force: true, recursive: true }));
  const root = join(home, 'skills');
  return { home, root, store: new SkillStore(root) };
}

test('installs all files where DSH expects them and lists the managed record', async (t) => {
  const { root, store } = await fixture(t);
  const installed = await store.install(id, snapshot());
  assert.equal(installed.name, 'sample');
  assert.equal(installed.hash, 'v1');
  assert.deepEqual(await store.list(), [installed]);
  assert.equal(await readFile(join(root, 'sample/references/data.txt'), 'utf8'), 'v1');
});

test('requires an explicit overwrite and preserves manually installed skills', async (t) => {
  const { root, store } = await fixture(t);
  await store.install(id, snapshot());
  await assert.rejects(store.install(id, snapshot('v2')), { code: 'already-installed' });
  await store.install(id, snapshot('v2'), { overwriteHash: 'v1' });
  assert.equal(await readFile(join(root, 'sample/references/data.txt'), 'utf8'), 'v2');

  await mkdir(join(root, 'manual'));
  await writeFile(join(root, 'manual/SKILL.md'), 'manual content');
  const manual = snapshot();
  manual.files[0]!.contents = manual.files[0]!.contents.replace('name: sample', 'name: manual');
  await assert.rejects(store.install('example/tools/manual', manual), { code: 'name-conflict' });
  assert.equal(await readFile(join(root, 'manual/SKILL.md'), 'utf8'), 'manual content');
});

test('rejects unsafe paths before writing any skill files', async (t) => {
  const { home, root, store } = await fixture(t);
  const sentinel = join(home, 'outside.txt');
  await writeFile(sentinel, 'untouched');
  const unsafe = snapshot();
  unsafe.files.push({ path: '../outside.txt', contents: 'example' });
  await assert.rejects(store.install(id, unsafe), { code: 'unsafe-path' });
  assert.equal(await readFile(sentinel, 'utf8'), 'untouched');
  assert.deepEqual(await store.list(), []);

  const outside = join(home, 'outside');
  await mkdir(outside);
  await mkdir(root, { recursive: true });
  await symlink(outside, join(root, 'sample'), 'junction');
  await assert.rejects(store.install(id, snapshot()), { code: 'name-conflict' });
  await assert.rejects(readFile(join(outside, 'SKILL.md')), { code: 'ENOENT' });
});

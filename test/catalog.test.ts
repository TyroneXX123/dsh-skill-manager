import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SkillsCatalog } from '../src/catalog.ts';

const skill = { id: 'example/tools/some-skill', name: 'Some Skill', source: 'example/tools', installs: 5 };
const definition = '---\nname: some-skill\ndescription: A useful test skill.\n---\n# Some skill\n';

test('search maps metadata and reads the description from the complete snapshot', async () => {
  const search = new SkillsCatalog(async (url) => {
    const request = new URL(String(url));
    assert.equal(request.origin, 'https://www.skills.sh');
    if (request.pathname === '/api/search') {
      assert.equal(request.searchParams.get('q'), 'some skill');
      return Response.json({ skills: [skill] });
    }
    assert.equal(request.pathname, '/api/download/example/tools/some-skill');
    return Response.json({
      files: [{ path: 'SKILL.md', contents: definition }, { path: 'docs/example.md', contents: 'example' }],
      hash: 'snapshot-hash',
    });
  });

  assert.deepEqual(await search.search(' some skill '), [{
    ...skill,
    description: 'A useful test skill.',
    url: 'https://www.skills.sh/example/tools/some-skill',
  }]);
});

test('an empty result and an unavailable search are distinct', async () => {
  const empty = new SkillsCatalog(async () => Response.json({ skills: [] }));
  assert.deepEqual(await empty.search('none'), []);

  const unavailable = new SkillsCatalog(async () => new Response(null, { status: 503 }));
  await assert.rejects(unavailable.search('none'), { code: 'unavailable' });
});

test('a missing snapshot does not hide a skill in the catalog', async () => {
  const catalog = new SkillsCatalog(async (url) =>
    new URL(String(url)).pathname === '/api/search'
      ? Response.json({ skills: [skill] })
      : new Response(null, { status: 404 }));

  assert.equal((await catalog.search('some'))[0]?.description, null);
  await assert.rejects(catalog.snapshot(skill.id), { code: 'source-unavailable' });
});

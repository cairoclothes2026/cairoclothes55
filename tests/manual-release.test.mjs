import assert from 'node:assert/strict';
import test from 'node:test';
import { promote } from '../ops/silk-19/promote.mjs';

const base = '11111111-2222-3333-4444-555555555555';
const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const sha = 'a'.repeat(40), etag = '1'.repeat(64);

function fixture() {
  const env = {
    GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_SHA: sha,
    EXPECTED_BASE: base, CANDIDATE_ID: id, CANDIDATE_ETAG: etag
  };
  const current = { id: base, number: 7, resources: {
    script: { handlers: ['fetch'], etag: '0'.repeat(64) },
    bindings: [{ name: 'ASSETS', type: 'assets' }, {name:'PHOTO_JOBS', type:'queue', queue_name:'photos'}],
    script_runtime: { assets: {}, compatibility_date: '2026-11-05' }
  }};
  const next = { ...structuredClone(current), id, number: 8,
    annotations: { 'workers/message': 'sha=' + sha + ' base=' + base } };
  next.resources.script.etag = etag;
  next.resources.bindings.reverse();
  const f = { env, next, head: sha, live: base, posts: [], generation: 1 };
  f.run = () => promote(env, async (path, body) => {
    if (path === '/versions/' + id) return next;
    if (path === '/versions/' + base) return current;
    assert.equal(path, '/deployments');
    if (body) {
      f.posts.push(body);
      if (!f.notActivated) f.live = body.versions[0].version_id;
    }
    return { deployments: [{id:f.generation, versions: [{version_id:f.live,percentage:100}]}] };
  }, () => {
    if (f.concurrent) f.generation++;
    return f.head;
  });
  return f;
}

test('manual main promotion activates just the reviewed immutable Worker', async () => {
  const f = fixture();
  await f.run();
  assert.equal(f.posts.length, 1);
  assert.deepEqual(f.posts[0].versions, [{ version_id: id, percentage: 100 }]);
});

test('stale main, version drift or changed settings prevent activation', async () => {
  for (const change of [
    f => f.env.GITHUB_EVENT_NAME = 'push',
    f => f.env.GITHUB_REF = 'refs/heads/feature',
    f => f.env.CANDIDATE_ID = '../other',
    f => f.head = 'c'.repeat(40),
    f => f.live = id,
    f => f.concurrent = true,
    f => f.next.number--,
    f => f.next.annotations['workers/message'] = 'sha=' + sha + ' base=' + id,
    f => f.next.annotations['workers/message'] = 'sha=' + 'd'.repeat(40) + ' base=' + base,
    f => f.next.resources.script.etag = 'f'.repeat(64),
    f => f.next.resources.bindings[0].queue_name = 'other',
    f => f.next.resources.script.handlers = ['queue'],
    f => f.next.resources.script_runtime.assets = null
  ]) {
    const f = fixture();
    change(f);
    await assert.rejects(f.run);
    assert.deepEqual(f.posts, []);
  }
});

test('an unconfirmed deployment is reported without posting another deployment', async () => {
  const f = fixture();
  f.notActivated = true;
  await assert.rejects(f.run, /Activation not confirmed/);
  assert.equal(f.posts.length, 1);
});

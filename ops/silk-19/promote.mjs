// A manual release promotes an immutable version built on top of the live
// Worker. A clean upload here could discard the catalog and photo adapters.
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const bindings = version => [...version.resources.bindings].sort((a,b) => a.name.localeCompare(b.name));
const active = async request => {
  const current = (await request('/deployments')).deployments[0];
  if (!current?.id || current.versions.length !== 1 || current.versions[0].percentage !== 100)
    throw Error('Expected a single active version');
  return { deployment: current.id, version: current.versions[0].version_id };
};

export async function promote(env, request, mainHead) {
  const { EXPECTED_BASE: base, CANDIDATE_ID: id, CANDIDATE_ETAG: etag, GITHUB_SHA: sha } = env;
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      !uuid.test(id) || !uuid.test(base) || id === base || !/^[a-f0-9]{64}$/.test(etag) || !/^[a-f0-9]{40}$/.test(sha))
    throw Error('Invalid promotion context or version inputs');

  const before = await active(request);
  if (before.version !== base) throw Error('Live version changed');
  const current = await request('/versions/' + base);
  const next = await request('/versions/' + id);
  if (current.id !== base || next.id !== id || !(next.number > current.number) ||
      next.annotations?.['workers/message'] !== 'sha=' + sha + ' base=' + base ||
      next.resources.script.etag !== etag) throw Error('Candidate does not match the reviewed commit and version');
  if (!next.resources.script.handlers.includes('fetch') || !next.resources.script_runtime?.assets ||
      !isDeepStrictEqual(next.resources.script.handlers, current.resources.script.handlers) ||
      !isDeepStrictEqual(next.resources.script_runtime, current.resources.script_runtime) ||
      !isDeepStrictEqual(bindings(next), bindings(current))) throw Error('Worker configuration changed');

  if (mainHead() !== sha || !isDeepStrictEqual(await active(request), before))
    throw Error('Production or main changed during validation');
  await request('/deployments', {
    strategy: 'percentage', versions: [{ version_id: id, percentage: 100 }],
    annotations: { 'workers/message': 'Manual promotion ' + sha }
  });
  if ((await active(request)).version !== id) throw Error('Activation not confirmed. Check deployment history.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
  if (!token || !/^[a-f0-9]{32}$/.test(account)) throw Error('Missing Cloudflare release settings');
  const root = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/cairo-clothes-web';
  async function request(path, body) {
    const res = await fetch(root + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw Error('Cloudflare release API returned HTTP ' + res.status);
    const data = await res.json();
    if (!data.success) throw Error('Cloudflare did not confirm success');
    return data.result;
  }
  await promote(process.env, request, () =>
    execFileSync('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'], {encoding:'utf8'}).split(/\s/)[0]
  );
}

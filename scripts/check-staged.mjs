// Offline preflight. Do not print matching lines, paths or credentials.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

const localOnly = /(?:^|\/)(?:\.env(?:\..+)?|\.dev\.vars(?:\..+)?|\.claude\/settings\.local\.json|\.codex\/config\.toml|id_rsa|id_ed25519|[^/]+\.(?:p12|pfx|jks|keystore))$/i;
const signature = /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|\b(?:sb_secret_|github_pat_|gh[pousr]_|re_|sk-)[\w-]{24,}|\b(?:RESEND_API_KEY|SUPABASE_SERVICE_ROLE_KEY|CLOUDFLARE_API_TOKEN|CATALOG_CLICK_KEY|OPENAI_API_KEY)\s*[:=]\s*['"]?[a-z0-9._-]{22,}/i;
export function unsafe(path, bytes) {
  if (localOnly.test(path) && !/\.(?:vars|env)\.example$/.test(path)) return true;
  return !bytes.includes(0) && signature.test(bytes.toString('utf8'));
}
const git = (...args) => execFileSync('git',args,{maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']});
function check(tree,base) {
  const raw = tree ? ['diff-tree','--no-commit-id','-r',base,tree] : ['diff','--cached'];
  const names=git(...raw,'--no-renames','--name-only','--diff-filter=AMT','-z').toString().split('\0').filter(Boolean);
  for(const name of names) {
    if(unsafe(name,git('cat-file','blob',(tree||'')+':'+name))) throw Error();
  }
}
function checkPush(input) {
  const commit=/^(?:[\da-f]{40}|[\da-f]{64})$/;
  for(const line of input.trim().split('\n').filter(Boolean)) {
    const [,head,,remote]=line.trim().split(/\s+/);
    if(!commit.test(head)||!commit.test(remote)) throw Error();
    if(/^0+$/.test(head)) continue;
    const exclude=/^0+$/.test(remote)?['--not','--remotes']:['^'+remote];
    const changes=git('rev-list','--parents',head,...exclude).toString().trim().split('\n').filter(Boolean);
    for(const entry of changes){
      const [sha,parent]=entry.split(' ');
      check(sha,parent||'--root');
    }
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    if(process.argv.includes('--push'))checkPush(readFileSync(0,'utf8'));
    else check();
    console.log('Local configuration and credential preflight passed.');
  } catch {
    console.error('Stopped: review changed files for local settings or secrets, and verify Git objects are available. Values suppressed.');
    process.exitCode=1;
  }
}

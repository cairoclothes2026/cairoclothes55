// Run after build:vinext. Only checks local artifacts. No provider request.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mailEnabled } from './metrics.js';

const root = '.cloudflare/output/v0/workers/default';
const server = path.join(root,'bundle');
const client = path.join(root,'assets');
let webFiles = 0, serverFiles = 0, transport = false;
const names = ['CC_NOTIFICATIONS','RESEND_API_KEY'];
assert.equal(mailEnabled({}), false);
assert.equal(mailEnabled({RESEND_API_KEY:'fixture'}), false);
assert.equal(mailEnabled({CC_NOTIFICATIONS:'enabled'}), false);
for (const folder of [server, client]) {
  for (const file of fs.readdirSync(folder,{recursive:true})) {
    if (!/\.(?:js|mjs|map|json)$/.test(file)) continue;
    const code = fs.readFileSync(path.join(folder,file),'utf8');
    // Do not echo any potentially sensitive match in an assertion or log.
    const secret = process.env.RESEND_API_KEY;
    if ((secret && code.includes(secret)) || /\bre_[A-Za-z0-9_-]{25,}/.test(code)
        || code.includes('offline-fixture')) throw new Error('Unexpected mail credential in '+file);
    if (folder===server) {
      serverFiles++;
      if (file.endsWith('.js') && code.includes('api.resend.com/emails')) transport = true;
    } else {
      webFiles++;
      if (names.some(n=>code.includes(n)) || code.includes('api.resend.com/emails'))
        throw new Error('Unexpected server-only mail reference in '+file);
    }
  }
}
assert.ok(webFiles && serverFiles && transport, 'Expected a complete server and client build');
console.log({webFiles,serverFiles,serverOnlyMail:true});

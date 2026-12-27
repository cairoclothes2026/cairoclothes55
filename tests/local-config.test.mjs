import assert from 'node:assert/strict';
import test from 'node:test';
import {unsafe} from '../scripts/check-staged.mjs';

test('local preflight blocks private settings and synthetic tokens without disclosing contents',()=>{
  for(const name of ['.env','.env.production','site/.dev.vars.local','.claude/settings.local.json','.codex/config.toml']){
    assert.equal(unsafe(name,Buffer.from('')),true);
  }
  assert.equal(unsafe('demo.txt',Buffer.from('re_'+'x'.repeat(30))),true);
  assert.equal(unsafe('.env.example',Buffer.from('RESEND_API_KEY=')),false);
  assert.equal(unsafe('logo.webp',Buffer.from([0,1,2])),false);
});

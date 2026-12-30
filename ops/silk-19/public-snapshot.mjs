// Windows CurrentUser. No auth headers, private exports, SQL, writes to the site or local .env.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const site = 'https://cairoclothes.com';
const fileName = /^cc-public-(\d{4}-\d\d-\d\d)-([a-f0-9]{12})\.dpapi$/;
const options = { windowsHide:true, maxBuffer:256*1024*1024, timeout:120000 };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function expired(files) {
  const owned = files.filter(name=>fileName.test(name)).sort().reverse();
  const daily = new Set(), weekly = new Set();
  return owned.filter(name=>{
    const date = fileName.exec(name)[1];
    const monday = new Date(date+'T00:00:00Z');
    if (Number.isNaN(+monday) || monday.toISOString().slice(0,10)!==date) return false;
    monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
    const week = monday.toISOString().slice(0,10);
    const dayCopy = daily.has(date) || daily.size < 7;
    const weekCopy = !weekly.has(week) && weekly.size < 4;
    if (dayCopy) daily.add(date);
    if (weekCopy) weekly.add(week);
    return !dayCopy && !weekCopy;
  });
}

export async function publicCatalog(fetchPage=fetch) {
  async function read(url) {
    assert.equal(new URL(url).origin, site);
    const response = await fetchPage(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000)});
    assert.equal(response.status,200);
    const text = await response.text();
    assert.ok(text.length<4_000_000);
    return text;
  }
  const urls = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  const maps = urls(await read(site+'/sitemap.xml')).filter(p=>/^https:\/\/cairoclothes\.com\/sitemap\/(stores|products)-\d+\.xml$/.test(p));
  const pages = new Set();
  for (const map of maps) {
    for (const p of urls(await read(map))) {
      assert.match(p,/^https:\/\/cairoclothes\.com\/(ar|en)\/(products|stores)\/[a-zA-Z0-9_-]+$/);
      for (const language of ['ar','en']) pages.add(p.replace(/\/(ar|en)\//,'/'+language+'/'));
    }
  }
  const records = [];
  for (const url of pages) {
    const html = await read(url);
    const type = url.includes('/products/')?'Product':'ClothingStore';
    const graphs = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>(.*?)<\/script>/gs)]
      .flatMap(m=>JSON.parse(m[1])['@graph']??[]);
    const item = graphs.find(g=>g['@type']===type);
    assert.ok(item?.name && (type!=='Product'||item.offers?.price!=null),'Missing public entry');
    records.push({url,item});
  }
  for(const kind of ['Product','ClothingStore']) assert.ok(records.some(x=>x.item['@type']===kind));
  return records;
}

function currentUser(mode, input) {
  assert.ok(['Protect','Unprotect'].includes(mode));
  const script = '$ErrorActionPreference="Stop";Add-Type -AssemblyName System.Security;'+
    '$b=New-Object System.IO.MemoryStream;[Console]::OpenStandardInput().CopyTo($b);'+
    '$r=[Security.Cryptography.ProtectedData]::'+mode+'($b.ToArray(),$null,"CurrentUser");'+
    '[Console]::OpenStandardOutput().Write($r,0,$r.Length)';
  return execFileSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',script],{...options,input});
}

function validate(file) {
  const data = JSON.parse(gunzipSync(currentUser('Unprotect',readFileSync(file))));
  assert.equal(data.format,1);
  const source = Buffer.from(data.archive,'base64');
  assert.equal(digest(source),data.sha256);
  assert.equal(source.readUInt32LE(0),0x04034b50);
  assert.ok(source.subarray(-40).equals(Buffer.from(data.commit)));
  assert.ok(data.catalog.length && data.catalog.every(p=>p.url.startsWith(site+'/')));
  return data;
}

async function main() {
  assert.equal(process.platform,'win32');
  const [repo,root,mode, ...extra] = process.argv.slice(2);
  assert.ok(repo && root && !extra.length);
  const folder=resolve(root);
  mkdirSync(folder,{recursive:true});
  if(mode==='--verify') {
    const files=readdirSync(folder).filter(name=>fileName.test(name));
    assert.ok(files.length);
    for (const name of files) {
      const data=validate(join(folder,name));
      console.log('Verified',name,data.catalog.length,'public entries',data.sha256);
    }
    return;
  }
  assert.equal(mode,undefined);
  const git = (...args)=>execFileSync('git.exe',['-C',resolve(repo),...args],options);
  const commit = git('rev-parse','--verify','refs/remotes/origin/main^{commit}').toString().trim();
  assert.match(commit,/^[0-9a-f]{40}$/);
  const files=git('ls-tree','-rz','--name-only',commit).toString().split('\0');
  assert.ok(files.includes('ops/silk-19/manual-release.md'));
  assert.ok(!files.some(f=>/(^|\/)(\.env|\.dev\.vars|\.git-credentials|id_rsa|\.npmrc)|\.(?:pem|pfx|key|kdbx|dump|sqlite|db|dpapi)$/i.test(f)));
  const now = new Date();
  const date = [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const target=join(folder,'cc-public-'+date+'-'+commit.slice(0,12)+'.dpapi');
  if (existsSync(target)) { validate(target); return; }
  const archive=git('archive','--format=zip',commit);
  const catalog=await publicCatalog();
  const body = {format:1,commit,time:now.toISOString(),catalog,sha256:digest(archive),archive:archive.toString('base64')};
  const encrypted=currentUser('Protect',gzipSync(JSON.stringify(body),{level:1}));
  const temp=target+'.'+process.pid+'.tmp';
  writeFileSync(temp,encrypted,{flag:'wx'});
  assert.deepEqual(validate(temp),body);
  renameSync(temp,target);
  console.log('Verified',commit,catalog.length,'public entries',body.sha256);
  for (const name of expired(readdirSync(folder))) {
    const file=join(folder,name);
    validate(file);
    unlinkSync(file);
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(e=>{console.error('Snapshot did not complete',e.code||e.name);process.exitCode=1;});
}

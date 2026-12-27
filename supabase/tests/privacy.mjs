// Run only from role-isolation.mjs in its in-memory database with synthetic accounts.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const version = '2026-12-27-v3';
const prior = '2026-11-23-v2';
const submit = 'select public.record_legal_acceptance($1,$2,$3,$4) as result';
const adminList = 'select * from public.list_minimal_legal_acceptances()';
const evidence = 'select * from public.legal_acceptances order by id';
const columns = ['id','document_id','version','document_hash','event_kind','locale','accepted_at'];

export async function exercisePrivacy({ db, query, testRole, actorId, storeId, sessionId, migrate, restore }) {
  const one = async (sql, params) => (await query(sql, params))[0];
  const count = async (source, params) => (await one('select count(*)::int as n from ' + source, params)).n;
  async function create(i, type = 'customer', provider = 'email') {
    const id = actorId(i);
    await query('insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values ($1,$2,$3,$4)',
      [id, 'synthetic-' + i + '@example.invalid', {account_type:type,full_name:'Sample ' + i}, {provider}]);
    await query("insert into auth.sessions values ($1,$2,now(),now()+interval '1 day')", [sessionId(i),id]);
    if (provider !== 'email') await query('insert into auth.identities values ($1,$2)', [id,provider]);
  }
  // Unlike the savepoint-based checks, these calls persist across roles in this disposable database.
  async function act(i, sql, params, aal = 'aal1') {
    await db.exec('begin');
    try {
      await query("select set_config('sample.actor',$1,true),set_config('sample.sid',$2,true),set_config('sample.aal',$3,true)",
        [actorId(i),sessionId(i),aal]);
      await db.exec('set local role authenticated');
      const result = await query(sql, params);
      await db.exec('commit');
      return result;
    } catch (error) {
      await db.exec('rollback');
      throw error;
    }
  }

  // A historical edition, detached evidence and active evidence must all survive cutover unchanged.
  const [{effective_at:cutoff}] = await query(`update public.legal_registration_config
    set effective_at=now(), version='2026-11-17-v1' returning effective_at`);
  for (const i of [201,202,203]) {
    await create(i);
    if (i===202) await query('update public.legal_registration_config set version=$1', [prior]);
    await act(i,submit,['customer','ar',i===201?'2026-11-17-v1':prior,true]);
    if (i!==203) await query('delete from auth.users where id=$1', [actorId(i)]);
  }
  const legacy = await query(evidence);
  assert.equal(legacy.length,6);
  assert.equal(legacy.filter(row=>row.acceptance_email).length,4);
  const docs = await query('select * from public.legal_document_versions order by version, document_id');
  await migrate();
  const oldRows = 'select * from cc_privacy.legacy_acceptances order by id';
  assert.deepEqual(await query(oldRows), legacy);
  assert.deepEqual(await query('select * from public.legal_document_versions where version<>$1 order by version, document_id',[version]),docs);
  assert.deepEqual(await one('select effective_at,version from public.legal_registration_config'),{effective_at:cutoff,version});
  assert.deepEqual(await query(evidence),[]);
  const access = 'select public.legal_session_has_access() as ok';
  assert.deepEqual(await act(203,access),[{ok:true}]);
  assert.deepEqual(await act(203,"select public.legal_registration_status()->'required' as required"),[{required:false}]);
  await act(203,submit,['customer','en',version,true]);
  assert.deepEqual(await query(evidence),[], 'Never attribute an old acceptance to the new text');

  const documents = await query('select * from public.legal_document_versions where version=$1 order by document_id',[version]);
  assert.equal(documents.length,4);
  const subject = async i => (await one('select subject_id from cc_privacy.subjects where account_id=$1',[actorId(i)]))?.subject_id;
  const rowsFor = key => query('select * from public.legal_acceptances where subject_id=$1 order by document_id',[key]);
  const subjects = new Map();
  for (const [i,type,locale,provider] of [
    [204,'customer','ar','email'], [205,'merchant','en','google'],
    [206,'customer','en','facebook'], [207,'merchant','ar','email'],
  ]) {
    await create(i,type,provider);
    const args = [type,locale,version,true];
    await testRole('new registration '+i,i,'aal1',async expect=>{
      await expect('cannot skip acceptance',access,[],[{ok:false}]);
      await expect('reject stale notice',submit,[type,locale,prior,true],'22023');
      await expect('must explicitly accept',submit,[type,locale,version,false],'22023');
      await expect('validate locale',submit,[type,'xx',version,true],'22023');
    });
    const [{result}] = await act(i,submit,args);
    assert.equal(result.account_type,type);
    assert.equal(result.required,false);
    const key = await subject(i);
    assert.ok(key && key!==actorId(i) && ![...subjects.values()].includes(key));
    subjects.set(i,key);
    const saved = await rowsFor(key);
    const required = documents.filter(d=>type==='merchant'||['terms','privacy'].includes(d.document_id));
    assert.equal(saved.length,type==='merchant'?4:2);
    assert.equal(new Set(saved.map(row=>row.accepted_at.getTime())).size,1);
    assert.deepEqual(saved,required.map((d,j)=>({
      ...d,id:saved[j].id,subject_id:key,accepted_at:saved[0].accepted_at,
      locale,event_kind:d.document_id==='privacy'?'acknowledged':'accepted',
    })));
    await act(i,submit,args);
    assert.deepEqual(await rowsFor(key),saved);
    assert.deepEqual(await act(i,access),[{ok:true}]);
  }

  assert.equal((await one("select to_regprocedure('public.list_legal_acceptances(text,bigint,text)') as fn")).fn,null);
  for (const [label,i,aal,sid] of [
    ['guest',0,'',0], ['shopper',204,'aal2',204], ['merchant',205,'aal1',205],
    ['admin without MFA',4,'aal1',4], ['admin with another session',4,'aal2',204],
  ]) {
    await testRole('private records '+label,i,aal,async expect=>{
      await expect('admin evidence unavailable',adminList,[],'42501');
      await expect('no raw records',evidence,[],'42501');
      await expect('no access to previous editions',oldRows,[],'42501');
    },sid);
  }
  const listed = await act(4,adminList,[],'aal2');
  assert.equal(listed.length,12);
  const visible = (await query(evidence)).reverse().map(row=>Object.fromEntries(columns.map(k=>[k,row[k]])));
  assert.deepEqual(listed,visible);
  await query("update auth.users set email='changed@example.invalid' where id=$1",[actorId(204)]);
  await query("update public.profiles set full_name='Changed' where id=$1",[actorId(204)]);
  await testRole('admin evidence',4,'aal2',async expect=>{
    await expect('no joined identity after profile changes',adminList,[],visible);
    const filtered='select * from public.list_minimal_legal_acceptances($1,$2)';
    await expect('cursor and document filter',filtered,[listed[2].id,'privacy'],
      visible.filter(row=>row.id<listed[2].id && row.document_id==='privacy'));
    await expect('reject invalid document',filtered,[null,'bad-document'],'22023');
    await expect('cannot tamper with evidence','delete from public.legal_acceptances',[],'42501');
    await expect('cannot update evidence',"update public.legal_acceptances set locale='en'",[],'42501');
    await expect('no old identities',oldRows,[],'42501');
    await expect('no identity map','select * from cc_privacy.subjects',[],'42501');
    await expect('no exceptions','select * from cc_privacy.held_evidence',[],'42501');
  });
  const privs = await query(`select p.proname,r.role_name from pg_proc p
    cross join (values ('anon'),('authenticated'),('service_role')) r(role_name)
    where p.pronamespace='cc_privacy'::regnamespace and has_function_privilege(r.role_name,p.oid,'EXECUTE')`);
  assert.deepEqual(privs,[]);
  const exposure = await query(`select c.relname,r.role_name from pg_class c
    cross join (values ('anon'),('authenticated'),('service_role')) r(role_name)
    where c.relkind='r' and (c.relnamespace='cc_privacy'::regnamespace or c.oid='public.legal_acceptances'::regclass)
      and (not c.relrowsecurity or has_table_privilege(r.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))`);
  assert.deepEqual(exposure,[]);

  // Optional choices cannot change contractual evidence or access to an active account.
  const choice = "select cc_privacy.record_choice($1,'updates','v1',$2,'ar',$3,$4)";
  const key = subjects.get(204);
  const events = 'cc_privacy.choices where subject_id=$1';
  const original = await rowsFor(key);
  for (const [index,grant] of [true,false,true].entries()) {
    const args = [actorId(204),'a'.repeat(64),grant,randomUUID()];
    await query(choice,args);
    await query(choice,args);
    assert.equal(await count(events,[key]),index+1);
    assert.deepEqual(await rowsFor(key),original);
    assert.deepEqual(await act(204,access),[{ok:true}]);
  }
  assert.equal(await count(events+" and event_kind='withdrawn'",[key]),1);
  assert.equal(await count(events+" and event_kind='granted'",[key]),2);

  const hold = randomUUID();
  const held = 'cc_privacy.held_evidence where case_id=$1';
  const review = 'select cc_privacy.review_hold($1,$2)';
  await query("select cc_privacy.open_hold($1,'dispute',$2,$3)",[hold,randomUUID(),[original[0].id]]);
  const schedule = `select review_due_at between now()+interval '90 days - 1 minute'
    and now()+interval '90 days + 1 minute' as ok from cc_privacy.holds where case_id=$1`;
  assert.deepEqual(await one(schedule,[hold]),{ok:true});
  const wiped = async i => {
    assert.equal(await subject(i),undefined);
    assert.deepEqual(await rowsFor(subjects.get(i)),[]);
    assert.equal(await count(events,[subjects.get(i)]),0);
  };
  const erase = 'select public.self_delete_account($1) as result';
  const deleted = [{result:{deleted:true}}];
  await testRole('active shopper deletion',204,'aal1',async expect=>{
    await expect('requires confirmation',erase,[false],'22023');
  });
  // Simulate a failed transaction after the account deletion step. No partial purge may survive.
  await testRole('shopper deletion rollback',204,'aal1',async expect=>{
    await expect('can start the deletion',erase,[true],deleted);
    await expect('account still usable after rollback',access,[],[{ok:true}]);
  });
  assert.deepEqual(await rowsFor(key),original);
  assert.equal(await count(events,[key]),3);
  const snapshot = restore && await db.dumpDataDir('none');
  assert.deepEqual(await act(204,erase,[true]),deleted);
  await wiped(204);
  assert.equal(await count(held,[hold]),1);
  assert.equal((await act(4,adminList,[],'aal2')).length,listed.length-2);
  await query(review,[hold,false]);
  assert.deepEqual(await one(schedule,[hold]),{ok:true});
  await query(review,[hold,true]);
  assert.equal(await count(held,[hold]),0);
  assert.equal(await count('cc_privacy.holds where case_id=$1',[hold]),0);
  assert.equal((await rowsFor(subjects.get(205))).length,4);
  if (snapshot) {
    // A restore may predate completed erasure and release decisions. Replay the
    // two synthetic operations in the isolated copy before considering it usable.
    const copy = restore(snapshot);
    try {
      const read = async () => (await copy.query(`select
        (select count(*)::int from cc_privacy.subjects where account_id=$1) as links,
        (select count(*)::int from public.legal_acceptances where subject_id=$2) as evidence,
        (select count(*)::int from cc_privacy.choices where subject_id=$2) as choices,
        (select count(*)::int from cc_privacy.held_evidence where case_id=$3) as snapshots,
        (select count(*)::int from public.legal_acceptances where subject_id=$4) as unaffected`,
      [actorId(204),key,hold,subjects.get(205)])).rows[0];
      const before = await read();
      assert.equal(before.links,1);
      assert.equal(before.evidence,2);
      await copy.query('delete from auth.users where id=$1',[actorId(204)]);
      await copy.query(review,[hold,true]);
      assert.deepEqual(await read(),{links:0,evidence:0,choices:0,snapshots:0,unaffected:4});
      assert.deepEqual((await copy.query(oldRows)).rows,legacy);
      console.log('PASS isolated replay of consent deletion and hold closure');
    } finally {
      await copy.close();
    }
  }

  // Test support escalation for a shared store, partial media cleanup and the subsequent retry.
  const merchant = actorId(205), shop = storeId(205), path = shop + '/sample.webp';
  await query(`insert into public.stores(id,owner_id,slug,name_ar,name_en,area_id,address_ar,address_en,status)
    values ($1,$2,'privacy-test','محل','Sample','test-zone','القاهرة','Cairo','active')`,[shop,merchant]);
  await query("insert into public.store_members(store_id,profile_id,member_role) values ($1,$2,'manager')",[shop,actorId(207)]);
  await testRole('shared store',205,'aal1',async expect=>{
    await expect('does not purge shared data',erase,[true],'55000');
  });
  await query('delete from public.store_members where store_id=$1 and profile_id=$2',[shop,actorId(207)]);
  await query("insert into storage.objects(bucket_id,name,owner_id) values ('product-images',$1,$2)",[path,merchant]);
  for(let i=0;i<2;i++) {
    assert.deepEqual(await act(205,erase,[true]),[{result:{deleted:false,image_paths:[path]}}]);
    assert.equal((await rowsFor(subjects.get(205))).length,4);
  }
  await query("delete from storage.objects where bucket_id='product-images' and name=$1",[path]);
  assert.deepEqual(await act(205,erase,[true]),deleted);
  await wiped(205);

  // Archive is reversible. Only the confirmed permanent deletion removes new evidence.
  const purge = "select public.permanently_delete_archived_account('shopper',$1) as result";
  await testRole('admin before archive',4,'aal2',async expect=>{
    await expect('cannot purge an active shopper',purge,[actorId(206)],'55000');
  });
  await act(4,"select public.change_shopper_account_status($1,'soft_delete')",[actorId(206)],'aal2');
  assert.equal((await rowsFor(subjects.get(206))).length,2);
  assert.deepEqual(await act(4,purge,[actorId(206)],'aal2'),deleted);
  await wiped(206);
  await query('update auth.users set deleted_at=now() where id=$1',[actorId(207)]);
  await wiped(207);
  assert.deepEqual(await act(203,erase,[true]),deleted);
  assert.deepEqual(await query(oldRows),legacy);
  assert.deepEqual(await query(evidence),[]);
}

// Offline transactions from role-isolation.mjs. Each expect() uses a savepoint.
export async function exerciseApplicationRetries({ db, query, testRole, actorId }) {
  const slug = 'sample-' + 'a'.repeat(32);
  const submit = `select public.submit_store_application($1,'محل','Sample','test-zone',
    'القاهرة','Cairo','Contact','+201012345678','','',true) as result`;
  const lookup = `select s.id,s.status,s.location_url from public.stores s
    join public.store_members m on m.store_id=s.id
    where s.slug=$1 and m.profile_id=$2 and m.member_role='owner'`;
  const location = `update public.stores set location_url=$2
    where id=$1 and status='pending' and location_url is null returning id`;
  await testRole('store application retries', 1, 'aal1', async expect => {
    const [{ result: { id } }] = await query(submit, [slug]);
    await expect('concurrent slug is unique', submit, [slug], '23505');
    await expect('owner can recover pending application', lookup, [slug, actorId(1)],
      [{ id, status: 'pending', location_url: null }]);
    const url = 'https://maps.google.com/?q=30,31';
    await expect('owner can fill an empty location', location, [id, url], [{ id }]);
    await query(location, [id, url]);
    await expect('a later edit cannot be overwritten', location, [id, url + '1'], []);
    for (let index = 1; index < 10; index++) await query(submit, [slug + '-' + index]);
    await expect('cap precedes unique constraint on tenth replay', submit, [slug], '23514');
    await expect('lookup works at capacity', lookup, [slug, actorId(1)],
      [{ id, status: 'pending', location_url: url }]);
    await db.exec('reset role');
    await query("update public.store_members set member_role='manager' where store_id=$1", [id]);
    await db.exec('set local role authenticated');
    await expect('manager cannot recover an owner application', lookup, [slug, actorId(1)], []);
  });

  await testRole('search refresh', 3, 'aal2', async expect => {
    const charge = 'select public.weekly_shopper_search($1) as result';
    const ids = Array.from({ length: 6 }, () => crypto.randomUUID());
    await query(charge, [ids[0]]);
    await expect('same request remains at four', charge, [ids[0]], [{ result: { allowed: true, remaining: 4 } }]);
    for (const id of ids.slice(1, 5)) await query(charge, [id]);
    await expect('a sixth request is denied', charge, [ids[5]], [{ result: { allowed: false, remaining: 0 } }]);
    await expect('refresh still works at zero', charge, [ids[4]], [{ result: { allowed: true, remaining: 0 } }]);
  });
}

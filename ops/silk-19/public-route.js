// Only fixed buckets cross the analytics boundary. Never return a slug,
// query, locale, account path or identifier as a category.
const sections = new Set(['men','women','kids','locations','stores','products','online-stores','areas','categories','clothes']);
export function publicBucket(pathname) {
  if (pathname === '/' || /^\/(?:ar|en)\/?$/.test(pathname)) return 'home';
  const section = /^\/(?:ar|en)\/([^/]+)(?:\/|$)/.exec(pathname)?.[1];
  return sections.has(section) ? section : null;
}

export function validBucket(bucket) {
  return bucket === 'home' || sections.has(bucket);
}

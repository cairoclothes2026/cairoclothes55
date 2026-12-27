import {readFileSync,writeFileSync} from 'node:fs';
const files = ["cc-silk-19a-still.svg","cc-auth-12.mjs","cc-price-12.mjs","cc-price-13.mjs","cc-price-19.mjs","product-photo-worker.js",
  "cc-header-17.css","cc-interface-17.css","cc-strip-17.css","cc-interface-17.mjs","cc-nav-17.mjs",
  "cc-hero-17.mjs","cc-scene-17.mjs","cc-family-17.webp","cc-shopA-17.webp","cc-shopB-17.webp","cc-floor-17.webp",
  "images/cc-walk-frame-17-3.webp","cairo-clothes-hanger.png","favicon.ico"];
const artwork = Object.fromEntries(files.map(file=>['/'+file,readFileSync(new URL('../../public/'+file,import.meta.url),/\.(?:webp|png|ico)$/.test(file)?'base64':'utf8')]));
// Cached v16 documents should fetch current controls, never the old scripts.
for (const alias of ["cc-header-16.css","cc-interface-16.css","cc-interface-16.mjs","cc-nav-16.mjs"]) {
  artwork['/'+alias] = artwork['/'+alias.replace('-16.', '-17.')];
}
writeFileSync(new URL('./silk-assets.js',import.meta.url),'const artwork = '+JSON.stringify(artwork)+';\nexport default artwork;\n');

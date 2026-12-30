import {readFileSync,writeFileSync} from 'node:fs';
const files = ["cc-silk-19a-still.svg","cc-auth-12.mjs","cc-price-12.mjs","cc-price-13.mjs","cc-price-19.mjs","product-photo-worker.js",
  "cc-header-17.css","cc-interface-17.css","cc-strip-17.css","cc-interface-17.mjs","cc-nav-17.mjs",
  "fonts/Alyamama-OFL.txt","fonts/Alyamama-Regular.woff2","fonts/AndadaPro-Regular.woff2","fonts/ArefRuqaa-Regular.woff2","fonts/Cinzel-Bold.woff2","fonts/Cinzel-Regular.woff2","fonts/Courgette-Regular.woff2",
  "cc-hero-24.mjs","cc-walk-24.webm","images/cc-walk-frame-24.webp","cairo-clothes-hanger.png","favicon.ico"];
const artwork = Object.fromEntries(files.map(file=>['/'+file,readFileSync(new URL('../../public/'+file,import.meta.url),/\.(?:webp|png|ico|webm|woff2)$/.test(file)?'base64':'utf8')]));
// Cached v16 documents should fetch current controls, never the old scripts.
for (const alias of ["cc-header-16.css","cc-interface-16.css","cc-interface-16.mjs","cc-nav-16.mjs"]) {
  artwork['/'+alias] = artwork['/'+alias.replace('-16.', '-17.')];
}
writeFileSync(new URL('./silk-assets.js',import.meta.url),'const artwork = '+JSON.stringify(artwork)+';\nexport default artwork;\n');

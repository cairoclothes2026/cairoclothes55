import {readFileSync,writeFileSync} from 'node:fs';
const files = ["cc-silk-19a.css","cc-silk-19a.svg","cc-silk-19a-still.svg","cc-walk-1.mjs","cc-street-1.webp",
  "cc-interface-12.css","cc-interface-12.mjs","cc-nav-12.mjs","cc-price-12.mjs","cc-auth-12.mjs",
  "cc-interface-13.css","cc-interface-13.mjs","cc-nav-13.mjs","cc-price-13.mjs",
  "cc-header-15.css","cc-interface-15.css","cc-interface-15.mjs","cc-nav-15.mjs",
  "cc-hero-15.mjs","cc-scene-15.mjs","cc-family-15.webp","cc-street-15.webp",
  "cc-header-16.css","cc-interface-16.css","cc-interface-16.mjs","cc-nav-16.mjs",
  "cc-header-17.css","cc-interface-17.css","cc-strip-17.css","cc-interface-17.mjs","cc-nav-17.mjs",
  "cc-hero-17.mjs","cc-scene-17.mjs","cc-family-17.webp","cc-shopA-17.webp","cc-shopB-17.webp","cc-floor-17.webp",
  "images/cc-walk-frame-17-2.webp","cairo-clothes-hanger.png","favicon.ico"];
const artwork = Object.fromEntries(files.map(file=>['/'+file,readFileSync(new URL('../../public/'+file,import.meta.url),/\.(?:webp|png|ico)$/.test(file)?'base64':'utf8')]));
writeFileSync(new URL('./silk-assets.js',import.meta.url),'export default '+JSON.stringify(artwork)+';\n');

import {readFileSync,writeFileSync} from 'node:fs';
const files = ["cc-silk-19a.css","cc-silk-19a.svg","cc-silk-19a-still.svg","cc-walk-1.mjs","cc-street-1.webp"];
const artwork = Object.fromEntries(files.map(file=>['/'+file,readFileSync(new URL('../../public/'+file,import.meta.url),file.endsWith('.webp')?'base64':'utf8')]));
writeFileSync(new URL('./silk-assets.js',import.meta.url),'export default '+JSON.stringify(artwork)+';\n');

import { brotliDecompressSync } from 'node:zlib';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const globals = read('app/globals.css').toString();
const home = read('components/home/home.css').toString();

// WOFF2 uses a variable-length table directory before the Brotli stream.
// These are lossless wraps of the original local fonts, without subsetting
// or glyph transforms. Verify every compressed table against its source.
function verifyWebFont(path, data) {
  assert.equal(data.toString('ascii',0,4), 'wOF2');
  assert.equal(data.readUInt32BE(8), data.length);
  const source = read('public'+path.replace('.woff2', path.includes('Cinzel')?'.otf':'.ttf'));
  assert.equal(data.readUInt32BE(4), source.readUInt32BE(0));
  const count = data.readUInt16BE(12);
  assert.equal(count, source.readUInt16BE(4));
  assert.ok(data.length < source.length);
  let cursor = 48;
  for (let i=0;i<count;i++) {
    const flag = data.readUInt8(cursor++);
    if ((flag & 63) === 63) cursor += 4;
    const isGlyphTable = [10,11].includes(flag & 63);
    assert.equal(flag >>> 6, isGlyphTable ? 3 : 0, 'Unexpected WOFF2 transform');
    let value = 0, octet;
    do {
      octet = data.readUInt8(cursor++);
      value = value * 128 + (octet & 127);
    } while (octet & 128);
    assert.equal(value, source.readUInt32BE(12+16*i+12));
  }
  const raw = brotliDecompressSync(data.subarray(cursor, cursor+data.readUInt32BE(20)));
  let offset = 0;
  for (let i=0;i<count;i++) {
    const start = 12+16*i, pos = source.readUInt32BE(start+8), length = source.readUInt32BE(start+12);
    // Container checksum changes when repacking.
    if(source.toString('ascii',start,start+4)!=='head'){
      assert.ok(raw.subarray(offset,offset+length).equals(source.subarray(pos,pos+length)),path);
    }
    offset += length;
  }
  assert.equal(offset,raw.length);
  return source;
}

test('catalog fonts are local, declared once and backed by readable font tables', () => {
  const fonts = [...(globals + home).matchAll(/@font-face\s*\{([^}]+)\}/g)];
  const paths = new Set();
  for (const [, block] of fonts) {
    const src = block.match(/url\(['"]?(\/fonts\/[^'")]+)['"]?\)/)?.[1];
    assert.ok(src && !paths.has(src), 'missing or duplicate font URL ' + src);
    paths.add(src);
    const data = read('public' + src);
    const file = src.endsWith('.woff2') ? verifyWebFont(src, data) : data;
    assert.ok(['00010000', '4f54544f'].includes(file.subarray(0, 4).toString('hex')), src);
    const tables = new Set();
    for (let i = 0; i < file.readUInt16BE(4); i++) {
      const start = 12 + 16 * i;
      assert.ok(file.readUInt32BE(start + 8) + file.readUInt32BE(start + 12) <= file.length, src);
      tables.add(file.toString('ascii', start, start + 4));
    }
    assert.ok(tables.has('cmap') && tables.has('head'), src);
  }
  for (const file of ['app/(default)/layout.tsx', 'app/[locale]/layout.tsx']) {
    const links = [...read(file).toString().matchAll(/href="(\/fonts\/[^"]+)"/g)];
    for (const [, link] of links) assert.ok(paths.has(link), file + ' ' + link);
  }
  assert.ok(paths.size > 0);
});

test('tab and home-screen icons share a square PNG asset', () => {
  const source = read('lib/base-metadata.ts').toString();
  const url = source.match(/const siteIcon = ['"]([^'"]+)['"]/)?.[1];
  assert.match(source, /url:\s*siteIcon/);
  assert.match(source, /apple:\s*siteIcon/);
  const png = read('public' + url);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), png.readUInt32BE(20));
  assert.ok(png.readUInt32BE(16) >= 180);
  const size = png.readUInt32BE(16);
  assert.ok(source.includes(`sizes: '${size}x${size}'`));
  assert.ok(read('components/HomePage.tsx').toString().includes(`logo: absoluteSiteUrl('${url}')`));
  for (const url of ['cairo-clothes-mark.png', 'favicon.png', 'icon.png', 'apple-icon.png', 'apple-touch-icon.png']) {
    assert.deepEqual(png, read('public/' + url));
  }
});

test('one stationary header image renders before hydration and only the stripe field moves', () => {
  const mark = read('components/AnimatedWordmark.tsx').toString();
  const sheet = read('public/cc-header-17.css').toString();
  assert.doesNotMatch(mark + sheet + globals, /wordmark-player|<canvas|useEffect|signature-motion|tee-3d|shorts-3d|sweatshirt-3d/);
  assert.equal(mark.match(/<Image\b/g)?.length, 1);
  assert.match(mark, /<Image className="cc-header-ink" src="\/cairo-signature-cream.webp".*width=\{1695\} height=\{288\}/);
  assert.match(sheet, /img\.cc-header-ink\s*\{[^}]*aspect-ratio:\s*1182 \/ 288;[^}]*object-position:\s*left center;/);
  assert.match(sheet, /prefers-reduced-motion:\s*no-preference[\s\S]+animation:\s*cc-field-left 8s linear infinite/);
  const webp = read('public/cairo-signature-cream.webp');
  assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8X');
  assert.equal(webp.readUInt32LE(4) + 8, webp.length);
  assert.equal(webp[20] & 0x10, 0x10, 'the header mark must preserve alpha');
  assert.equal(webp.readUIntLE(24, 3) + 1, 1695);
  assert.equal(webp.readUIntLE(27, 3) + 1, 288);
});

test('header artwork sits directly on the charcoal surface on mobile and desktop', () => {
  const shell = read('app/storefront.css').toString();
  const ink = read('public/cc-header-17.css').toString();
  assert.match(shell, /\.persistent-brand>a,html body \.cc-header \.cc-brand,html body \.cc-mobile-brand \.cc-brand\s*\{[^}]*background: transparent;/);
  assert.match(shell, /\.persistent-brand,html body \.cc-home \.cc-mobile-brand\s*\{[^}]*background: var\(--green\) !important;/);
  assert.match(home, /--cc-mobile-brand-surface: var\(--green\)/);
  assert.match(ink, /filter:\s*url\("#cc-light-ink"\)/);
});

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(n => {
    const s = parseInt(n, 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('all interface styles use the eight approved colors', () => {
  const palette = new Set(['#252422', '#EB5E28', '#ECE8DF', '#CCC5B9', '#403D39', '#655F55', '#938A7C', '#FFFCF2']);
  for (const dir of ['app', 'components']) {
    for (const file of readdirSync(new URL('../' + dir, import.meta.url), { recursive: true })) {
      if (!file.endsWith('.css')) continue;
      const css = read(dir + '/' + file.replaceAll('\\', '/')).toString();
      for (const [hex] of css.matchAll(/#[a-f0-9]{3,8}\b/gi)) {
        assert.ok(palette.has(hex.toUpperCase()), file + ' ' + hex);
      }
      assert.doesNotMatch(css, /:\s*(?:black|white)\b/i, file);
    }
  }
});

test('public palette preserves contrast for prices, buttons, footer and status messages', () => {
  const colors = Object.fromEntries([...globals.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, k, v]) => [k, v]));
  assert.deepEqual(colors, {
    green: '#252422', orange: '#EB5E28', cream: '#ECE8DF', stone: '#CCC5B9',
    burgundy: '#403D39', slate: '#655F55', border: '#938A7C', paper: '#FFFCF2',
  });
  for (const [, name, source] of globals.matchAll(/--([\w-]+):\s*var\(--([\w-]+)\);/g)) {
    colors[name] = colors[source];
  }
  // Orange is an accent for icons and indicators. Body copy uses charcoal and light surfaces.
  assert.ok((luminance(colors.orange) + 0.05) / (luminance(colors.green) + 0.05) >= 3);
  for (const [fg, bg] of [
    [colors.navy, colors.paper], [colors.burgundy, colors.paper],
    [colors.slate, colors.cream], [colors.green, colors.stone],
    [colors.gold, colors.navy], [colors.plum, colors.paper],
    [home.match(/\.cc-avail\.is-on\s*\{\s*color:\s*(#\w+)/)[1], colors.paper],
    [home.match(/\.cc-avail\.is-off\s*\{\s*color:\s*(#\w+)/)[1], colors.paper],
  ]) {
    const [dark, light] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
    assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, fg + ' on ' + bg);
  }
  assert.match(home, /\.cc-footer-copy\s*\{[^}]*color:\s*var\(--cc-gold\)/);
  assert.match(home, /\.cc-compare-btn:hover:not\([^)]*\.is-active/);
});

test('the hero has no legacy poster and only falls back to the current first frame', () => {
  const sections = read('components/home/HomeSections.tsx').toString();
  assert.ok(sections.includes('media="(max-width: 600px)" srcSet="data:image/gif;'));
  assert.ok(!sections.includes('cairo-shopping-family-mobile.webp'));
  assert.match(read('app/storefront.css').toString(), /@media\s*\(max-width:\s*600px\)\s*\{\s*[^{}]*section\.cc-hero\s*\{\s*display:\s*none/);
  assert.doesNotMatch(sections + read('public/cc-hero-23.mjs').toString(), /cairo-shopping-family|cc-walk-frame-(?:17|20)/);
  assert.match(sections, /<Image src=\{still\} alt="" width=\{1920\} height=\{1080\}/);
  assert.ok(sections.includes('/images/cc-walk-frame-22.webp'));
  assert.ok(home.includes('/images/cairo-terrace-781.webp'));
  for (const [name, width, height] of [['cc-walk-frame-22', 1920, 1080], ['cairo-terrace-781', 2172, 724]]) {
    const webp = read('public/images/' + name + '.webp');
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
    assert.equal(webp.readUInt32LE(4) + 8, webp.length);
    const chunk = webp.indexOf('VP8 ');
    assert.ok(chunk >= 12);
    assert.equal(webp.readUInt16LE(chunk + 14) & 0x3fff, width);
    assert.equal(webp.readUInt16LE(chunk + 16) & 0x3fff, height);
  }
});

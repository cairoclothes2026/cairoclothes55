// Regenerate the self-contained SVG from the approved, transparent wordmark with
// node scripts/generate-wordmark-motion.mjs. This runs offline, never in a visitor's browser.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const publicDir = new URL('../public/', import.meta.url);
const original = await readFile(new URL('cairo-clothes-wordmark.webp', publicDir));
const { data, info: { width, height } } = await sharp(original).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const pixelCount = width * height;
if (width !== 768 || height !== 258) throw new Error('Retrace the letter paths for the new artwork dimensions.');

const fps = 120;
const totalFrames = 4 * fps;
// Store the approved stroke timing once for the header's Canvas player. Each
// pixel encodes its start (R:G) and fade duration (B) in 1/64-frame ticks.
const headerTiming = Buffer.alloc(pixelCount * 3);
// Seeds identify separate pieces of ink. Durations are frames at 120 fps.
const words = [
  { name: 'Cairo', start: 0, letters: [
    { seed: [28,130], strokes: [
      [120, [[232,63],[197,32],[140,19],[87,32],[45,70],[28,126],[41,180],[75,216],[118,232],[153,221],[180,190],[211,151],[249,118],[289,100],[330,95],[367,107],[394,138]]],
      [16, [[400,137],[401,104],[401,78]]],
    ] },
    { seed: [452,99], strokes: [[16, [[457,77],[457,113],[455,148]]]] },
    { seed: [458,36], strokes: [[12, [[446,53],[457,36],[469,17]]]] },
    { seed: [520,93], strokes: [
      [16, [[520,78],[520,102],[520,146]]],
      [16, [[520,131],[538,108],[558,98],[579,96],[599,104]]],
    ] },
    { seed: [691,91], strokes: [
      [80, [[615,150],[633,117],[656,101],[680,96],[710,104],[733,130],[745,162],[740,192],[722,220],[697,237],[666,243],[545,243],[423,243],[310,243],[245,242],[224,238],[207,227]]],
    ] },
  ] },
  { name: 'Clothes', start: 276, letters: [
    { seed: [219,189], strokes: [[28, [[280,156],[270,150],[252,150],[235,161],[221,180],[214,201],[216,220]]]] },
    { seed: [302,157], strokes: [[20, [[315,121],[307,135],[301,162],[291,201],[295,211],[314,207]]]] },
    { seed: [328,182], strokes: [[28, [[355,157],[341,160],[329,174],[328,190],[336,203],[353,210],[368,206],[379,193],[381,178],[373,164],[355,157]]]] },
    { seed: [418,158], strokes: [
      [20, [[425,135],[421,157],[415,187],[417,202],[427,210],[443,208],[457,197]]],
      [12, [[392,159],[420,159],[455,159]]],
    ] },
    { seed: [484,143], strokes: [
      [16, [[484,124],[482,170],[480,218]]],
      [20, [[482,178],[498,160],[516,157],[529,166],[532,184],[533,204],[540,212],[551,207]]],
    ] },
    { seed: [570,180], strokes: [
      [32, [[563,188],[585,187],[606,182],[614,173],[610,162],[599,157],[580,161],[569,174],[565,187],[573,203],[590,211],[608,210],[631,201]]],
      [28, [[632,201],[649,211],[666,213],[685,206],[691,196],[682,190],[663,182],[652,174],[658,164],[674,157],[695,156],[710,166]]],
    ] },
  ] },
];

// The ink front follows a smooth spline. Projection onto
// the tangent lets the front progressively cross the broad, flat ends of letters.
function sampleStroke(points) {
  const samples = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[Math.max(0, i - 2)], b = points[i - 1], c = points[i], d = points[Math.min(i + 1, points.length - 1)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      const t = j / steps;
      const point = b.map((v, k) => v + .5 * t * ((c[k] - a[k]) + t * ((2*a[k] - 5*v + 4*c[k] - d[k]) + t * (3*v - a[k] - 3*c[k] + d[k]))));
      const prev = samples.at(-1);
      if (prev) length += Math.hypot(point[0]-prev.x, point[1]-prev.y);
      samples.push({ x: point[0], y: point[1], length });
    }
  }
  return samples.map((p, i) => {
    const prev = samples[Math.max(0, i-1)], next = samples[Math.min(samples.length-1, i+1)];
    const dx = next.x-prev.x, dy = next.y-prev.y, distance = Math.hypot(dx,dy);
    return { ...p, dx: dx/distance, dy: dy/distance };
  });
}

function neighbours(i) {
  const x = i % width, y = Math.floor(i / width);
  const adjacent = [];
  if (x > 0) adjacent.push(i - 1);
  if (x + 1 < width) adjacent.push(i + 1);
  if (y > 0) adjacent.push(i - width);
  if (y + 1 < height) adjacent.push(i + width);
  return adjacent;
}

// Flood each connected letter before assigning a stroke. This prevents a pen
// passing close to another glyph from revealing a detached fragment ahead of time.
function labelLetters(letters, layer) {
  const labels = new Int16Array(pixelCount).fill(-1);
  const queue = new Int32Array(pixelCount);
  let end = 0;
  for (const [label, { seed: [x,y] }] of letters.entries()) {
    const i = y*width+x;
    if (layer[4*i+3] <= 32) throw new Error('Seed is outside the ink: ' + [x,y]);
    labels[i] = label;
    queue[end++] = i;
  }
  for (let head = 0; head < end; head++) {
    const p = queue[head];
    for (const n of neighbours(p)) if (labels[n] < 0 && layer[4*n+3] > 32) {
      labels[n] = labels[p];
      queue[end++] = n;
    }
  }
  // Extend the field across transparent areas as well. This preserves the
  // timing of the anti-aliased outlines when the logo is drawn at header sizes.
  let head = 0;
  while (head < end) {
    const p = queue[head++];
    for (const n of neighbours(p)) if (labels[n] < 0) {
      labels[n] = labels[p];
      queue[end++] = n;
    }
  }
  for (let i=0; i<pixelCount; i++) if (layer[4*i+3] && labels[i] < 0) throw new Error('Untraced ink at pixel ' + i);
  return labels;
}

// Grow from a single tip inside each connected ink shape. A pixel becomes
// eligible only after adjacent ink has arrived. This prevents a nearby curve
// or a crossing from leaving isolated flecks ahead of the pen.
function makeConnectedField(initial, ink, w, h) {
  const time = new Int32Array(ink.length).fill(-1);
  let tip = -1;
  for (let p = 0; p < ink.length; p++) {
    if (ink[p] > 32 && (tip === -1 || initial[p] < initial[tip])) tip = p;
  }
  const buckets = [[tip]];
  time[tip] = 0;
  const visited = [];
  for (let tick = 0; tick < buckets.length; tick++) {
    for (const p of buckets[tick] ?? []) {
      visited.push(p);
      const x = p % w, y = Math.floor(p / w);
      for (let ny = Math.max(0, y-1); ny <= Math.min(h-1, y+1); ny++) {
        for (let nx = Math.max(0, x-1); nx <= Math.min(w-1, x+1); nx++) {
          const n = ny*w + nx;
          if (time[n] !== -1 || ink[n] <= 32) continue;
          const arrival = Math.max(initial[n], tick + 3);
          time[n] = arrival;
          (buckets[arrival] ??= []).push(n);
        }
      }
    }
  }
  const last = buckets.length - 1;
  // A crossing can put two adjacent areas far apart on the pencilled timeline.
  // Pace the front mostly by the amount of actual ink, so it never waits in
  // transparent space between a stem and its crossbar.
  const inkMass = new Float64Array(last + 1);
  for (const p of visited) inkMass[time[p]] += ink[p];
  for (let t = 1; t <= last; t++) inkMass[t] += inkMass[t-1];
  // Edge pixels inherit the timing of the nearest interior ink. Extending it
  // into the transparent margins avoids a fringe during image resampling.
  for (let i = 0; i < visited.length; i++) {
    const p = visited[i], x = p % w, y = Math.floor(p / w);
    const adjacent = [];
    if (x > 0) adjacent.push(p-1);
    if (x+1 < w) adjacent.push(p+1);
    if (y > 0) adjacent.push(p-w);
    if (y+1 < h) adjacent.push(p+w);
    for (const n of adjacent) if (time[n] === -1) {
      time[n] = time[p];
      visited.push(n);
    }
  }
  const totalInk = inkMass[last] - inkMass[0];
  return Buffer.from(time.map(t => {
    const deposited = (inkMass[t] - inkMass[0]) / totalInk;
    const progress = .2 * t / last + .8 * deposited;
    return Math.round(255 * (1 - progress));
  }));
}

async function buildLetter(letter, wordLayer, labels, label, start, id) {
  let x0=width, y0=height, x1=0, y1=0;
  for (let i=0; i<pixelCount; i++) {
    if (labels[i] !== label || !wordLayer[4*i+3]) continue;
    const x=i%width, y=Math.floor(i/width);
    x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
  }
  const w=x1-x0+1, h=y1-y0+1;
  const rgba=Buffer.alloc(w*h*4), ink=Buffer.alloc(w*h);
  const projections = new Float32Array(w*h), chosen = new Uint8Array(w*h);
  let duration = 0;
  const strokes = letter.strokes.map(([frames,points]) => {
    const stroke = { start:duration, frames, samples:sampleStroke(points), min:Infinity, max:-Infinity };
    duration += frames;
    return stroke;
  });
  for (let i=0; i<w*h; i++) {
    const x=x0+i%w, y=y0+Math.floor(i/w), p=y*width+x;
    if (labels[p] !== label || !wordLayer[4*p+3]) continue;
    wordLayer.copy(rgba, 4*i, 4*p, 4*p+4);
    ink[i] = rgba[4*i+3];
    let best=Infinity;
    for (const [j,stroke] of strokes.entries()) {
      for (const q of stroke.samples) {
        const dx=x-q.x, dy=y-q.y, squared=dx*dx+dy*dy;
        if (squared >= best) continue;
        best=squared;
        chosen[i]=j;
        projections[i]=q.length + dx*q.dx + dy*q.dy + .17*Math.sqrt(squared);
      }
    }
    if (ink[i] > 32) {
      const s=strokes[chosen[i]];
      s.min=Math.min(s.min,projections[i]); s.max=Math.max(s.max,projections[i]);
    }
  }
  const initial = new Uint16Array(w*h);
  for (let i=0; i<w*h; i++) {
    if (!ink[i]) continue;
    const s=strokes[chosen[i]];
    const part=Math.max(0, Math.min(1, (projections[i]-s.min)/(s.max-s.min)));
    initial[i]=Math.round(4095*(s.start+s.frames*part)/duration);
  }
  const times = makeConnectedField(initial, ink, w, h);
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const sourcePixel = (y0 + Math.floor(i / w)) * width + x0 + i % w;
    const reveal = (255 - times[i]) / 255 * duration * 100 / 101;
    headerTiming.writeUInt16BE(Math.round((start + reveal) * 64), sourcePixel * 3);
    headerTiming[sourcePixel * 3 + 2] = Math.max(1, Math.round(duration * 64 / 101));
  }
  const art = (await sharp(rgba,{raw:{width:w,height:h,channels:4}}).webp({lossless:true,effort:6}).toBuffer()).toString('base64');
  // Keep per-pixel arrival time in red and animation progress in green.
  // A fixed filter can read both, including in WebKit's SVG image renderer.
  const arrival = Buffer.alloc(times.length * 3);
  for (let i = 0; i < times.length; i++) arrival[i * 3] = times[i];
  const field = (await sharp(arrival, { raw: { width: w, height: h, channels: 3 } })
    .png({ compressionLevel: 9 }).toBuffer()).toString('base64');
  const size = `x="${x0}" y="${y0}" width="${w}" height="${h}"`;
  return {
    defs: `<filter id="${id}-front" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  100 101 0 0 -100"/>
</filter>
<mask id="${id}" maskUnits="userSpaceOnUse" ${size} style="mask-type:alpha">
  <g filter="url(#${id}-front)">
    <image ${size} href="data:image/png;base64,${field}"/>
    <rect ${size} fill="#000000" color-interpolation="sRGB" style="mix-blend-mode:screen"><animate attributeName="fill" from="#000000" to="#00ff00" begin="${start/fps}s" dur="${duration/fps}s" fill="freeze"/></rect>
  </g>
</mask>`,
    image: `<image class="ink" ${size} mask="url(#${id})" href="data:image/webp;base64,${art}"/>`,
  };
}

const parts = [];
let cursor = 0;
for (const [index,word] of words.entries()) {
  if (cursor !== word.start) throw new Error('Unexpected start for ' + word.name);
  const layer = Buffer.from(data);
  for (let i=0; i<pixelCount; i++) {
    const redInk=data[4*i] > 1.5*data[4*i+1];
    if (redInk !== (index===1)) layer.fill(0,4*i,4*i+4);
  }
  const labels = labelLetters(word.letters, layer);
  for (const [label,letter] of word.letters.entries()) {
    parts.push(await buildLetter(letter,layer,labels,label,cursor,word.name+'-'+label));
    cursor += letter.strokes.reduce((sum,[frames]) => sum+frames,0);
  }
}
if (cursor !== totalFrames) throw new Error('Expected four seconds at 120 fps.');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Cairo Clothes">
  <style>@media(prefers-reduced-motion:reduce){.ink{mask:none}}</style>
  <defs>${parts.map(part=>part.defs).join('\n')}</defs>
  ${parts.map(part=>part.image).join('\n')}
</svg>\n`;
await writeFile(new URL('cairo-clothes-writing.svg',publicDir), svg);
const timingPng = await sharp(headerTiming, { raw: { width, height, channels: 3 } })
  .png({ compressionLevel: 9 }).toBuffer();
await writeFile(new URL('cairo-clothes-ink-timing-v1.png', publicDir), timingPng);

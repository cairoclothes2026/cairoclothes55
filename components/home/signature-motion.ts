// The same 1695 × 288 artwork is used for the still and the pen mask.
// Paths below are in the 912 × 158 wordmark region, excluding the emblem.
const inkX = 270;
const inkY = 65;
const strokes = [
  [[126,40],[106,29],[82,27],[53,37],[32,59],[24,89],[29,111],[48,127],[77,130],[99,120]],
  [[150,71],[171,65],[189,72],[186,102],[181,129]],
  [[183,95],[151,97],[138,109],[142,124],[160,127],[178,114]],
  [[226,63],[217,129]], [[229,35],[229,35.5]],
  [[261,63],[251,129]], [[258,99],[273,72],[290,63]],
  [[340,64],[323,68],[308,91],[307,111],[317,127],[339,128],[358,107],[362,87],[357,72],[340,64]],
  [[510,40],[493,29],[470,27],[440,37],[419,59],[411,89],[416,111],[435,127],[464,130],[487,120]],
  [[541,32],[528,130]],
  [[596,64],[579,68],[564,91],[563,111],[573,127],[595,128],[614,107],[618,87],[613,72],[596,64]],
  [[658,42],[648,115],[652,127],[667,128]], [[639,65],[673,65]],
  [[704,32],[691,130]], [[695,97],[707,75],[722,65],[739,68],[746,81],[740,130]],
  [[778,95],[826,95],[824,76],[811,65],[793,67],[777,83],[775,107],[781,122],[796,129],[819,123]],
  [[890,69],[870,64],[857,70],[855,85],[866,96],[883,103],[888,116],[880,128],[859,130],[847,124]],
];
const write = 7600;
const eraseStart = write + 1000;
const launch = eraseStart + 5650;
const contact = launch + 800;
const cycle = contact + 1200;
const cream = [255, 252, 242];
const orange = [235, 94, 40];
const heights = [300.7, 275.6, 297.9];
const hitX = 761 + 0.8 * 749.3;
const startX = inkX + 847;
const startY = inkY + 124;
const endX = inkX + 126;
const endY = inkY + 40;
const topRail = 8;
const bottomRail = 280;
// The contact point is on the front garment. Reflect at equal angles at
// each rail; impact with the rotating rack changes the return trajectory.
const hitY = 44.91;
const outSlope = (startY + hitY - 2 * topRail) / (hitX - startX);
const backSlope = (2 * bottomRail - hitY - endY) / (hitX - endX);

function clamp(n: number) {
  return Math.min(1, Math.max(0, n));
}

function blend(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function carousel(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], front: number, sinceHit: number) {
  const t = clamp(sinceHit / 900);
  const turn = t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
  const layers = heights.map((height, i) => {
    const angle = (front - i + turn) * 2 * Math.PI / 3;
    const depth = Math.cos(angle);
    const u = clamp((depth + 0.5) / 1.5);
    const scale = 0.62 + 0.38 * u;
    const nudge = i === front ? 6 * Math.sin(Math.PI * clamp(sinceHit / 280)) : 0;
    const x = 860 + 185 * Math.sin(angle) + nudge;
    const h = height * scale;
    const image = images[i];
    const w = h * image.naturalWidth / image.naturalHeight;
    return { image, x, bottom: 268 + 34 * u, w, h, depth, u, scale };
  }).sort((a, b) => a.depth - b.depth);

  ctx.clearRect(0, 0, 1170, 360);
  ctx.save();
  ctx.filter = 'blur(6px)';
  for (const { x, bottom, w, u, scale } of layers) {
    ctx.beginPath();
    ctx.ellipse(x, bottom + 14 * scale, w * 0.46, 8 + 5 * u, 0, 0, 2 * Math.PI);
    ctx.fillStyle = `rgba(37,36,34,${0.2 + 0.14 * u})`;
    ctx.fill();
  }
  for (const { image, x, bottom, w, h, u } of layers) {
    ctx.filter = u > 0.999 ? 'none' : `blur(${2.3 * (1 - u)}px)`;
    ctx.globalAlpha = 0.9 + 0.1 * u;
    ctx.drawImage(image, x - w / 2, bottom - h, w, h);
  }
  ctx.restore();
}

// Trace and erase through the original ink pixels so the finished letters match
// the still exactly. The slash cut-outs in both C's remain transparent.
const segments = strokes.flatMap((stroke, glyph) => stroke.slice(1).map(([x,y], i) => {
  const [fromX, fromY] = stroke[i];
  return { x, y, fromX, fromY, length: Math.max(18, Math.hypot(x - fromX, y - fromY)), glyph };
}));
const distance = segments.reduce((total, step) => total + step.length, 0);

function trace(mask: CanvasRenderingContext2D, source: HTMLImageElement, time: number) {
  const writing = time < write;
  let remaining = (writing ? time / write : (time - eraseStart) / (launch - eraseStart)) * distance;
  mask.clearRect(0, 0, 912, 158);
  mask.save();
  mask.lineCap = 'round';
  mask.lineJoin = 'round';
  let tipX = 0, tipY = 0, dot = false;
  for (const {x, y, fromX, fromY, length, glyph} of segments) {
    const t = clamp(remaining / length);
    tipX = blend(fromX, x, t);
    tipY = blend(fromY, y, t);
    dot = glyph === 4;
    mask.beginPath();
    mask.lineWidth = glyph === 0 || glyph === 8 ? 54 : dot ? 34 : 41;
    mask.moveTo(fromX, fromY);
    mask.lineTo(tipX, tipY);
    mask.stroke();
    remaining -= length;
    if (remaining <= 0) break;
  }
  // Cover serif tips as the last letter finishes.
  if (time >= launch - 16 || (writing && time >= write - 16)) mask.fillRect(0, 0, 912, 158);
  mask.globalCompositeOperation = writing ? 'source-in' : 'source-out';
  mask.drawImage(source, inkX, inkY, 912, 158, 0, 0, 912, 158);
  mask.restore();
  return { x: inkX + tipX, y: inkY + tipY, dot };
}

function drawBall(ctx: CanvasRenderingContext2D, time: number) {
  let x, y, diameter, orangeAmount;
  if (time < contact) {
    const t = (time - launch) / (contact - launch);
    x = blend(startX, hitX, t);
    y = topRail + Math.abs(startY - topRail - outSlope * (x - startX));
    diameter = 12;
    orangeAmount = 1;
  } else {
    const t = (time - contact) / (cycle - contact);
    x = blend(hitX, endX, t);
    y = bottomRail - Math.abs(bottomRail - hitY - backSlope * (hitX - x));
    diameter = blend(12, 22, t);
    orangeAmount = 1 - clamp((time - contact) / 150);
  }
  const color = cream.map((channel, i) => Math.round(blend(channel, orange[i], orangeAmount)));
  ctx.fillStyle = `rgb(${color.join(',')})`;
  ctx.beginPath();
  ctx.arc(x, y, diameter / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function createSignature(ctx: CanvasRenderingContext2D, [source, ...images]: HTMLImageElement[]) {
  const ink = document.createElement('canvas');
  ink.width = 912;
  ink.height = 158;
  const mask = ink.getContext('2d');
  const clothes = document.createElement('canvas');
  clothes.width = 1170;
  clothes.height = 360;
  const rack = clothes.getContext('2d');
  if (!mask || !rack) throw new Error('Canvas unavailable');
  let lastTurn = -1;
  let holding = false;
  return (elapsed: number) => {
    const time = elapsed % cycle;
    const front = Math.floor(elapsed / cycle) % 3;
    const sinceHit = time - contact;
    const turn = front + clamp(sinceHit / 900);
    const steady = time >= write && time < eraseStart;
    if (steady && holding && lastTurn === turn) return;
    holding = steady;
    if (lastTurn !== turn) {
      carousel(rack, images, front, sinceHit);
      lastTurn = turn;
    }

    ctx.clearRect(0, 0, 1695, 288);
    ctx.drawImage(source, 0, 0, 246, 288, 0, 0, 246, 288);
    ctx.drawImage(clothes, 761, 0, 936, 288);
    if (steady) {
      ctx.drawImage(source, inkX, inkY, 912, 158, inkX, inkY, 912, 158);
    } else if (time < launch) {
      const tip = trace(mask, source, time);
      ctx.drawImage(ink, inkX, inkY);
      ctx.fillStyle = tip.dot || time > eraseStart ? '#EB5E28' : '#FFFCF2';
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, time > eraseStart ? 6 : 11, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      drawBall(ctx, time);
    }
  };
}

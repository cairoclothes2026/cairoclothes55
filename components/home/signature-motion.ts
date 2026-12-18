import frames from './wordmark-frames.json';
import pen from './wordmark-pen.json';

// The original 480 × 161 ink tiles are placed without stretching the lettering.
const inkX = 42;
const inkY = 99;
const write = 7600;
const eraseStart = write + 1000;
const launch = eraseStart + 5650;
const contact = launch + 800;
const cycle = contact + 1200;
const midpoint = frames.length / 2;
const dark = [11, 61, 50];
const orange = [255, 107, 0];
// Size each cutout so the same point touches the outer shoulder or waistband.
const heights = [300.7, 275.6, 297.9];
const hitX = 749.3;
const startX = inkX + 407;
const startY = inkY + 126;
const endX = inkX + pen[0][0];
const endY = inkY + pen[0][1];
const topRail = 8;
const bottomRail = 345;
// Unfold both reflections into one straight line. Each segment has the same slope magnitude.
const slope = (startY - endY + 2 * (bottomRail - topRail)) / (2 * hitX - startX - endX);
const hitY = 2 * topRail - startY + slope * (hitX - startX);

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
    ctx.fillStyle = `rgba(11,61,50,${0.2 + 0.14 * u})`;
    ctx.fill();
  }
  for (const { image, x, bottom, w, h, u } of layers) {
    ctx.filter = u > 0.999 ? 'none' : `blur(${2.3 * (1 - u)}px)`;
    ctx.globalAlpha = 0.9 + 0.1 * u;
    ctx.drawImage(image, x - w / 2, bottom - h, w, h);
  }
  ctx.restore();
}

function drawPen(ctx: CanvasRenderingContext2D, time: number) {
  if (time >= write + 250 && time < launch) return;
  let x, y, diameter, orangeAmount;
  if (time < launch) {
    const sample = clamp(time / write) * (pen.length - 1);
    const a = pen[Math.floor(sample)];
    const b = pen[Math.ceil(sample)];
    const fraction = sample % 1;
    x = inkX + blend(a[0], b[0], fraction);
    y = inkY + blend(a[1], b[1], fraction);
    diameter = blend(a[2], b[2], fraction);
    orangeAmount = clamp((time - write * 1498 / midpoint) / 120);
    ctx.globalAlpha = clamp(1 - (time - write) / 250);
  } else {
    if (time < contact) {
      const t = (time - launch) / (contact - launch);
      x = blend(startX, hitX, t);
      y = topRail + Math.abs(startY - topRail - slope * (x - startX));
      diameter = 12;
      orangeAmount = 1;
    } else {
      const t = (time - contact) / (cycle - contact);
      x = blend(hitX, endX, t);
      y = bottomRail - Math.abs(bottomRail - hitY - slope * (hitX - x));
      diameter = blend(12, 38, t);
      orangeAmount = 1 - clamp((time - contact) / 150);
    }
  }
  const color = dark.map((channel, i) => Math.round(blend(channel, orange[i], orangeAmount)));
  ctx.fillStyle = `rgb(${color.join(',')})`;
  ctx.beginPath();
  ctx.arc(x, y, diameter / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

// Recolour the two inks once per decoded sheet. Preserve the original stroke
// alpha and leave the garment cutouts on their own, unmodified layer.
const inkSheets = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function tintedSheet(source: HTMLImageElement) {
  const cached = inkSheets.get(source);
  if (cached) return cached;
  const sheet = document.createElement('canvas');
  sheet.width = source.naturalWidth;
  sheet.height = source.naturalHeight;
  const brush = sheet.getContext('2d');
  if (!brush) throw new Error('Canvas unavailable');
  brush.drawImage(source, 0, 0);
  const pixels = brush.getImageData(0, 0, sheet.width, sheet.height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    // The warm ink has a strong red component. Neutral strokes do not.
    const ink = data[i] - data[i + 1] > 60 ? orange : dark;
    data[i] = ink[0];
    data[i + 1] = ink[1];
    data[i + 2] = ink[2];
  }
  brush.putImageData(pixels, 0, 0);
  inkSheets.set(source, sheet);
  return sheet;
}

export function createSignature(ctx: CanvasRenderingContext2D, [source, ...images]: HTMLImageElement[]) {
  const atlas = tintedSheet(source);
  const ink = document.createElement('canvas');
  ink.width = 480;
  ink.height = 161;
  const tiles = ink.getContext('2d');
  const clothes = document.createElement('canvas');
  clothes.width = 1170;
  clothes.height = 360;
  const rack = clothes.getContext('2d');
  if (!tiles || !rack) throw new Error('Canvas unavailable');
  let lastTile = -1;
  let lastTurn = -1;

  return (elapsed: number) => {
    const time = elapsed % cycle;
    const front = Math.floor(elapsed / cycle) % 3;
    const sinceHit = time - contact;
    // Reuse the stationary garments instead of applying blur on every ink frame.
    const turn = front + clamp(sinceHit / 900);
    if (lastTurn !== turn) {
      carousel(rack, images, front, sinceHit);
      lastTurn = turn;
    }
    let fraction = 0;
    if (time < launch) {
      const sample = time < eraseStart
        ? Math.min(midpoint - 1, time / write * midpoint)
        : midpoint + (time - eraseStart) / (launch - eraseStart) * midpoint;
      const frame = Math.floor(sample);
      fraction = sample - frame;
      if (frame === lastTile && time >= write + 270 && time < eraseStart) return;
      if (frame < lastTile) {
        tiles.clearRect(0, 0, ink.width, ink.height);
        lastTile = -1;
      }
      while (lastTile < frame) {
        const tile = frames[++lastTile];
        if (!tile) continue;
        const [sx, sy, x, y, width, height] = tile;
        tiles.clearRect(x, y, width, height);
        tiles.drawImage(atlas, sx, sy, width, height, x, y, width, height);
      }
    }
    ctx.clearRect(0, 0, 1170, 360);
    ctx.drawImage(clothes, 0, 0);
    if (time < launch) {
      ctx.drawImage(ink, inkX, inkY);
      // Blend only the changing patch at the screen's actual refresh time.
      const next = frames[lastTile + 1];
      if (fraction && next) {
        const [sx, sy, x, y, w, h] = next;
        ctx.save();
        ctx.clearRect(inkX + x, inkY + y, w, h);
        ctx.globalAlpha = 1 - fraction;
        ctx.drawImage(ink, x, y, w, h, inkX + x, inkY + y, w, h);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fraction;
        ctx.drawImage(atlas, sx, sy, w, h, inkX + x, inkY + y, w, h);
        ctx.restore();
      }
    }
    drawPen(ctx, time);
  };
}

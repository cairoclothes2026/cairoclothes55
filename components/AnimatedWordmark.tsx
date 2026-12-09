'use client';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const width = 768;
const height = 258;
const frameCount = 480;
const ticksPerFrame = 64;
const durationMs = 4000;
const posterUrl = '/cairo-clothes-wordmark.webp';

async function readPixels(image: HTMLImageElement) {
  await image.decode();
  if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('Wordmark dimensions differ');
  const buffer = document.createElement('canvas');
  buffer.width = width;
  buffer.height = height;
  const context = buffer.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas unavailable');
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, width, height).data;
}

async function loadInk(poster: HTMLImageElement) {
  const timingImage = new window.Image();
  timingImage.src = '/cairo-clothes-ink-timing-v1.png';
  const [art, timing] = await Promise.all([readPixels(poster), readPixels(timingImage)]);
  const buckets: number[][] = Array.from({ length: frameCount + 1 }, () => []);
  let longestFade = 0;
  for (let i = 0; i < art.length; i += 4) {
    if (!art[i + 3]) continue;
    const start = timing[i] * 256 + timing[i + 1];
    const fade = timing[i + 2];
    if (!fade || start >= frameCount * ticksPerFrame) throw new Error('Invalid wordmark timing');
    buckets[Math.floor(start / ticksPerFrame)].push(i);
    longestFade = Math.max(longestFade, fade);
  }
  return { art, timing, buckets, overlap: Math.ceil(longestFade / ticksPerFrame) };
}

let cachedInk: ReturnType<typeof loadInk> | undefined;
function getInk(poster: HTMLImageElement) {
  cachedInk ??= loadInk(poster).catch(error => {
    cachedInk = undefined;
    throw error;
  });
  return cachedInk;
}

function makePainter(context: CanvasRenderingContext2D, ink: Awaited<ReturnType<typeof loadInk>>) {
  const pixels = context.createImageData(width, height);
  pixels.data.set(ink.art);
  for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = 0;
  context.clearRect(0, 0, width, height);
  let previous = 0;
  return (frame: number) => {
    // Revisit just the moving tip and any frames missed on a slow display.
    const first = Math.max(0, Math.floor(previous) - ink.overlap);
    let left = width, top = height, right = -1, bottom = -1;
    for (let f = first; f <= Math.floor(frame); f++) {
      for (const i of ink.buckets[f]) {
        const age = frame * ticksPerFrame - (ink.timing[i] * 256 + ink.timing[i + 1]);
        const opacity = Math.min(1, Math.max(0, age / ink.timing[i + 2]));
        const alpha = Math.round(ink.art[i + 3] * opacity);
        if (pixels.data[i + 3] === alpha) continue;
        pixels.data[i + 3] = alpha;
        const p = i / 4, x = p % width, y = Math.floor(p / width);
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    if (right >= left) context.putImageData(pixels, 0, 0, left, top, right - left + 1, bottom - top + 1);
    previous = frame;
  };
}

export function AnimatedWordmark() {
  const playerRef = useRef<HTMLSpanElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const player = playerRef.current, poster = posterRef.current, canvas = canvasRef.current;
    if (!player || !poster || !canvas) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false, started = false, generation = 0, raf = 0;

    const reset = () => {
      generation++;
      cancelAnimationFrame(raf);
      started = false;
      player.dataset.playback = preference.matches ? 'still' : 'pending';
    };

    const start = async () => {
      if (started || !visible || document.hidden || preference.matches) return;
      started = true;
      const token = generation;
      try {
        const ink = await getInk(poster);
        if (generation !== token) return;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        const paint = makePainter(context, ink);
        let origin: number | undefined;
        const tick = (now: number) => {
          if (generation !== token) return;
          if (origin === undefined) {
            origin = now;
            player.dataset.playback = 'playing';
          }
          const frame = Math.min(frameCount, (now - origin) * frameCount / durationMs);
          paint(frame);
          if (frame < frameCount) raf = requestAnimationFrame(tick);
          else player.dataset.playback = 'still';
        };
        raf = requestAnimationFrame(tick);
      } catch {
        if (generation === token) player.dataset.playback = 'still';
      }
    };

    const visibility = () => {
      if (document.hidden) reset();
      else void start();
    };
    const restart = () => { reset(); void start(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) restart(); };
    if (!('IntersectionObserver' in window)) {
      player.dataset.playback = 'still';
      return;
    }
    reset();
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0;
      if (visible) void start();
      else if (player.dataset.playback !== 'still') reset();
    });
    observer.observe(player);
    preference.addEventListener('change', restart);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pageshow', restored);
    return () => {
      generation++;
      cancelAnimationFrame(raf);
      observer.disconnect();
      preference.removeEventListener('change', restart);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pageshow', restored);
    };
  }, [pathname]);

  return (
    <span className="wordmark-player" ref={playerRef} data-playback="pending" aria-hidden="true">
      <Image ref={posterRef} className="brand-signature-image" src={posterUrl} alt="" width={width} height={height} loading="eager" unoptimized />
      <canvas ref={canvasRef} width={width} height={height} />
    </span>
  );
}

'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import frames from './home/wordmark-frames.json';

const FRAME_MS = 12_000 / frames.length;
let atlasRequest: Promise<HTMLImageElement> | undefined;

function loadAtlas() {
  if (!atlasRequest) {
    const image = new window.Image();
    image.src = '/cairo-connected-strokes-360.webp';
    atlasRequest = image.decode().then(() => image).catch(error => {
      atlasRequest = undefined;
      throw error;
    });
  }
  return atlasRequest;
}

export function AnimatedWordmark() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const player = canvas?.parentElement;
    if (!canvas || !player) return;
    const context = canvas.getContext('2d');
    if (!context || !window.IntersectionObserver) {
      player.dataset.motion = 'still';
      return;
    }

    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let atlas: HTMLImageElement | undefined;
    let requested = false;
    let disposed = false;
    let visible = false;
    let pending: number | undefined;
    let startedAt: number | undefined;
    let lastFrame = -1;

    function paint(now: number) {
      pending = undefined;
      if (!atlas || !canvas || !player || !context) return;
      startedAt ??= now;
      const frame = Math.floor((now - startedAt) / FRAME_MS);
      if (frame !== lastFrame) {
        const phase = frame % frames.length;
        let next = (lastFrame % frames.length) + 1;
        if (Math.floor(frame / frames.length) !== Math.floor(lastFrame / frames.length)) {
          context.clearRect(0, 0, canvas.width, canvas.height);
          next = 0;
        }
        // Tiles replace changed pixels, including transparent ink erased in this frame.
        for (; next <= phase; next++) {
          const tile = frames[next];
          if (!tile) continue;
          context.clearRect(tile[2], tile[3], tile[4], tile[5]);
          context.drawImage(atlas, tile[0], tile[1], tile[4], tile[5], tile[2], tile[3], tile[4], tile[5]);
        }
        if (lastFrame < 0) player.dataset.motion = 'playing';
        lastFrame = frame;
      }
      pending = window.requestAnimationFrame(paint);
    }

    function syncPlayback() {
      if (disposed || !player) return;
      if (!visible || document.hidden || !motion.matches) {
        if (pending !== undefined) window.cancelAnimationFrame(pending);
        pending = undefined;
        if (!motion.matches) {
          player.dataset.motion = 'still';
          startedAt = undefined;
          lastFrame = -1;
        }
        return;
      }
      if (atlas) {
        if (pending === undefined) pending = window.requestAnimationFrame(paint);
      } else if (!requested) {
        requested = true;
        loadAtlas().then(image => {
          atlas = image;
          syncPlayback();
        }).catch(() => {
          if (!disposed) player.dataset.motion = 'still';
        });
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    });
    observer.observe(player);
    motion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      disposed = true;
      if (pending !== undefined) window.cancelAnimationFrame(pending);
      observer.disconnect();
      motion.removeEventListener('change', syncPlayback);
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, []);

  return (
    <span className="wordmark-player">
      <Image className="brand-signature-image" src="/cairo-connected-still.webp" alt="" width={768} height={258} loading="eager" unoptimized />
      <canvas ref={canvasRef} width={480} height={161} aria-hidden="true" />
    </span>
  );
}

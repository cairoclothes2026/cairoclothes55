'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { createSignature } from './home/signature-motion';

let artwork: Promise<HTMLImageElement[]> | undefined;

function loadArtwork() {
  if (!artwork) {
    const names = ['cairo-connected-strokes-clean', 'sage-tee-3d', 'taupe-shorts-3d', 'ivory-sweatshirt-3d'];
    artwork = Promise.all(names.map(async name => {
      const image = new window.Image();
      image.src = `/${name}.webp`;
      await image.decode();
      return image;
    })).catch(error => {
      artwork = undefined;
      throw error;
    });
  }
  return artwork;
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
    let render: ReturnType<typeof createSignature> | undefined;
    let requested = false;
    let disposed = false;
    let visible = false;
    let pending: number | undefined;
    let startedAt: number | undefined;

    function paint(now: number) {
      pending = undefined;
      if (!render || !player) return;
      const first = startedAt === undefined;
      startedAt ??= now;
      render(now - startedAt);
      if (first) player.dataset.motion = 'playing';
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
        }
        return;
      }
      if (render) {
        if (pending === undefined) pending = window.requestAnimationFrame(paint);
      } else if (!requested) {
        requested = true;
        loadArtwork().then(images => {
          if (disposed || !context) return;
          render = createSignature(context, images);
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
      <Image className="brand-signature-image" src="/cairo-signature-sage-3d.webp" alt="" width={1170} height={360} loading="eager" unoptimized />
      <canvas ref={canvasRef} width={1170} height={360} aria-hidden="true" />
    </span>
  );
}

'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

export function AnimatedWordmark() {
  const ref = useRef<HTMLVideoElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    function sync() {
      if (!video) return;
      video.hidden = true;
      video.pause();
      if (preference.matches || !video.getClientRects().length && !video.parentElement?.getClientRects().length) return;
      video.src = '/cairo-connected.mp4';
      video.play().catch(() => {});
    }
    sync();
    preference.addEventListener('change', sync);
    return () => { preference.removeEventListener('change', sync); video.pause(); };
  }, [pathname]);
  return (
    <span className="wordmark-player" aria-hidden="true">
      <Image className="brand-signature-image" src="/cairo-clothes-wordmark.webp" alt="" width={768} height={258} loading="eager" unoptimized />
      <video ref={ref} muted playsInline hidden onPlaying={e => { e.currentTarget.hidden = false; }} onEnded={e => { e.currentTarget.hidden = true; }} />
    </span>
  );
}
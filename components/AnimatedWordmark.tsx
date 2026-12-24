'use client';

import Image from 'next/image';

// Keep the existing client export for streamed pages. The field behind this
// single, stationary mark is animated by the header stylesheet.
export function AnimatedWordmark() {
  return (
    <Image className="cc-header-ink" src="/cairo-signature-cream.webp" alt="" width={1695} height={288} loading="eager" unoptimized />
  );
}

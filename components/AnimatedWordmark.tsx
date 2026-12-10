import Image from 'next/image';

export function AnimatedWordmark() {
  return (
    <picture className="wordmark-player">
      <source media="(prefers-reduced-motion: no-preference)" srcSet="/cairo-connected-write-erase.png?v=30fps" />
      <Image className="brand-signature-image" src="/cairo-connected-still.webp" alt="" width={768} height={258} loading="eager" unoptimized />
    </picture>
  );
}

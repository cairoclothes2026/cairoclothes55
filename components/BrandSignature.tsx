import Image from 'next/image';
import { AnimatedWordmark } from './AnimatedWordmark';

export function BrandSignature({ caption, animate = true }: { caption: string; animate?: boolean }) {
  return (
    <span className="brand-signature" dir="ltr">
      <span className="brand-signature-art">
        {animate ? <AnimatedWordmark /> : (
          <Image className="brand-signature-image" src="/cairo-clothes-wordmark.webp" alt="" width={768} height={258} unoptimized />
        )}
      </span>
      <small className="brand-signature-caption" dir="auto">{caption}</small>
    </span>
  );
}

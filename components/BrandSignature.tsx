import Image from 'next/image';

export function BrandSignature({ caption, animate = true }: { caption: string; animate?: boolean }) {
  return (
    <span className="brand-signature" dir="ltr">
      <picture className="brand-signature-art">
        {animate && <source media="(prefers-reduced-motion: no-preference)" srcSet="/cairo-clothes-writing.svg?v=2" />}
        <Image
          className="brand-signature-image"
          src="/cairo-clothes-wordmark.webp"
          alt=""
          width={768}
          height={258}
          unoptimized
        />
      </picture>
      <small className="brand-signature-caption" dir="auto">{caption}</small>
    </span>
  );
}

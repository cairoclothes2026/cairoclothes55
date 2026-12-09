import Image from 'next/image';

export function BrandSignature({ caption, animate = true }: { caption: string; animate?: boolean }) {
  return (
    <span className="brand-signature">
      <picture className="brand-signature-art">
        {animate && <source media="(prefers-reduced-motion: no-preference)" srcSet="/cairo-clothes-writing.svg" />}
        <Image
          className="brand-signature-image"
          src="/cairo-clothes-wordmark.webp"
          alt=""
          width={768}
          height={258}
          unoptimized
        />
      </picture>
      <small className="brand-signature-caption">{caption}</small>
    </span>
  );
}

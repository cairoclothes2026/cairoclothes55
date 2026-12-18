import Image from 'next/image';
import { AnimatedWordmark } from './AnimatedWordmark';

export function BrandSignature({ caption, animate = true }: { caption: string; animate?: boolean }) {
  return (
    <span className="brand-signature" dir="ltr">
      <span className="brand-signature-art">
        {animate ? <AnimatedWordmark /> : (
          <Image className="brand-signature-image" src="/cairo-footer.webp" alt="" width={768} height={258} unoptimized />
        )}
      </span>
      {caption && <small className="brand-signature-caption" dir="auto">{caption}</small>}
    </span>
  );
}

// Map the two inks of the original transparent wordmarks into the site palette.
export function SignatureInks() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
      <defs>
        <filter id="cc-dark-ink" colorInterpolationFilters="sRGB">
          <feColorMatrix values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 1 0" />
          <feComponentTransfer>
            <feFuncR type="discrete" tableValues="0.145098 0.921569" />
            <feFuncG type="discrete" tableValues="0.141176 0.368627" />
            <feFuncB type="discrete" tableValues="0.133333 0.156863" />
          </feComponentTransfer>
        </filter>
        <filter id="cc-light-ink" colorInterpolationFilters="sRGB">
          <feColorMatrix values="0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 1 0" />
          <feComponentTransfer>
            <feFuncR type="discrete" tableValues="0.921569 1" />
            <feFuncG type="discrete" tableValues="0.368627 0.988235" />
            <feFuncB type="discrete" tableValues="0.156863 0.94902" />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}

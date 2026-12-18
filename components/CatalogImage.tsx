'use client';

import Image from 'next/image';
import { useState } from 'react';
import { catalogImageUrl, IMAGE_FALLBACK } from '@/lib/catalog-image-url';

type CatalogImageProps = {
  image: string | null | undefined;
  width: number;
  height?: number;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  priority?: boolean;
  sizes?: string;
};

export function CatalogImage({
  image,
  width,
  height,
  alt,
  className,
  loading = 'lazy',
  priority = false,
  sizes = '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw',
}: CatalogImageProps) {
  const requested = catalogImageUrl(image, width);
  const [failedSource, setFailedSource] = useState<string>();
  const source = requested === failedSource ? IMAGE_FALLBACK : requested;
  const responsive = source.startsWith('https://images.unsplash.com/');

  return (
    <Image
      src={source}
      alt={alt}
      width={width}
      height={height ?? Math.round(width * 0.75)}
      className={className}
      style={{ backgroundColor: 'var(--cream, #F7F3E6)' }}
      loading={priority ? 'eager' : loading}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      sizes={responsive ? sizes : undefined}
      unoptimized={!responsive}
      onError={source === IMAGE_FALLBACK ? undefined : () => setFailedSource(requested)}
    />
  );
}

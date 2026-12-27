'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { catalogImageUrl, IMAGE_FALLBACK } from '@/lib/catalog-image-url';
import { productImagePath } from '@/lib/product-image-path';

type CatalogImageProps = {
  productId?: string;
  image: string | null | undefined;
  width: number;
  height?: number;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  priority?: boolean;
  nearViewport?: boolean;
  sizes?: string;
};

export function CatalogImage({
  productId,
  image,
  width,
  height,
  alt,
  className,
  loading = 'lazy',
  priority = false,
  nearViewport = false,
  sizes = '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw',
}: CatalogImageProps) {
  const original = catalogImageUrl(image, width);
  // Publish an indexable photo on detail pages without routing entire grids through the Worker.
  const published = productId && productImagePath(productId, original);
  const [failedSource, setFailedSource] = useState<string>();
  // A failed publication check must not trigger an unchecked Storage request.
  const candidate = published || original;
  const source = failedSource === candidate ? IMAGE_FALLBACK : candidate;
  const responsive = source.startsWith('https://images.unsplash.com/');

  // Native lazy loading can start many rows in advance. Each grid request
  // revalidates publication, so keep off-screen rows outside that window.
  const frame = useRef<HTMLImageElement>(null);
  const [seen, setSeen] = useState(false);
  const defer = nearViewport && !priority && loading === 'lazy' && source.startsWith('/images/cc-grid-') && !seen;
  useEffect(() => {
    if (!defer || !frame.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      const timer = setTimeout(() => setSeen(true), 0);
      return () => clearTimeout(timer);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setSeen(true);
      }
    }, { rootMargin: '360px 0px' });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [defer]);
  const picture = (
    <Image
      src={source}
      alt={alt}
      width={width}
      height={height ?? Math.round(width * 0.75)}
      className={className}
      style={{ backgroundColor: 'var(--cream, #ECE8DF)' }}
      loading={priority ? 'eager' : loading}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      sizes={responsive ? sizes : undefined}
      unoptimized={!responsive}
      onError={source === IMAGE_FALLBACK ? undefined : () => setFailedSource(source)}
    />
  );
  if (!defer) return picture;
  return <>
    <Image ref={frame} src={IMAGE_FALLBACK} width={width} height={height ?? Math.round(width * 0.75)}
      className={className} alt={alt} data-cc-waiting="" unoptimized />
    <noscript>{picture}</noscript>
  </>;
}

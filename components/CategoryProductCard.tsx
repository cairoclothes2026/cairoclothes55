import { ProductLink } from './ProductLink';
import { WhatsAppLink } from './WhatsAppLink';
import { CatalogImage } from '@/components/CatalogImage';
import type { Area, Locale, Product, Store } from '@/lib/catalog';
import { formatNumber, salePrice } from '@/lib/number-format';

type Props = {
  product: Product;
  position: number;
  locale: Locale;
  stores: Store[];
  areas: Area[];
};

export function CategoryProductCard({ product, position, locale, stores, areas }: Props) {
  const ar = locale === 'ar';
  const store = stores.find((item) => item.id === product.storeId);
  const area = areas.find((item) => item.id === store?.areaId);
  const discount = product.discountPercent ?? 0;
  const price = discount > 0
    ? salePrice(product.price, discount)
    : product.price;
  const currency = ar ? 'ج.م' : 'EGP';

  return (
    <article className="cc-product-card">
      <ProductLink className="cc-category-product-link" href={'/' + locale + '/products/' + product.id}>
        <div className="cc-category-card-media">
          <CatalogImage
            image={product.image}
            priority={position === 0}
            nearViewport={position >= 6}
            width={600}
            height={750}
            alt={ar ? product.ar : product.en}
            sizes="(max-width: 600px) 33vw, (max-width: 680px) 50vw, (max-width: 1000px) 33vw, 25vw"
          />
          {discount > 0 && (
            <span className="cc-category-discount" data-high-discount={discount > 30 || undefined}>
              {ar ? 'خصم ' + formatNumber(discount, locale) + '٪' : formatNumber(discount, locale) + '% OFF'}
            </span>
          )}
        </div>
        <div className="cc-category-card-body">
          <h2><bdi>{ar ? product.ar : product.en}</bdi></h2>
          {!product.available && <small>{ar ? 'غير متاح حاليًا' : 'Currently unavailable'}</small>}
          <p className="cc-category-product-price">
            {discount > 0 && (
              <del><bdi dir="ltr">{formatNumber(product.price, locale)} {currency}</bdi></del>
            )}
            <strong><bdi dir="ltr">{formatNumber(price, locale)} {currency}</bdi></strong>
          </p>
        </div>
      </ProductLink>
      {store && (
        <a className="cc-category-store-link" href={'/' + locale + '/stores/' + store.slug}>
          <span>{ar ? store.ar : store.en}</span>
          {area && <small>{ar ? area.ar : area.en}</small>}
        </a>
      )}
      <WhatsAppLink number={store?.whatsapp} phone={store?.phone} product={product} locale={locale} compact />
    </article>
  );
}

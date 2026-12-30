import type { Locale, Product } from './catalog';
import { attributeLabels, options, type AttributeKey } from './garment-attributes';

type Garment = Pick<Product, 'piece_type' | 'colors' | 'pattern' | 'fabric'>;

// The card's fallback swatch and search guesses from the name are not product facts.
export function productFacts(product: Garment, locale: Locale) {
  function label(key: AttributeKey, raw?: string) {
    const value = raw?.trim();
    if (!value || value === 'Other' || !Object.hasOwn(options[key], value)) return;
    return locale === 'ar' ? options[key][value] : value;
  }

  const garment = label('piece_type', product.piece_type);
  const colors = [...new Set(product.colors?.map(value => label('color', value)).filter(value => value !== undefined))];
  const pattern = label('pattern', product.pattern);
  const material = label('fabric', product.fabric);
  return {
    summary: [garment, colors.join(locale === 'ar' ? '، ' : ', '), pattern, material].filter(Boolean).join(' · '),
    schema: {
      color: colors.length ? colors : undefined,
      pattern,
      material,
      additionalProperty: garment ? {
        '@type': 'PropertyValue', name: attributeLabels.piece_type[locale], value: garment,
      } : undefined,
    },
  };
}

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(id, context, next) {
    return next(id === './number-format' ? './number-format.ts' : id, context);
  },
});
const { clothingCategory, inStoreOffer, listingDescription, storeIdentity } = await import('../lib/structured-catalog.ts');
hooks.deregister();

const store = { ar: 'المحل', en: 'Shop', addressAr: 'شارع النيل', addressEn: 'Nile St.' };
const area = { ar: 'الجيزة', en: 'Giza' };
const storeUrl = 'https://example.org/ar/stores/shop';
const productUrl = 'https://example.org/ar/products/shirt';
const seller = storeIdentity(store, area, 'ar', storeUrl);

test('use the official clothing code and describe only attributes provided by the store', () => {
  assert.equal(clothingCategory['@type'], 'CategoryCode');
  assert.equal(clothingCategory.codeValue, '1604');
  assert.equal(clothingCategory.inCodeSet, 'https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt');
  const item = { ar: 'قميص', en: 'Shirt', sizes: ['M', 'L'], descriptionEn: ' Linen shirt ' };
  assert.equal(listingDescription(item, store, 'en'), 'Linen shirt');
  assert.equal(listingDescription(item, store, 'ar'), 'قميص لدى المحل. المقاسات التي ذكرها المحل هي M، L.');
  assert.equal(listingDescription({ ...item, sizes: [] }, store, 'ar'), 'قميص لدى المحل');
});

test('store identity links the actual street and district without guessing a governorate', () => {
  assert.equal(seller['@type'], 'ClothingStore');
  assert.equal(seller['@id'], storeUrl + '#store');
  assert.equal(seller.name, store.ar);
  assert.deepEqual(seller.address, {
    '@type': 'PostalAddress', streetAddress: store.addressAr, addressLocality: area.ar, addressCountry: 'EG',
  });
  const fallback = storeIdentity({ ...store, addressEn: '' }, undefined, 'en', storeUrl);
  assert.equal(fallback.address.streetAddress, store.addressAr);
  assert.equal(fallback.address.addressLocality, undefined);
});

test('discounted offers expose the rounded sale price and distinct crossed-out original amount', () => {
  const offer = inStoreOffer({ price: 199.99, discountPercent: 35, available: true }, productUrl, seller, 'ar');
  assert.equal(offer.price, 129.99);
  assert.equal(offer.priceCurrency, 'EGP');
  assert.equal(offer.priceType, undefined);
  assert.deepEqual(offer.priceSpecification, {
    '@type': 'UnitPriceSpecification', priceType: 'https://schema.org/StrikethroughPrice', price: 199.99, priceCurrency: 'EGP',
  });
  assert.equal(offer.seller, seller);
  assert.equal(offer.availability, 'https://schema.org/InStoreOnly');
});

test('unavailable products do not promise shipping or invent discounts', () => {
  const offer = inStoreOffer({ price: 150, available: false }, productUrl, seller, 'en');
  assert.equal(offer.price, 150);
  assert.equal(offer.availability, 'https://schema.org/OutOfStock');
  assert.doesNotMatch(JSON.stringify(offer), /priceSpecification|shippingDetails|hasMerchantReturnPolicy|aggregateRating|review/);
});

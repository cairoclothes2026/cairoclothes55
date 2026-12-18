import assert from 'node:assert/strict';
import test from 'node:test';
import { storeContactAction, whatsappNumber } from '../lib/whatsapp.ts';

const piece = {
  id: 'd4935738-cc48-42ef-a03e-6add15f0be34',
  ar: 'قميص قطني M & L',
  en: 'Shirt #3 & Jeans + 5%',
};

for (const locale of ['ar', 'en']) {
  test(`contacting a store about a product includes its public ${locale} page and name`, () => {
    const link = storeContactAction('٠١٠ ٠٠٠٠ ٠٠٠٠', undefined, locale, piece);
    assert.equal(link.kind, 'whatsapp');
    const draft = new URL(link.href);
    assert.equal(draft.origin, 'https://wa.me');
    assert.equal(draft.pathname, '/201000000000');
    assert.deepEqual([...draft.searchParams.keys()], ['text']);
    const message = draft.searchParams.get('text');
    assert.ok(message.includes(piece[locale]));
    assert.ok(message.endsWith('\nhttps://cairoclothes.com/' + locale + '/products/' + piece.id));
    assert.equal(draft.hash, '');
  });
}

test('store-wide messages do not include a product or a draft', () => {
  assert.equal(storeContactAction('00201000000000', undefined, 'ar').href, 'https://wa.me/201000000000');
  assert.equal(whatsappNumber('۰۱۰۰۰۰۰۰۰۰۰'), '201000000000');
});

test('missing or invalid messaging details offer a validated call or no action', () => {
  assert.deepEqual(storeContactAction(undefined, '02 1234 5678', 'ar'), { kind: 'phone', href: 'tel:+20212345678' });
  assert.equal(storeContactAction(undefined, undefined, 'en'), null);
  assert.equal(storeContactAction('not a phone', 'not a phone', 'ar'), null);
});

test('only a product identifier can be shared as a public path', () => {
  const draft = storeContactAction('01000000000', undefined, 'en', { ...piece, id: '../invalid?preview=true' });
  assert.equal(draft.href, 'https://wa.me/201000000000');
});

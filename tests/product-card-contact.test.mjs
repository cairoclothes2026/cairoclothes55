import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('public/cc-interface-17.css');

test('both layouts request the updated product contact styles', () => {
  for (const layout of ['(default)', '[locale]']) {
    assert.match(read('app/' + layout + '/layout.tsx'), /<StorefrontStyles \/>/);
    assert.match(read('components/StorefrontStyles.tsx'), /\/cc-interface-17\.css\?v=6/);
  }
});

test('available space in a product row goes above the contact and comparison actions', () => {
  const contact = css.match(/\.cc-card \.cc-contact-row\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(contact, /display:\s*flex/);
  assert.match(contact, /flex-flow:\s*column nowrap/);
  assert.match(contact, /margin-top:\s*auto/);
  assert.match(css, /\.cc-card \.cc-card-actions\s*\{[^}]*margin-top:\s*0/);
});

test('lingering touch hover restores the dark WhatsApp button without overriding keyboard focus', () => {
  const release = css.match(/\.cc-contact-row \.cc-whatsapp:hover:not\(:active,:focus-visible\)[^{]*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(release, /--cc-interactive-ink:\s*var\(--paper\)/);
  assert.match(release, /--cc-interactive-surface:\s*var\(--green\)/);
});

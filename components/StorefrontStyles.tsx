'use client';

import { preinit } from 'react-dom';

// The Worker also serves these versioned sheets to cached documents. Register
// them in cascade order during SSR, before hydration or language navigation.
export function StorefrontStyles() {
  for (const href of ['/cc-header-17.css?v=2.1', '/cc-interface-17.css?v=6.1', '/cc-strip-17.css?v=4']) {
    preinit(href, { as: 'style', precedence: 'storefront' });
  }
  return null;
}

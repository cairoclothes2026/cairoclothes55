import type { CatalogData } from './catalog';
import { gridCatalog } from '../ops/silk-19/grid-catalog.js';

declare const __CC_GRID__: boolean;

// Keep Next-only development on the original storage URLs. Structured data
// and subsequent catalog reads must never receive the image proxy paths.
export function initialGrid<T extends CatalogData | null>(catalog: T): T {
  return typeof __CC_GRID__ !== 'undefined' && __CC_GRID__ ? gridCatalog(catalog) : catalog;
}

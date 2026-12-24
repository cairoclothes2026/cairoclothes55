import type { Product, Store } from './catalog';

type Stock = { count: number; image?: string };
export type DirectoryCategory = 'all' | Product['category'];

// Only counts and one cover per store/category cross the server boundary.
// The caller supplies the same public, non-demo inventory as the directory.
export function directoryInventory(products: readonly Product[]) {
  const groups = {
    men: new Map<string, Stock>(),
    women: new Map<string, Stock>(),
    kids: new Map<string, Stock>(),
  };
  for (const { category, storeId, image } of products) {
    const group = groups[category];
    const stock = group.get(storeId);
    if (stock) {
      stock.count++;
      if (!stock.image && image) stock.image = image;
    } else {
      group.set(storeId, { count: 1, image: image || undefined });
    }
  }
  return {
    men: Object.fromEntries(groups.men),
    women: Object.fromEntries(groups.women),
    kids: Object.fromEntries(groups.kids),
  };
}

export function directoryResults(stores: Store[], category: DirectoryCategory, inventory: ReturnType<typeof directoryInventory>) {
  if (category === 'all') return stores;
  const group = inventory[category];
  return stores.flatMap((store) => {
    const stock = Object.hasOwn(group, store.id) ? group[store.id] : undefined;
    return stock ? [{ ...store, products: stock.count, image: stock.image || '/images/store-placeholder.svg' }] : [];
  });
}

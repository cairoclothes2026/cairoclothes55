// Prices are integer piastres, discounts are basis points. Step the amount
// customers pay, keeping the existing discount and the ten-pound sale rule.
export function priceStep(base: number, percent: number, direction: -1 | 1) {
  const keep = 10000 - Math.round(percent * 100);
  if (!Number.isFinite(base) || base < 0 || !Number.isFinite(keep) || keep <= 0 || keep > 10000) return null;
  const sale = Math.round(Math.round(base * 100) * keep / 10000);
  const next = sale + direction * 1000;
  if (next < 0 || next % 1000) return null;
  const cents = Math.round(next * 10000 / keep);
  if (cents > 1000000000 || Math.round(cents * keep / 10000) !== next) return null;
  return { sale: sale / 100, next: next / 100, base: cents / 100 };
}

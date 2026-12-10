import type { CartItem, Product } from '../types';

export const isEventProduct = (product: Product) => Boolean(product.partyOrderConfig?.enabled);
export const availableStock = (product: Product, pointAvailable?: number | null) =>
  pointAvailable === null ? null : Math.max(0, pointAvailable ?? (Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0)));

export function canScheduleStockShortage(product: Product, stock: number | null): boolean {
  return stock !== null && product.availabilityStatus === 'available' && product.stockStatus !== 'unavailable'
    && (isEventProduct(product) || (product.madeToOrder && stock === 0));
}

export function cartLineLimit(product: Product, items: CartItem[], lineId: string, pointAvailable?: number | null): number {
  if (product.availabilityStatus !== 'available' || product.stockStatus === 'unavailable') return 0;
  if (!product.trackStock) return 99;
  const stock = availableStock(product, pointAvailable);
  if (stock === null) return 0;
  if (canScheduleStockShortage(product, stock)) return 99;
  const elsewhereInCart = items.filter(item => item.productId === product.id && item.id !== lineId)
    .reduce((sum, item) => sum + item.quantity, 0);
  return Math.min(99, Math.max(0, Math.floor(stock - elsewhereInCart)));
}

export function canAddWithoutOptions(product: Product): boolean {
  return !product.partyOrderConfig?.enabled && !product.optionGroups.some(group =>
    (group.active && group.minChoices > 0) || group.name === '__foodweb_party_order_config__');
}

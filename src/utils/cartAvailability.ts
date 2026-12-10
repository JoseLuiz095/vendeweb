import type { CartItem, Product } from '../types';

export const isEventProduct = (product: Product) => Boolean(product.partyOrderConfig?.enabled);
export const isEventLine = (item: Pick<CartItem,'partyPackageWeightGrams'>) => item.partyPackageWeightGrams != null;
export const isProductAvailable = (product: Product, eventMode=false) =>
  product.stockStatus !== 'unavailable' && (eventMode
    ? isEventProduct(product) && product.availabilityStatus !== 'unavailable'
    : product.availabilityStatus === 'available');
/** Normal purchases respect promotions; events use only their own price rule. */
export function purchaseBasePrice(product: Product, eventWeight?: number): number {
  if (eventWeight != null && isEventProduct(product)) {
    const perGram=product.partyOrderConfig?.pricePerGram || 0;
    return perGram>0 ? perGram*eventWeight : product.price;
  }
  return product.promotionalPrice ?? product.price;
}
export const availableStock = (product: Product, pointAvailable?: number | null) =>
  pointAvailable === null ? null : Math.max(0, pointAvailable ?? (Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0)));

export function canScheduleStockShortage(product: Product, stock: number | null, eventMode=false): boolean {
  return stock !== null && isProductAvailable(product,eventMode)
    && (eventMode || (product.madeToOrder && stock <= 0));
}

export function cartLineLimit(product: Product, items: CartItem[], lineId: string, pointAvailable?: number | null, eventMode=items.some(item=>item.id===lineId&&isEventLine(item))): number {
  if (!isProductAvailable(product,eventMode)) return 0;
  if (!product.trackStock) return 99;
  const stock = availableStock(product, pointAvailable);
  if (stock === null) return 0;
  if (canScheduleStockShortage(product, stock,eventMode)) return 99;
  const elsewhereInCart = items.filter(item => item.productId === product.id && item.id !== lineId && isEventLine(item)===eventMode)
    .reduce((sum, item) => sum + item.quantity, 0);
  return Math.min(99, Math.max(0, Math.floor(stock - elsewhereInCart)));
}

export function canAddWithoutOptions(product: Product, eventMode=false): boolean {
  return !eventMode && !product.optionGroups.some(group => group.active && group.minChoices > 0 && group.name !== '__foodweb_party_order_config__');
}

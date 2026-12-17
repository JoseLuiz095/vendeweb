import type { ManualOrderItemInput, OrderStatus, Product } from '../types';
import type { ProductLocationStock } from '../services/stockLocationsApi';
import { roundMoney } from './format';

type OrderQuantity = Pick<ManualOrderItemInput, 'productId' | 'quantity'>;

export const canAwaitOrderStock = (status: OrderStatus) => status === 'received' || status === 'confirmed' || status === 'preparing';

export const isProductPaused = (product: Product) =>
  product.availabilityStatus === 'unavailable' || product.stockStatus === 'unavailable';

export function atOrderStockLocation(product: Product, balances: ProductLocationStock[]) {
  const row = balances.find((balance) => balance.product_id === product.id);
  return { ...product, stockQuantity: row?.stock_quantity ?? 0, stockReservedQuantity: row?.stock_reserved_quantity ?? 0 };
}

export function manualOrderStockShortfalls(items: OrderQuantity[], products: Product[]) {
  const demand = new Map<string, number>();
  for (const { productId, quantity } of items) {
    if (productId && Number.isInteger(quantity) && quantity > 0) {
      demand.set(productId, (demand.get(productId) ?? 0) + quantity);
    }
  }
  return products.flatMap((product) => {
    const quantity = demand.get(product.id) ?? 0;
    if (!quantity || !product.trackStock || isProductPaused(product)) return [];
    const available = Math.max(0, (product.stockQuantity ?? 0) - (product.stockReservedQuantity ?? 0));
    return quantity > available ? [{ product, quantity, available, missing: quantity - available }] : [];
  });
}

export function manualOrderSubtotal(items: ManualOrderItemInput[], products: Product[]) {
  return roundMoney(items.reduce((sum, item) => {
    const product = products.find((candidate) => candidate.id === item.productId);
    if (!product) return sum;
    const optionsTotal = item.options.reduce((optionSum, option) => {
      const choice = product.optionGroups.find((group) => group.id === option.groupId)?.items.find((candidate) => candidate.id === option.itemId);
      return optionSum + (choice?.priceDelta ?? 0) * option.quantity;
    }, 0);
    return sum + roundMoney(((product.promotionalPrice ?? product.price) + optionsTotal) * item.quantity);
  }, 0));
}

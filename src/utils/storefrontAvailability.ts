import type {Product} from '../types';

export function storefrontAvailabilityRank(product:Product, pointAvailable?:number|null,eventMode=false):number {
  if(product.stockStatus==='unavailable'||product.availabilityStatus==='unavailable')return 2;
  if(eventMode)return product.partyOrderConfig?.enabled?1:2;
  if(product.availabilityStatus!=='available')return 2;
  if(!product.trackStock)return 0;
  if(pointAvailable===null)return 1;
  const available=pointAvailable??Number(product.stockQuantity||0)-Number(product.stockReservedQuantity||0);
  return available>0?0:product.madeToOrder?1:2;
}

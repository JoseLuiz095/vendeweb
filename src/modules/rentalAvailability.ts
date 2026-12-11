import type {PublicRentalAvailability} from './types';

export type RentalRequirement={offerId:string;quantity:number};

/** A combo needs all components; repeated items consume the sum of their quantities. */
export function rentalRequirements(items:{offer_id?:string;quantity:number}[]):RentalRequirement[]{
 const requirements=new Map<string,number>();
 for(const item of items){
   if(!item.offer_id||!Number.isSafeInteger(item.quantity)||item.quantity<1)return [];
   const next=(requirements.get(item.offer_id)||0)+item.quantity;
   if(!Number.isSafeInteger(next))return [];
   requirements.set(item.offer_id,next);
 }
 return Array.from(requirements,([offerId,quantity])=>({offerId,quantity}));
}

export function mergeRentalDays(data:PublicRentalAvailability[],requirements:RentalRequirement[]){
 if(!requirements.length)return [];
 const byOffer=new Map(data.map(item=>[item.offer_id,item]));
 if(requirements.some(r=>!byOffer.has(r.offerId)||!Number.isSafeInteger(r.quantity)||r.quantity<1))return [];
 const dayMaps=requirements.map(r=>({quantity:r.quantity,days:new Map(byOffer.get(r.offerId)!.days.map(d=>[d.day,d.free]))}));
 return [...dayMaps[0].days.keys()].sort().map(day=>({
   day,
   free:Math.min(...dayMaps.map(m=>{
     const free=m.days.get(day);
     return typeof free==='number'&&Number.isFinite(free)&&free>=0?Math.floor(free/m.quantity):0;
   })),
 }));
}

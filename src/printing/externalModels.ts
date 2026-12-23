import {restFetch} from '../lib/supabaseRest';
import type {PrintSource} from '../modules/printing3d';
import type {PrintCosts} from '../modules/types';

export type ExternalModel = {product_id:string;store_id:string;source_url:string;author:string;license_name:string;permission:'unknown'|'confirmed'|'prohibited';evidence_url:string;attribution:string;own_images:boolean;price_reviewed:boolean;reviewed_at:string|null;next_review_on?:string|null;metadata:PrintSource|null;costs:PrintCosts|null};
export const emptyExternalModel=():Omit<ExternalModel,'product_id'|'store_id'|'reviewed_at'>=>({source_url:'',author:'',license_name:'',permission:'unknown',evidence_url:'',attribution:'',own_images:false,price_reviewed:false,metadata:null,costs:null});
export function makerWorldModelUrl(value:string) {
 try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='makerworld.com'||u.username||u.password||!/^\/(?:[a-z]{2}\/)?models\/\d+(?:[-/]|$)/i.test(u.pathname))return null;u.search='';u.hash='';return u.href;}catch{return null;}
}
export const externalModelsApi={
 async get(store:string,productId:string){
  const rows=await restFetch<ExternalModel[]>(`food_print_external_models?select=*&store_id=eq.${encodeURIComponent(store)}&product_id=eq.${encodeURIComponent(productId)}&limit=1`,{refreshSessionOnUnauthorized:true});
  return rows[0];
 },
 async list(store:string){const rows:ExternalModel[]=[];for(let offset=0;;offset+=200){const page=await restFetch<ExternalModel[]>(`food_print_external_models?select=*&store_id=eq.${encodeURIComponent(store)}&order=product_id&limit=200&offset=${offset}`);rows.push(...page);if(page.length<200)return rows;}},
 save:(store:string,productId:string,model:ReturnType<typeof emptyExternalModel>,draft?:{name:string;category:string;description:string;price_cents:number;made_to_order?:boolean;track_stock?:boolean;production_days?:number;stock_quantity?:number})=>restFetch<{id:string}>('rpc/food_print_external_model_v1',{method:'POST',body:{p_store:store,p_product:productId,p_model:model,p_draft:draft??null}}),
};

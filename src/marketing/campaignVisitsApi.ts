import {restFetch} from '../lib/supabaseRest';
export type CampaignVisits={from:string;to:string;scope:'checkout_campaign';unattributed_orders:number;unattributed_paid:number;items:{id:string;title:string;sessions:number;session_days:number;paid:number;reversed:number;revenue:number}[]};
export function campaignFromSearch(search:string):string|null {
 const value=new URLSearchParams(search).get('vw_campaign');
 return value&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)?value:null;
}
const campaignKey = (store: string) => `vendeweb:checkout-campaign:${store}`;
const attributionWindow = 30 * 60 * 1000;

export function checkoutCampaign(store: string): string | null {
 try {
  const key = campaignKey(store);
  const direct = campaignFromSearch(window.location.search);
  const current = JSON.parse(sessionStorage.getItem(key) || 'null') as { id: string; at: number } | null;
  if (direct && (current?.id !== direct || Date.now() - current.at >= attributionWindow)) {
   sessionStorage.setItem(key, JSON.stringify({ id: direct, at: Date.now() }));
  }
  if (direct) return direct;
  if (current && Date.now() - current.at < attributionWindow) return current.id;
  sessionStorage.removeItem(key);
 } catch { /* Attribution is optional when browser storage is unavailable. */ }
 return null;
}
export async function trackCampaignVisit(store:string,session:string,search:string):Promise<void>{
 checkoutCampaign(store);
 const campaign=campaignFromSearch(search);if(!campaign)return;
 try{await restFetch('rpc/food_track_campaign_visit_v1',{method:'POST',body:{p_store:store,p_campaign:campaign,p_session:session}});}catch{/* Optional telemetry, including an installation awaiting the additive migration. Never blocks purchase. */}
}
export const campaignVisitsReport=(store:string,from:string,to:string)=>restFetch<CampaignVisits>('rpc/food_campaign_sales_v1',{method:'POST',body:{p_store:store,p_from:from,p_to:to}});

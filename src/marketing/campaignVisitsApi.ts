import {restFetch} from '../lib/supabaseRest';
export type CampaignVisits={from:string;to:string;scope:'current_url';items:{id:string;title:string;sessions:number;session_days:number}[]};
export function campaignFromSearch(search:string):string|null {
 const value=new URLSearchParams(search).get('vw_campaign');
 return value&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)?value:null;
}
/** Current URL only: campaign identity is never put into local/session storage. */
export async function trackCampaignVisit(store:string,session:string,search:string):Promise<void>{
 const campaign=campaignFromSearch(search);if(!campaign)return;
 try{await restFetch('rpc/food_track_campaign_visit_v1',{method:'POST',body:{p_store:store,p_campaign:campaign,p_session:session}});}catch{/* Optional telemetry, including an installation awaiting the additive migration. Never blocks purchase. */}
}
export const campaignVisitsReport=(store:string,from:string,to:string)=>restFetch<CampaignVisits>('rpc/food_campaign_visits_v1',{method:'POST',body:{p_store:store,p_from:from,p_to:to}});

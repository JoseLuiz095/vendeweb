import { getSupabaseClient } from '../lib/supabase';

export const customerSupportEnabled = import.meta.env.VITE_CUSTOMER_SUPPORT_ENABLED === 'true';
export type SupportState = 'bot' | 'waiting' | 'human' | 'closed';
export type SupportMessage = { id:string; sender:'customer'|'store'|'assistant'|'system'; body:string; createdAt:string };
export type SupportOrder = {id:string;number:number;status:string;paymentStatus:string;total:number;scheduledFor:string|null};
export type SupportThread = { id:string; state:SupportState; revision:number; summary:string; assignedTo:string|null; messages:SupportMessage[]; orders:SupportOrder[] };
export type SupportInboxItem = { id:string; state:SupportState; summary:string; assigned_to:string|null; updated_at:string; unread:number };
export type SupportKnowledge = { id:string; title:string; body:string; visibility:'public'|'internal'; status:'draft'|'published'; reviewed_at:string|null; updated_at:string };
type SupportAction = 'start'|'list'|'send'|'human'|'order_status'|'inbox'|'staff_list'|'staff_send'|'take'|'resume'|'close'|'knowledge'|'save_knowledge'|'publish_knowledge';
type SupportInput = { action:SupportAction; storeId:string; token?:string; orderToken?:string; sessionId?:string; message?:string; requestId?:string; payload?:{title?:string;visibility?:'public'|'internal';updatedAt?:string} };
const object = (value:unknown):value is Record<string,unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const state = (value:unknown):value is SupportState => typeof value==='string' && ['bot','waiting','human','closed'].includes(value);
const failure = () => new Error('Não foi possível acessar o atendimento. Confira a conexão e tente novamente.');

async function invoke(input:SupportInput):Promise<unknown> {
  const {data,error}=await getSupabaseClient().functions.invoke('food-customer-support',{body:input,timeout:30000});
  if(error || (object(data) && typeof data.error==='string')) throw failure();
  return data;
}
function thread(value:unknown):SupportThread {
  if(!object(value) || typeof value.id!=='string' || !state(value.state) || typeof value.revision!=='number' || typeof value.summary!=='string' || !Array.isArray(value.messages) || value.messages.some(message=>!object(message)||typeof message.id!=='string'||!['customer','store','assistant','system'].includes(String(message.sender))||typeof message.body!=='string'||typeof message.createdAt!=='string')) throw failure();
  const orders=Array.isArray(value.orders)?value.orders.filter(order=>object(order)&&typeof order.id==='string'&&typeof order.number==='number'&&typeof order.status==='string'&&typeof order.paymentStatus==='string'&&typeof order.total==='number'):[];
  return {id:value.id,state:value.state,revision:value.revision,summary:value.summary,assignedTo:typeof value.assignedTo==='string'?value.assignedTo:null,messages:value.messages as SupportMessage[],orders:orders as SupportOrder[]};
}
/** A credential for one browser tab and one store; it must never enter a URL or analytics. */
export function supportCustomerToken(storeId:string,forceNew=false):string {
  const key=`food_support_session_v1:${storeId}`;
  try {const saved=forceNew?null:sessionStorage.getItem(key);if(saved && /^[A-Za-z0-9_-]{43}$/.test(saved))return saved;}catch{/* in-memory lifetime remains available */}
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  try {sessionStorage.setItem(key,token);}catch{/* keep credential only in the mounted component */}
  return token;
}
export async function customerSupport(storeId:string,token:string,action:'start'|'list'|'send'|'human',message?:string,requestId?:string):Promise<SupportThread>{
  return thread(await invoke({storeId,token,action,message,requestId}));
}
export async function customerSupportOrders(storeId:string,token:string,orderToken?:string):Promise<SupportThread>{
  return thread(await invoke({storeId,token,orderToken,action:'order_status'}));
}
export async function supportInbox(storeId:string):Promise<SupportInboxItem[]>{
  const value=await invoke({storeId,action:'inbox'});
  if(!Array.isArray(value)||value.some(item=>!object(item)||typeof item.id!=='string'||!state(item.state)||typeof item.summary!=='string'||typeof item.updated_at!=='string'||typeof item.unread!=='number'))throw failure();
  return value as SupportInboxItem[];
}
export async function staffSupport(storeId:string,sessionId:string,action:'staff_list'|'staff_send'|'take'|'resume'|'close',message?:string,requestId?:string):Promise<SupportThread>{
  return thread(await invoke({storeId,sessionId,action,message,requestId}));
}
export async function supportKnowledge(storeId:string):Promise<SupportKnowledge[]>{
  const value=await invoke({storeId,action:'knowledge'});
  if(!Array.isArray(value)||value.some(item=>!object(item)||typeof item.id!=='string'||typeof item.title!=='string'||typeof item.body!=='string'||typeof item.updated_at!=='string'||!['public','internal'].includes(String(item.visibility))||!['draft','published'].includes(String(item.status))))throw failure();
  return value as SupportKnowledge[];
}
export async function saveSupportKnowledge(storeId:string,input:{id?:string;title:string;body:string;visibility:'public'|'internal'}):Promise<void>{
  await invoke({storeId,action:'save_knowledge',sessionId:input.id,message:input.body,payload:{title:input.title,visibility:input.visibility}});
}
export async function publishSupportKnowledge(storeId:string,id:string,updatedAt:string):Promise<void>{
  await invoke({storeId,action:'publish_knowledge',sessionId:id,payload:{updatedAt}});
}

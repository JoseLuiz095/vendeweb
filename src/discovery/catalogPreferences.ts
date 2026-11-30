import {useSyncExternalStore} from 'react';
const memory=new Map<string,string>(),eventName='vendeweb:catalog-saved';
function key(store:string){return 'vendeweb:catalog:saved:v1:'+encodeURIComponent(store);}
function read(store:string){try{return memory.get(store)||localStorage.getItem(key(store))||'[]';}catch{return memory.get(store)||'[]';}}
function subscribe(listener:()=>void){const change=(event:Event)=>{if(event.type==='storage')memory.clear();listener();};window.addEventListener('storage',change);window.addEventListener(eventName,change);return()=>{window.removeEventListener('storage',change);window.removeEventListener(eventName,change);};}
export function savedIds(raw:string):string[]{try{const value:unknown=JSON.parse(raw);return Array.isArray(value)?[...new Set(value.filter((x):x is string=>typeof x==='string'&&x.length<100))].slice(0,100):[];}catch{return [];}}
export function useSavedProducts(store:string){
 const raw=useSyncExternalStore(subscribe,()=>read(store),()=>'[]'),ids=savedIds(raw);
 const toggle=(id:string)=>{if(!store)return;const current=savedIds(read(store)),next=current.includes(id)?current.filter(x=>x!==id):[...current,id].slice(-100),text=JSON.stringify(next);memory.set(store,text);try{localStorage.setItem(key(store),text);}catch{/* mantém a seleção nesta sessão */}window.dispatchEvent(new Event(eventName));};
 return {ids,toggle};
}
export const enhancedCatalog=(segment:string,preset:string)=>['printing3d','retail','services','rentals'].includes(segment)&&preset!=='doce_lua';

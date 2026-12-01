/** Store only a digest and operation UUID, never the financial description. */
const pending=new Map<string,string>();
export async function manualFinanceRequest(scope:string,payload:unknown){
 const bytes=new TextEncoder().encode(JSON.stringify(payload));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const slot=`vendeweb:manual-finance:v1:${scope}:${hash}`;
 let key=pending.get(slot);
 try{key=key||sessionStorage.getItem(slot)||undefined;}catch{/* session memory remains available */}
 if(!key||!/^[0-9a-f-]{36}$/i.test(key))key=crypto.randomUUID();
 pending.set(slot,key);try{sessionStorage.setItem(slot,key);}catch{/* retain in memory */}
 return {key,confirmed(){pending.delete(slot);try{sessionStorage.removeItem(slot);}catch{/* no persistent storage */}}};
}

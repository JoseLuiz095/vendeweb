export type WorkspaceAction={label:string;detail:string;to:string};
export type WorkspaceCategory='all'|'sales'|'work'|'management';
export const normalizeWorkspaceText=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
export function actionCategory(action:WorkspaceAction):Exclude<WorkspaceCategory,'all'>{
 if(action.to.startsWith('/admin/operacao')||action.to.startsWith('/admin/fitness')||action.to.startsWith('/admin/modulos'))return 'work';
 if(action.to.startsWith('/admin/pedidos')||action.to.startsWith('/admin/produtos'))return 'sales';
 return 'management';
}
export function workspaceActions(actions:WorkspaceAction[],query:string,category:WorkspaceCategory,pinned:readonly string[],onlyPinned=false){
 const words=normalizeWorkspaceText(query).trim().split(/\s+/);
 return actions.filter(a=>(category==='all'||actionCategory(a)===category)&&(!onlyPinned||pinned.includes(a.to))&&words.every(w=>normalizeWorkspaceText(a.label+' '+a.detail).includes(w)))
 .map((action,index)=>({action,index})).sort((a,b)=>Number(pinned.includes(b.action.to))-Number(pinned.includes(a.action.to))||a.index-b.index).map(entry=>entry.action);
}
export function readWorkspacePins(raw:string|null):string[]{
 try{const value:unknown=JSON.parse(raw||'[]');return Array.isArray(value)?[...new Set(value.filter((v):v is string=>typeof v==='string'&&v.startsWith('/admin/')&&v.length<180))].slice(0,20):[];}catch{return [];}
}
export function workspacePreferenceKey(store:string,segment:string){return 'vendeweb:workspace:v1:'+encodeURIComponent(store)+':'+encodeURIComponent(segment);}


import { lazy, Suspense, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { customerSupportEnabled } from '../services/customerSupportApi';
import { useStore } from '../contexts/StoreContext';
import './support.css';

const CustomerSupport = lazy(()=>import('./CustomerSupport'));
export default function SupportLauncher(){
  const {settings,dataMode}=useStore();
  if(!customerSupportEnabled || dataMode!=='supabase' || !settings.id)return null;
  return <Launcher key={settings.id} storeId={settings.id} storeName={settings.name}/>;
}
function Launcher({storeId,storeName}:{storeId:string;storeName:string}){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="support-launcher" onClick={()=>setOpen(true)} aria-haspopup="dialog" aria-label={`Conversar com ${storeName}`}><MessageCircle size={22}/><span>Conversar</span></button>{open&&<Suspense fallback={<div className="support-loading" role="status">Abrindo atendimento… <button type="button" onClick={()=>setOpen(false)}>Cancelar</button></div>}><CustomerSupport storeId={storeId} storeName={storeName} onClose={()=>setOpen(false)}/></Suspense>}</>;
}

import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  const [params,setParams]=useSearchParams();
  const [open,setOpen]=useState(false);
  const linked=params.get('atendimento')==='1';
  const close=()=>{
    setOpen(false);
    if(linked)setParams(current=>{const next=new URLSearchParams(current);next.delete('atendimento');next.delete('canal');return next;},{replace:true});
  };
  return <><button type="button" className="support-launcher" onClick={()=>setOpen(true)} aria-haspopup="dialog" aria-label={`Conversar com ${storeName}`}><MessageCircle size={22}/><span>Conversar</span></button>{(open||linked)&&<Suspense fallback={<div className="support-loading" role="status">Abrindo atendimento… <button type="button" onClick={close}>Cancelar</button></div>}><CustomerSupport storeId={storeId} storeName={storeName} onClose={close}/></Suspense>}</>;
}

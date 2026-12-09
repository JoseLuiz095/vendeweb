import { useState } from 'react';
import { BUSINESS_SEGMENTS } from '../../segments/businessSegments';
import { useSegmentPrices, saveSegmentPrice, type SegmentPrice } from '../../services/segmentPricingApi';
export function SegmentPriceEditor(){
 const {rows,error,setRows}=useSegmentPrices();
 const [busy,setBusy]=useState('');
 const [feedback,setFeedback]=useState('');
 const [selected,setSelected]=useState('food');
 const row=rows.find(r=>r.segment===selected);
 const fields=[['essential_cents','Essencial'],['starter_cents','Profissional'],['professional_cents','Premium']] as const;
 const update=(key:typeof fields[number][0],value:string)=>setRows(current=>current.map(r=>r.segment===selected?{...r,[key]:Math.round(Number(value)*100)}:r));
 async function save(item:SegmentPrice){
   setBusy(item.segment);setFeedback('');
   try{
     if(!fields.every(([key])=>Number.isSafeInteger(item[key])&&item[key]>0)||item.essential_cents>item.starter_cents||item.starter_cents>item.professional_cents)throw new Error('Informe valores positivos em ordem crescente.');
     await saveSegmentPrice(item);setFeedback('Preços salvos para novas contratações e alterações.');
   }catch(e){setFeedback(e instanceof Error?e.message:'Não foi possível salvar.')}finally{setBusy('')}
 }
 return <section className="admin-card"><h2>Mensalidade por ramo</h2><p>Os preços contratados permanecem preservados. Edite os valores publicados para novas contratações.</p>
 <label>Ramo<select value={selected} onChange={e=>{setSelected(e.target.value);setFeedback('')}} disabled={!!busy}>{BUSINESS_SEGMENTS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
 {error&&<p role="alert">{error}</p>}
 {row&&<><div className="master-price-row">{fields.map(([key,label])=><label key={key}>{label}<input type="number" min="0.01" step="0.01" value={row[key]/100} onChange={e=>update(key,e.target.value)} disabled={!!busy}/></label>)}</div><button type="button" className="primary-button" disabled={!!busy} onClick={()=>void save(row)}>{busy?'Salvando…':'Salvar preços do ramo'}</button></>}
 {feedback&&<p role="status">{feedback}</p>}</section>;
}

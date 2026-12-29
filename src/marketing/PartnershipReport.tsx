import {useState} from 'react';
import type {CampaignVisits} from './campaignVisitsApi';
import {currency} from '../utils/format';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

type Props={item:CampaignVisits['items'][number];from:string;to:string};
const dateLabel=(value:string)=>value.split('-').reverse().join('/');

export default function PartnershipReport({item,from,to}:Props){
 const [reach,setReach]=useState('');
 const [source,setSource]=useState('');
 const [until,setUntil]=useState('');
 const [description,setDescription]=useState('');
 const [title,setTitle]=useState('');
 const [error,setError]=useState('');
 const today=new Date().toLocaleDateString('sv-SE');
 const canExport=!reach||(/^\d{1,10}$/.test(reach)&&Boolean(source.trim()));
 const print=(kit:boolean)=>{
   setError('');
   const preview=window.open('','_blank');
   if(!preview){setError('Permita abrir a prévia em outra janela e tente novamente.');return;}
   preview.opener=null;
   const doc=preview.document;
   doc.documentElement.lang='pt-BR';
   doc.title=kit?'Mídia kit':'Relatório privado';
   const add=(tag:string,value:string)=>{
     const el=doc.createElement(tag);
     el.textContent=value;
     doc.body.appendChild(el);
     return el;
   };
   add('style','body{max-width:680px;margin:6vw auto;padding:20px;color:#193849;font:16px/1.55 system-ui;overflow-wrap:anywhere}h1{line-height:1.15}h2{color:#146455;font-size:18px}p{white-space:pre-line}dt{margin-top:12px}dd{font-weight:bold;margin:0;border-bottom:1px solid #ccc;padding-bottom:8px}button{padding:12px}@media print{button{display:none}}');
   const button=add('button','Imprimir ou salvar em PDF');
   button.onclick=()=>preview.print();
   add('h2',doc.title+' · '+new Date().toLocaleDateString('pt-BR'));
   add('h1',kit?title.trim():item.title);
   if(kit){
     add('p',description.trim());
     add('p','Proposta válida até '+dateLabel(until));
   }else{
     add('p','VendeWeb · '+dateLabel(from)+' a '+dateLabel(to)+' (UTC)');
     const list=add('dl','');
     for(const [label,value] of [['Sessões únicas',item.sessions],['Visitas por sessão e dia',item.session_days],['Vendas pagas',item.paid],['Confirmações revertidas ou canceladas',item.reversed],['Receita atribuída',currency.format(item.revenue)]]){
       const term=doc.createElement('dt');
       term.textContent=String(label);
       const detail=doc.createElement('dd');
       detail.textContent=String(value);
       list.append(term,detail);
     }
     add('p','Atribuição pela última campanha aberta na loja e na aba em até 30 minutos. Pedidos por data de criação. Somente pagamentos confirmados entram no total pago.');
   }
   add('p',reach?'Alcance informado pelo criador · '+Number(reach).toLocaleString('pt-BR')+' · '+source.trim():'Alcance social indisponível.');
 };
 return <SmoothCollapse className="business-card" variant="bare" keepMounted title="Preparar relatório privado ou mídia kit">
   <p>O relatório inclui receita da campanha selecionada. O mídia kit mostra apenas a apresentação, a validade e o alcance informado. Revise antes de compartilhar.</p>
   <div className="business-form-grid">
    <label>Alcance opcional<input inputMode="numeric" maxLength={10} value={reach} onChange={e=>setReach(e.target.value)}/></label>
    {reach&&<label>Fonte e período do alcance<input maxLength={120} value={source} onChange={e=>setSource(e.target.value)}/></label>}
   </div>
   {!canExport&&<p role="alert">Use um alcance inteiro e informe a fonte e o período.</p>}
   <button type="button" className="secondary-button" disabled={!canExport} onClick={()=>print(false)}>Abrir relatório privado</button>
   <div className="business-form-grid">
    <label>Nome público do criador<input maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Proposta válida até<input type="date" min={today} value={until} onChange={e=>setUntil(e.target.value)}/></label>
    <label>Apresentação, formatos e contato público<textarea maxLength={1500} value={description} onChange={e=>setDescription(e.target.value)}/></label>
   </div>
   <button type="button" className="secondary-button" disabled={!canExport||!title.trim()||!description.trim()||until<today} onClick={()=>print(true)}>Abrir mídia kit</button>
   <p>Use a impressão da prévia para salvar em PDF. Estes campos são temporários e serão limpos ao trocar a campanha ou o período.</p>
   {error&&<p role="alert">{error}</p>}
 </SmoothCollapse>;
}

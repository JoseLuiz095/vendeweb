import {InfoHint} from '../../components/ui/InfoHint';
import { AnimatedDrawer, SmoothCollapse } from '../../components/ui/MotionPrimitives';
import {useState} from 'react';
import {moduleMoney} from '../calculator';
import {moduleStateLabel} from '../presentation';
import type {ComboItem,ComboVersion,Offer} from '../types';
import type {ModuleCommand} from './OffersPanel';

export default function CombosPanel({directory,approvals,versions,command,busy,canApprove}:{directory:Offer[];approvals:ComboItem[];versions:ComboVersion[];command:ModuleCommand;busy:boolean;canApprove:boolean}){
  const [name,setName]=useState(''),[combo,setCombo]=useState('');
  const [selected,setSelected]=useState<Record<string,{quantity:number;discount_bps:number}>>({});
  const [building,setBuilding]=useState(false),[query,setQuery]=useState(''),[supplier,setSupplier]=useState(''),[approvalFilter,setApprovalFilter]=useState('pending');
  const suppliers=[...new Set(directory.map(o=>o.store_name||o.store_id))];
  const shown=directory.filter(o=>(!supplier||(o.store_name||o.store_id)===supplier)&&`${o.name} ${o.store_name||''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  const visibleApprovals=approvals.filter(item=>approvalFilter==='all'||item.approval===approvalFilter);
  return <>
    <section className="module-card"><div className="module-row"><div><h2>Combos com parceiros</h2><p>Monte uma proposta ou confira os itens que aguardam sua aprovação.</p></div><button type="button" className="button button-primary" aria-expanded={building} aria-controls="combo-builder" onClick={()=>setBuilding(true)}>Montar combo</button></div>
      <InfoHint label="Sobre combos">Cada fornecedor aprova os próprios itens, quantidades, preços e descontos. Editar sempre cria uma nova versão.</InfoHint>
      <AnimatedDrawer
        open={building}
        onOpenChange={setBuilding}
        id="combo-builder"
        eyebrow="COMBOS COM PARCEIROS"
        title="Montar proposta de combo"
        description="Escolha ofertas dos parceiros, quantidades e descontos."
        size="lg"
        busy={busy}
      >
        <form id="combo-builder-form" className="module-stack" onSubmit={async e=>{e.preventDefault();if(await command('combo_save',{name,combo_id:combo||undefined,items:Object.entries(selected).map(([offer_id,terms])=>({offer_id,...terms}))})){setSelected({});setName('');setCombo('');setBuilding(false);}}}>
          <div className="module-grid"><label>Nome do combo<input required minLength={2} maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label><label>O que deseja fazer?<select value={combo} onChange={e=>setCombo(e.target.value)}><option value="">Criar novo combo</option>{versions.filter((v,i,all)=>all.findIndex(x=>x.combo_id===v.combo_id)===i).map(v=><option key={v.combo_id} value={v.combo_id}>Criar nova versão: {v.name}</option>)}</select></label></div>
          <div className="module-combo-tools"><label>Buscar oferta ou fornecedor<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Fornecedor<select value={supplier} onChange={e=>setSupplier(e.target.value)}><option value="">Todos os fornecedores</option>{suppliers.map(value=><option key={value}>{value}</option>)}</select></label></div>
          <p role="status">{Object.keys(selected).length} ofertas selecionadas. A busca filtra as ofertas carregadas e mantém sua seleção.</p>
          {shown.map(o=><div className="module-row" key={o.id}><label className="module-check"><input type="checkbox" checked={!!selected[o.id]} onChange={e=>{const next={...selected};if(e.target.checked)next[o.id]={quantity:1,discount_bps:0};else delete next[o.id];setSelected(next);}}/>{o.name} · {o.store_name} · {moduleMoney(o.price_cents)}</label>{selected[o.id]&&<div className="module-inline"><label>Quantidade<input type="number" min="1" max={o.max_quantity} required value={selected[o.id].quantity} onChange={e=>setSelected({...selected,[o.id]:{...selected[o.id],quantity:Number(e.target.value)}})}/></label><label>Desconto (%)<input type="number" min="0" max="100" step="0.01" value={selected[o.id].discount_bps/100} onChange={e=>setSelected({...selected,[o.id]:{...selected[o.id],discount_bps:Math.round(Number(e.target.value)*100)}})}/></label></div>}</div>)}
          {!shown.length&&<p>{directory.length?'Nenhuma oferta neste filtro.':'Os fornecedores precisam publicar ofertas e ativar Combos.'}</p>}
          {Object.keys(selected).some(id=>!shown.some(o=>o.id===id))&&<SmoothCollapse title="Revisar ofertas selecionadas fora do filtro" variant="bare">{directory.filter(o=>selected[o.id]&&!shown.some(item=>item.id===o.id)).map(o=><div className="module-row" key={o.id}><span>{o.name} · {selected[o.id].quantity} un. · desconto {selected[o.id].discount_bps/100}%</span><button type="button" className="button" onClick={()=>{const next={...selected};delete next[o.id];setSelected(next);}}>Remover {o.name}</button></div>)}</SmoothCollapse>}
          <div className="module-actions"><button type="button" className="button" disabled={busy} onClick={()=>setBuilding(false)}>Cancelar</button><button className="button button-primary" disabled={busy||!Object.keys(selected).length}>Enviar para aprovação</button></div>
        </form>
      </AnimatedDrawer>
    </section>
    <section className="module-card"><div className="module-row"><h2>Aprovações desta loja</h2><label>Situação da aprovação<select value={approvalFilter} onChange={e=>setApprovalFilter(e.target.value)}><option value="pending">Aguardando minha aprovação</option><option value="approved">Aprovadas</option><option value="rejected">Recusadas</option><option value="all">Todas</option></select></label></div>
      {!visibleApprovals.length&&<p>Nenhum item neste filtro de aprovação.</p>}{visibleApprovals.map(i=><article className="module-row" key={i.id}><div><strong>{i.snapshot.name}</strong><p>{i.quantity} un. · {moduleMoney(i.snapshot.price_cents)} por unidade · desconto {i.discount_bps/100}% · {moduleStateLabel(i.approval)}</p><small>Referência da versão: {i.version_id.slice(0,8)}</small></div>{canApprove&&i.approval==='pending'&&<div className="module-actions"><button className="button" disabled={busy} onClick={()=>void command('combo_approve',{item_id:i.id,approve:true})}>Aprovar</button><button className="button" disabled={busy} onClick={()=>void command('combo_approve',{item_id:i.id,approve:false})}>Recusar</button></div>}</article>)}
    </section>
    <SmoothCollapse title={`Versões dos combos da loja (${versions.length})`} className="module-card">{versions.map(v=><article className="module-row" key={v.id}><div><strong>{v.name} · v{v.version}</strong><p>{v.published?'Publicado':'Aguardando aprovação/publicação'}</p></div>{!v.published&&<button className="button" disabled={busy} onClick={()=>void command('combo_publish',{version_id:v.id})}>Publicar versão aprovada</button>}</article>)}</SmoothCollapse>
  </>;
}

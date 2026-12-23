import { Activity, AlertTriangle, ClipboardCopy, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { platformApi } from '../../services/platformApi';
import type { PlatformEventLog } from '../../services/interactionTelemetry';
import { buildIncidentDigest, buildIncidentPrompt } from '../../utils/incidentDigest';
import { copyText } from '../../utils/clipboard';
import './master-insights.css';

export function IncidentCenter() {
  const [events,setEvents]=useState<PlatformEventLog[]|null>(null);
  const [error,setError]=useState(false);
  const [updated,setUpdated]=useState('');
  const [busy,setBusy]=useState(false);
  const [period,setPeriod]=useState('7');
  const [excluded,setExcluded]=useState<Set<string>>(new Set());
  const [feedback,setFeedback]=useState('');
  const [preview,setPreview]=useState(false);
  const mounted=useRef(false);
  const loading=useRef(false);
  const refresh=async()=>{
    if(loading.current)return;
    loading.current=true;setBusy(true);
    try{
      const rows=await platformApi.listPlatformEvents({limit:300,result:'error'});
      if(mounted.current){setEvents(rows);setError(false);setUpdated(new Date().toISOString())}
    }catch{if(mounted.current)setError(true)}
    finally{loading.current=false;if(mounted.current)setBusy(false)}
  };
  useEffect(()=>{
    mounted.current=true;void refresh();
    const id=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},60_000);
    return()=>{mounted.current=false;window.clearInterval(id)};
  },[]);
  const filtered=useMemo(()=>{const cut=Date.now()-Number(period)*86400000;return (events||[]).filter(e=>period==='all'||Date.parse(e.createdAt)>=cut)},[events,period]);
  const digest=useMemo(()=>buildIncidentDigest(filtered),[filtered]);
  const selected=digest.patterns.filter(p=>!excluded.has(p.key));
  const prompt=buildIncidentPrompt(selected,events?.length||0);
  const maxDay=Math.max(1,...digest.days.map(([,n])=>n));
  const maxAction=Math.max(1,...digest.actions.map(([,n])=>n));
  const copy=async(text:string)=>{try{await copyText(text);setFeedback('Prompt copiado. Revise antes de enviar ao assistente.')}catch{setPreview(true);setFeedback('Não foi possível copiar automaticamente. Selecione o texto da prévia.')}};
  return <section id="incidentes" className="admin-card vw-incident-center" aria-labelledby="incident-title">
    <div className="admin-card__header"><div><h2 id="incident-title">Central de incidentes e correções</h2><p>Identifique recorrências, selecione evidências e gere uma solicitação técnica para corrigir o VendeWeb.</p></div><Activity size={24}/></div>
    <div className="vw-insights-toolbar"><label>Período<select value={period} onChange={e=>{setPeriod(e.target.value);setFeedback('')}}><option value="1">Últimas 24 horas</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="all">Todo recorte disponível</option></select></label><button type="button" className="secondary-button" disabled={busy} onClick={()=>void refresh()}><RefreshCw size={16}/>{busy?'Atualizando…':'Atualizar incidentes'}</button><small>{updated?`Consulta: ${new Date(updated).toLocaleString('pt-BR')}`:'Aguardando primeira consulta'} · atualização a cada minuto com a tela aberta</small></div>
    {error&&<p role="alert">{events?'Consulta indisponível; mostrando o último recorte recebido.':'Não foi possível consultar os incidentes. Nenhum total está disponível.'}</p>}
    {events===null?<p role="status">{busy?'Consultando telemetria…':'Incidentes indisponíveis'}</p>:<>
      <div className="vw-insights-kpis"><article><small>Falhas registradas</small><strong>{digest.total}</strong></article><article><small>Padrões agrupados</small><strong>{digest.patterns.length}</strong></article><article><small>Lojas identificadas</small><strong>{digest.affectedStores}</strong></article><article><small>Padrões recorrentes</small><strong>{digest.patterns.filter(p=>p.count>1).length}</strong></article></div>
      <p className="vw-insights-note">Últimos {events.length} eventos de erro recebidos (máximo 300). {events.length===300?'O histórico anterior pode não estar neste recorte. ':''}Os gráficos não representam todos os erros da infraestrutura; identificação de lojas depende da telemetria.</p>
      <div className="vw-insights-grid">
        <section><h3>Ocorrências por dia (UTC)</h3>{digest.days.length?<div className="vw-insights-bars">{digest.days.slice(-30).map(([day,n])=><div key={day}><span>{day}</span><i aria-hidden="true"><b style={{width:`${n/maxDay*100}%`}}/></i><strong>{n}</strong></div>)}</div>:<p>Nenhum erro no recorte.</p>}</section>
        <section><h3>Ações com mais falhas</h3>{digest.actions.length?<div className="vw-insights-bars">{digest.actions.slice(0,6).map(([action,n])=><div key={action}><span>{action.replaceAll('_',' ')}</span><i aria-hidden="true"><b style={{width:`${n/maxAction*100}%`}}/></i><strong>{n}</strong></div>)}</div>:<p>Nenhuma ação registrada.</p>}</section>
      </div>
      <div className="vw-insights-toolbar"><button type="button" className="primary-button" disabled={!selected.length} onClick={()=>void copy(prompt)}><ClipboardCopy size={17}/>Copiar prompt consolidado ({selected.length})</button><button type="button" className="secondary-button" onClick={()=>setPreview(p=>!p)} disabled={!selected.length}>{preview?'Ocultar prévia':'Revisar prompt'}</button><button type="button" className="secondary-button compact-button" onClick={()=>setExcluded(new Set())}>Selecionar todos</button></div>
      <p className="vw-insights-note">O prompt é preparado na própria página. Não envia dados ao ChatGPT ou a outro serviço. Mensagens livres e identificadores pessoais são omitidos; consulte os detalhes originais no histórico abaixo.</p>
      {feedback&&<p role="status">{feedback}</p>}
      {preview&&prompt&&<label className="vw-insights-prompt">Prompt técnico para revisão<textarea readOnly rows={10} value={prompt}/></label>}
      {digest.patterns.length?<div className="vw-incident-list">{digest.patterns.map(p=><article key={p.key}><label><input type="checkbox" checked={!excluded.has(p.key)} onChange={()=>setExcluded(old=>{const next=new Set(old);if(next.has(p.key))next.delete(p.key);else next.add(p.key);return next})}/><span><strong>{p.action.replaceAll('_',' ')}</strong><small>{p.route} · {p.code} · {p.category}{p.resource && <small>{p.resource}</small>}</small><small>Último: {new Date(p.last).toLocaleString('pt-BR')} · {p.affectedStores} loja(s) identificada(s)</small></span></label><div><strong>{p.count}×</strong><button type="button" className="secondary-button compact-button" onClick={()=>void copy(buildIncidentPrompt([p],events.length))}>Copiar individual</button></div></article>)}</div>:<p><AlertTriangle size={16}/> Nenhum incidente capturado neste período. Isso não confirma ausência de falhas não instrumentadas.</p>}
    </>}
  </section>
}

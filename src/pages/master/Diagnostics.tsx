import { IncidentCenter } from './IncidentCenter';
import { InfoHint } from '../../components/ui/InfoHint';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { Activity, CheckCircle2, CloudCog, Database, RefreshCw, ShieldCheck, Store, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import packageJson from '../../../package.json';
import type { EdgeFunctionHealth } from '../../lib/supabaseRest';
import type { PlatformEventLog } from '../../services/interactionTelemetry';
import { platformApi } from '../../services/platformApi';
import { getSupabaseClient } from '../../lib/supabase';
import type { PlatformSystemCheck } from '../../types';
import { buildRecurringFailures, filterEventsByPeriod, paginateItems, type DiagnosticPeriod } from '../../utils/diagnosticsAnalysis';

const DIAGNOSTIC_PAGE_SIZE = 20;

const numberLabel=(value:number)=>new Intl.NumberFormat('pt-BR').format(value);
const productionOrigin='https://vendeweb.com.br, https://www.vendeweb.com.br, https://foodweb.joseluizacama.workers.dev';
const dateTime=(value:string)=>new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'medium'});
const actionLabel=(value:string)=>({
  subscription_renewal_confirm:'Confirmar renovação',subscription_plan_change_confirm:'Confirmar alteração de plano',
  subscription_renewal_reject:'Negar renovação',subscription_plan_change_reject:'Negar alteração de plano',
  subscription_renewal_confirmed:'Renovação confirmada no banco',subscription_plan_change_confirmed:'Alteração de plano confirmada no banco',
  subscription_renewal_rejected:'Renovação negada no banco',subscription_plan_change_rejected:'Alteração de plano negada no banco',
  order_payment_confirmed:'Recebimento de pedido confirmado',store_credentials_updated:'Credenciais do lojista alteradas',
  order_status_batch_update:'Atualização em lote de pedidos',order_status_update:'Atualização de status do pedido',
  order_payment_confirm:'Confirmação de recebimento',manual_order_create:'Pedido avulso / balcão',
  financial_quick_expense_create:'Despesa rápida no financeiro',financial_entry_create:'Lançamento financeiro criado',
  financial_entry_update:'Lançamento financeiro atualizado',subscription_charge_create:'Cobrança de plano gerada',
  subscription_proof_sent:'Comprovante de plano enviado',
  admin_request_failed:'Falha ao consultar ou salvar dados',admin_interface_load_failed:'Falha na interface administrativa',
  store_interface_load_failed:'Falha na interface pública',
  window_error:'Erro global do navegador',unhandled_promise_rejection:'Falha assíncrona não tratada',
}[value]||value.replaceAll('_',' '));

export default function MasterDiagnostics(){
  const[readiness,setReadiness]=useState<Array<{code:string;label:string;ready:boolean}>|null>(null);
  const[readinessError,setReadinessError]=useState('');
  const[result,setResult]=useState<PlatformSystemCheck|null>(null);
  const[functionHealth,setFunctionHealth]=useState<EdgeFunctionHealth|null>(null);
  const[checkoutHealth,setCheckoutHealth]=useState<EdgeFunctionHealth|null>(null);
  const[events,setEvents]=useState<PlatformEventLog[]>([]);
  const[functionError,setFunctionError]=useState('');
  const[checkoutError,setCheckoutError]=useState('');
  const[eventsError,setEventsError]=useState('');
  const[eventQuery,setEventQuery]=useState('');
  const[eventStoreFilter,setEventStoreFilter]=useState('all');
  const[eventResultFilter,setEventResultFilter]=useState('all');
  const[eventPeriod,setEventPeriod]=useState<DiagnosticPeriod>('all');
  const[correlationFilter,setCorrelationFilter]=useState('');
  const[failurePage,setFailurePage]=useState(1);
  const[auditPage,setAuditPage]=useState(1);
  const[loading,setLoading]=useState(true);
  const[error,setError]=useState('');
  const[aiTesting,setAiTesting]=useState(false);
  const[aiResult,setAiResult]=useState('');
  const[aiError,setAiError]=useState('');

  const testAI=async()=>{
    if(aiTesting)return;
    setAiTesting(true);setAiResult('');setAiError('');
    try{
      const {data,error:invokeError}=await getSupabaseClient().functions.invoke('food-gemini-diagnostic',{body:{}});
      if(invokeError){
        const response=invokeError.context;
        if(response instanceof Response && response.status===503) {setAiError('O Gemini está temporariamente indisponível. Tente novamente mais tarde.');return;}
        throw invokeError;
      }
      if(data?.ok!==true||typeof data.model!=='string'||typeof data.text!=='string') throw new Error('Resposta inválida.');
      setAiResult(`${data.model}: ${data.text}`);
    }catch{setAiError('Não foi possível concluir o teste. Confira a configuração e tente novamente.');}
    finally{setAiTesting(false);}
  };

  const run=async()=>{
    setLoading(true);setError('');setReadinessError('');
    void getSupabaseClient().rpc('food_platform_feature_readiness_v1').then(({data,error})=>{if(error||!Array.isArray(data?.features)){setReadiness(null);setReadinessError('Não foi possível verificar as dependências das integrações.');}else setReadiness(data.features);},()=>{setReadiness(null);setReadinessError('Não foi possível verificar as dependências das integrações.');});setFunctionError('');setCheckoutError('');setEventsError('');
    const[databaseResult,edgeResult,checkoutResult,eventResult]=await Promise.allSettled([
      platformApi.systemCheck(),platformApi.createStoreFunctionHealth(),platformApi.publicCheckoutFunctionHealth(),platformApi.listPlatformEvents({limit:300}),
    ]);
    if(databaseResult.status==='fulfilled')setResult(databaseResult.value);else{setResult(null);setError(databaseResult.reason instanceof Error?databaseResult.reason.message:'Falha ao executar diagnóstico do banco.')}
    if(edgeResult.status==='fulfilled')setFunctionHealth(edgeResult.value);else{setFunctionHealth(null);setFunctionError(edgeResult.reason instanceof Error?edgeResult.reason.message:'Não foi possível validar a Edge Function de criação de lojas.')}
    if(checkoutResult.status==='fulfilled')setCheckoutHealth(checkoutResult.value);else{setCheckoutHealth(null);setCheckoutError(checkoutResult.reason instanceof Error?checkoutResult.reason.message:'Não foi possível validar o checkout público.')}
    if(eventResult.status==='fulfilled')setEvents(eventResult.value);else{setEvents([]);setEventsError(eventResult.reason instanceof Error?eventResult.reason.message:'Não foi possível consultar o registro de interações.')}
    setLoading(false);
  };
  useEffect(()=>{void run()},[]);

  const checks=useMemo(()=>result?[
    {label:'Admin Master reconhecido',value:result.platformAdmin?'OK':'Falha',ok:result.platformAdmin},
    {label:'Lojas cadastradas',value:numberLabel(result.stores),ok:true},{label:'Lojas online',value:numberLabel(result.storesOnline),ok:true},
    {label:'Lojas suspensas',value:numberLabel(result.storesSuspended),ok:true},{label:'Planos',value:numberLabel(result.plans),ok:result.plans>0},
    {label:'Assinaturas',value:numberLabel(result.subscriptions),ok:result.subscriptions>=0},{label:'Vínculos de usuários',value:numberLabel(result.users),ok:result.users>=0},
    {label:'Produtos',value:numberLabel(result.products),ok:result.products>=0},{label:'Pedidos',value:numberLabel(result.orders),ok:result.orders>=0},
    {label:'Analytics de conversão',value:result.analyticsReady?'Ativo':'Verificar',ok:Boolean(result.analyticsReady)},
    {label:'Eventos de navegação',value:numberLabel(result.analyticsEvents||0),ok:Boolean(result.analyticsReady)},
    {label:'Áreas de entrega',value:numberLabel(result.deliveryZones),ok:result.deliveryZones>=0},{label:'Domínios personalizados',value:numberLabel(result.domains),ok:result.domains>=0},
    {label:'Oferta de novas Demos',value:result.demoEnabled===false?'Desabilitada':'Habilitada',ok:true},{label:'Demos em andamento',value:numberLabel(result.demoTrials||0),ok:true},
    {label:'Demos próximas do vencimento',value:numberLabel(result.demoTrialsExpiringSoon||0),ok:true},
    {label:'Agendamento automático da Demo',value:result.demoCronScheduled?`Ativo${result.demoCronSchedule?` · ${result.demoCronSchedule}`:''}`:(result.demoCronExists?'Inativo':'Não agendado'),ok:Boolean(result.demoCronScheduled)},
  ]:[],[result]);
  const checkoutReady=Boolean(checkoutHealth?.ok&&checkoutHealth.turnstileConfigured&&checkoutHealth.turnstileRequired&&checkoutHealth.originAllowed!==false);
  const eventLogMigrationMissing=eventsError.includes('food_platform_list_event_log_v1')||eventsError.includes('schema cache')||eventsError.includes('PGRST202');

  const eventStores=useMemo(()=>Array.from(new Set(events.map(event=>event.storeName||'Plataforma'))).sort((a,b)=>a.localeCompare(b,'pt-BR')),[events]);
  const periodEvents=useMemo(()=>filterEventsByPeriod(events,eventPeriod),[events,eventPeriod]);
  const filteredEvents=useMemo(()=>{const term=eventQuery.trim().toLocaleLowerCase('pt-BR');const corr=correlationFilter.trim().toLocaleLowerCase('pt-BR');return periodEvents.filter(event=>(eventStoreFilter==='all'||(event.storeName||'Plataforma')===eventStoreFilter)&&(eventResultFilter==='all'||event.result===eventResultFilter)&&(!corr||(event.correlationId||'').toLocaleLowerCase('pt-BR').includes(corr))&&(!term||[event.action,event.route,event.errorMessage,event.errorCode,event.storeName,event.correlationId].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(term)))},[periodEvents,eventQuery,eventResultFilter,eventStoreFilter,correlationFilter]);
  const allFailures=useMemo(()=>filteredEvents.filter((event)=>event.result==='error'),[filteredEvents]);
  const allAudits=useMemo(()=>filteredEvents.filter((event)=>event.kind==='audit'&&event.result==='success'),[filteredEvents]);
  const failuresPagination=useMemo(()=>paginateItems(allFailures,failurePage,DIAGNOSTIC_PAGE_SIZE),[allFailures,failurePage]);
  const auditsPagination=useMemo(()=>paginateItems(allAudits,auditPage,DIAGNOSTIC_PAGE_SIZE),[allAudits,auditPage]);
  const recurringFailures=useMemo(()=>buildRecurringFailures(filteredEvents),[filteredEvents]);
  const unfinished=useMemo(()=>{const terminal=new Set(events.filter((event)=>event.correlationId&&['success','error'].includes(event.result)).map((event)=>event.correlationId));const threshold=Date.now()-15_000;return filteredEvents.filter((event)=>event.result==='started'&&event.correlationId&&!terminal.has(event.correlationId)&&new Date(event.createdAt).getTime()<threshold).slice(0,20)},[filteredEvents,events]);
  const eventSummary=useMemo(()=>{const operations=new Map<string,{started:number;success:number;error:number;durations:number[]}>();for(const event of filteredEvents){const row=operations.get(event.action)||{started:0,success:0,error:0,durations:[]};if(event.result==='started')row.started++;if(event.result==='success')row.success++;if(event.result==='error')row.error++;if(event.durationMs!=null&&Number.isFinite(event.durationMs))row.durations.push(event.durationMs);operations.set(event.action,row)}return [...operations.entries()].map(([action,row])=>({action,...row,average:row.durations.length?row.durations.reduce((sum,value)=>sum+value,0)/row.durations.length:null})).sort((a,b)=>b.error-a.error||(b.average||0)-(a.average||0))},[filteredEvents]);

  const pendingReadinessCount = useMemo(() => readiness ? readiness.filter(item => !item.ready).length : 0, [readiness]);
  const [readinessOpen, setReadinessOpen] = useState(false);
  useEffect(() => { if (pendingReadinessCount > 0) setReadinessOpen(true); }, [pendingReadinessCount]);

  return <>
    <SmoothCollapse
      className="operational-details"
      variant="bare"
      open={readinessOpen}
      onOpenChange={setReadinessOpen}
      title={<><span>Recursos e dependências por ramo</span>{readiness ? (pendingReadinessCount > 0 ? ` · ${pendingReadinessCount} pendente(s) no banco` : ' · Tudo pronto') : ''}</>}
    >
      <div className="admin-card"><p>Verificação das dependências no banco. A presença aqui não confirma serviço externo, credenciais ou uma compra real.</p>{readinessError&&<p role="alert">{readinessError}</p>}{readiness?.map(item=><p key={item.code}><strong>{item.label}</strong> · {item.ready?'Estrutura disponível':'Implantação pendente'}</p>)}</div>
    </SmoothCollapse>
    <div className="admin-page-title"><div><span className="eyebrow">DIAGNÓSTICO VENDEWEB</span><h1>Saúde e interações da plataforma</h1><InfoHint label="Sobre Saúde e interações da plataforma">Banco, Edge Functions, Turnstile e o histórico técnico das ações importantes.</InfoHint></div><button type="button" className="secondary-button" onClick={()=>void run()} disabled={loading}><RefreshCw size={17}/>{loading?'Validando...':'Executar novamente'}</button></div>
    <IncidentCenter />
    <section className="admin-card"><h2>Teste de conexão com Gemini</h2><p>Envia uma mensagem fixa de teste ao provedor, sem dados de clientes. A solicitação pode consumir a cota configurada.</p><button type="button" className="secondary-button" disabled={aiTesting} onClick={()=>void testAI()}>{aiTesting?'Testando…':'Testar conexão com Gemini'}</button>{aiResult&&<p role="status">Conexão confirmada. {aiResult}</p>}{aiError&&<p role="alert">{aiError}</p>}</section>
    {error&&<section className="admin-card diagnostic-error"><TriangleAlert size={22}/><div><strong>Falha no diagnóstico do banco</strong><p>{error}</p><small>Confirme as migrations e se a sessão do Master está em AAL2.</small></div></section>}
    <section className={`admin-card edge-function-status ${functionHealth?.ok?'ok':'error'}`}><CloudCog size={24}/><div><span className="eyebrow">CRIAÇÃO AUTOMÁTICA DE LOJAS</span><h2>food-platform-create-store</h2>{functionHealth?.ok?<p><strong>Publicada e respondendo.</strong> Versão {functionHealth.version}.</p>:<><p><strong>Indisponível.</strong> {functionError||'A função não respondeu.'}</p><div className="diagnostic-command"><code>npx supabase@2.116.0 functions deploy food-platform-create-store --project-ref SEU_PROJECT_REF</code></div></>}</div></section>
    <section className={`admin-card edge-function-status ${checkoutReady?'ok':'error'}`}><ShieldCheck size={24}/><div><span className="eyebrow">CHECKOUT PÚBLICO</span><h2>food-public-checkout + Turnstile</h2>{checkoutHealth?.ok?<p><strong>Função publicada.</strong> Versão {checkoutHealth.version}. Turnstile: {checkoutHealth.turnstileConfigured?'configurado':'não configurado'} · obrigatório: {checkoutHealth.turnstileRequired?'sim':'não'} · origem atual: {checkoutHealth.originAllowed===false?'não autorizada':'autorizada'}.</p>:<p><strong>Indisponível.</strong> {checkoutError||'A função não respondeu.'}</p>}{!checkoutReady&&<div className="diagnostic-help-block"><strong>Wrangler não publica Edge Functions do Supabase.</strong><small>Configure TURNSTILE_SECRET_KEY, TURNSTILE_REQUIRED=true e PUBLIC_APP_ORIGINS={productionOrigin}. Depois publique novamente a função.</small><div className="diagnostic-command"><code>npx supabase@2.116.0 functions deploy food-public-checkout --project-ref SEU_PROJECT_REF --no-verify-jwt</code></div></div>}</div></section>

    {result&&<><section className="admin-card diagnostic-summary"><div className="diagnostic-version"><ShieldCheck size={23}/><div><span className="eyebrow">BANCO CONECTADO</span><strong>Frontend {packageJson.version} · Banco {result.version}</strong></div></div><div className="diagnostic-badges"><span><Store size={16}/>{result.storesOnline} online</span><span><Database size={16}/>{result.orders} pedidos</span>{result.demoEnabled===false?<span>Demo desabilitada</span>:result.demoDurationDays&&<span>{result.demoDurationDays} dias de teste</span>}</div></section><div className="diagnostic-grid">{checks.map((item)=><article className="admin-card diagnostic-check" key={item.label}><span className={item.ok?'diagnostic-ok':'diagnostic-fail'}>{item.ok?<CheckCircle2 size={18}/>:<TriangleAlert size={18}/>}</span><div><small>{item.label}</small><strong>{item.value}</strong></div></article>)}</div></>}

    <section className="admin-card interaction-diagnostics-r69"><div className="admin-card__header"><div><span className="eyebrow">INTERAÇÕES</span><h2>Falhas e ações críticas recentes</h2><InfoHint label="Sobre Falhas e ações críticas recentes">Filtre por loja, resultado, ação ou rota. A duração aparece quando há início e conclusão registrados.</InfoHint></div><Activity size={22}/></div>
      {!eventsError&&<><div className="master-event-filters"><label>Período<select value={eventPeriod} onChange={event=>{setEventPeriod(event.target.value as DiagnosticPeriod);setFailurePage(1);setAuditPage(1);}}><option value="all">Todo recorte (até 300)</option><option value="24h">Últimas 24h</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option></select></label><label>Loja<select value={eventStoreFilter} onChange={event=>{setEventStoreFilter(event.target.value);setFailurePage(1);setAuditPage(1);}}><option value="all">Todas as lojas</option>{eventStores.map(store=><option key={store} value={store}>{store}</option>)}</select></label><label>Resultado<select value={eventResultFilter} onChange={event=>{setEventResultFilter(event.target.value);setFailurePage(1);setAuditPage(1);}}><option value="all">Todos</option><option value="error">Falhas</option><option value="started">Iniciadas</option><option value="success">Concluídas</option><option value="warning">Avisos</option></select></label><label className="master-event-search">Buscar ação, rota, erro ou correlação<input value={eventQuery} onChange={event=>{setEventQuery(event.target.value);setFailurePage(1);setAuditPage(1);}} placeholder="Ex.: senha, pedido, /lojas"/></label>{correlationFilter&&<button type="button" className="secondary-button compact-button" onClick={()=>{setCorrelationFilter('');setFailurePage(1);setAuditPage(1);}}>Limpar correlação ({correlationFilter.slice(0,8)}…)</button>}<span aria-live="polite">{filteredEvents.length} de {events.length} eventos</span></div><div className="master-event-summary">{[{label:'Falhas',value:allFailures.length},{label:'Padrões recorrentes',value:recurringFailures.filter(item=>item.count>1).length},{label:'Concluídas',value:filteredEvents.filter(event=>event.result==='success').length},{label:'Ações identificadas',value:eventSummary.length}].map(item=><article key={item.label}><small>{item.label}</small><strong>{numberLabel(item.value)}</strong></article>)}</div>{recurringFailures.length>0&&<div className="master-event-action-table"><h3>Recorrência de falhas</h3><table><thead><tr><th>Ação</th><th>Erro</th><th>Ocorrências</th><th>Lojas</th><th>Última ocorrência</th><th>Filtro</th></tr></thead><tbody>{recurringFailures.slice(0,8).map(item=><tr key={item.signature}><th scope="row">{actionLabel(item.action)}</th><td>{item.errorMessage||item.errorCode||'Sem detalhe'}</td><td>{item.count}</td><td>{item.affectedStores}</td><td>{dateTime(item.lastSeenAt)}</td><td><button type="button" className="secondary-button compact-button" onClick={()=>{setEventResultFilter('error');setEventQuery(item.errorCode||item.errorMessage||item.action);setFailurePage(1);}}>Filtrar</button></td></tr>)}</tbody></table></div>}<div className="master-event-action-table"><table><thead><tr><th>Ação</th><th>Loja</th><th>Inícios</th><th>Concluídas</th><th>Falhas</th><th>Duração média</th></tr></thead><tbody>{eventSummary.slice(0,12).map(row=><tr key={row.action}><th scope="row">{actionLabel(row.action)}</th><td>{eventStoreFilter==='all'?'Várias / conforme filtro':eventStoreFilter}</td><td>{row.started}</td><td>{row.success}</td><td>{row.error}</td><td>{row.average==null?'—':row.average<1000?`${Math.round(row.average)} ms`:`${(row.average/1000).toFixed(1)} s`}</td></tr>)}</tbody></table>{!eventSummary.length&&<p className="analytics-empty">Nenhum evento corresponde aos filtros.</p>}</div></>}
      {eventsError?<div className="diagnostic-error-inline-r69"><TriangleAlert size={18}/><span>{eventLogMigrationMissing?'Integração de interações ainda não habilitada no banco. Execute SUPABASE_INTERACOES_V054.sql no SQL Editor do Supabase e depois VALIDAR_INTERACOES_V054.sql.':eventsError}</span></div>:<div className="interaction-diagnostics-grid-r69">
        <div><h3>Falhas recentes <b>{failuresPagination.total}</b></h3>{failuresPagination.items.length?<><div className="interaction-event-list-r69">{failuresPagination.items.map((event)=><article key={event.id}><span className="is-error"><TriangleAlert size={16}/></span><div><strong>{actionLabel(event.action)}</strong><small>{event.storeName||'Plataforma'} · {event.route||'sem rota'} · {dateTime(event.createdAt)}</small>{event.errorMessage&&<p>{event.errorMessage}</p>}{event.correlationId&&<button type="button" className="secondary-button compact-button" onClick={()=>{setCorrelationFilter(event.correlationId||'');setFailurePage(1);setAuditPage(1);}}>Correlação {event.correlationId.slice(0,8)}</button>}</div><em>{event.appVersion||'—'}</em></article>)}</div>{failuresPagination.pageCount>1&&<div className="master-store-pagination"><span>Página {failuresPagination.page} de {failuresPagination.pageCount}</span><div><button type="button" className="secondary-button compact-button" disabled={failuresPagination.page<=1} onClick={()=>setFailurePage(p=>Math.max(1,p-1))}>Anterior</button><button type="button" className="secondary-button compact-button" disabled={failuresPagination.page>=failuresPagination.pageCount} onClick={()=>setFailurePage(p=>Math.min(failuresPagination.pageCount,p+1))}>Próxima</button></div></div>}</>:<p className="analytics-empty">Nenhuma falha registrada no recorte consultado.</p>}</div>
        <div><h3>Interações sem conclusão <b>{unfinished.length}</b></h3>{unfinished.length?<div className="interaction-event-list-r69">{unfinished.map((event)=><article key={event.id}><span className="is-warning"><Activity size={16}/></span><div><strong>{actionLabel(event.action)}</strong><small>{event.storeName||'Plataforma'} · iniciou em {dateTime(event.createdAt)}</small><p>Foi registrado o início, mas nenhum sucesso/erro correspondente apareceu.</p>{event.correlationId&&<button type="button" className="secondary-button compact-button" onClick={()=>{setCorrelationFilter(event.correlationId||'');setFailurePage(1);setAuditPage(1);}}>Correlação {event.correlationId.slice(0,8)}</button>}</div></article>)}</div>:<p className="analytics-empty">Nenhuma interação aparentemente travada no recorte consultado.</p>}</div>
        <div className="full"><h3>Auditoria crítica <b>{auditsPagination.total}</b></h3>{auditsPagination.items.length?<><div className="interaction-event-list-r69 compact">{auditsPagination.items.map((event)=><article key={event.id}><span className="is-success"><CheckCircle2 size={16}/></span><div><strong>{actionLabel(event.action)}</strong><small>{event.storeName||'Plataforma'} · {dateTime(event.createdAt)}</small></div><em>{event.appVersion||'—'}</em></article>)}</div>{auditsPagination.pageCount>1&&<div className="master-store-pagination"><span>Página {auditsPagination.page} de {auditsPagination.pageCount}</span><div><button type="button" className="secondary-button compact-button" disabled={auditsPagination.page<=1} onClick={()=>setAuditPage(p=>Math.max(1,p-1))}>Anterior</button><button type="button" className="secondary-button compact-button" disabled={auditsPagination.page>=auditsPagination.pageCount} onClick={()=>setAuditPage(p=>Math.min(auditsPagination.pageCount,p+1))}>Próxima</button></div></div>}</>:<p className="analytics-empty">As próximas confirmações/negações e alterações críticas aparecerão aqui.</p>}</div>
      </div>}
    </section>
    <section className="admin-card master-guidance"><span className="eyebrow">ESTABILIZAÇÃO</span><h2>Quando um botão “não fizer nada”</h2><InfoHint label="Sobre Quando um botão “não fizer nada”">Abra esta tela e procure em Interações sem conclusão ou Falhas recentes. Erros de consultas e gravações REST das telas administrativas também são capturados, mesmo quando a tela já mostra um aviso. Repetições idênticas são limitadas a uma a cada 30 segundos; os totais representam registros, não todas as tentativas.</InfoHint></section>
  </>;
}


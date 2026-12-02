import SalesNextSteps from '../workbench/SalesNextSteps';
import {useState,useRef,useEffect} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,Box,Boxes,ClipboardList,Clock3,Layers3,RefreshCw,Wallet,FileCheck2,Printer,ChevronRight,ExternalLink} from 'lucide-react';
import {useStore} from '../contexts/StoreContext';
import {moduleIsActive,type BusinessStatus} from '../platform/api';
import {dashboardApi,type DashboardMetrics} from '../services/dashboardApi';
import {printingApi} from '../modules/printing3d';
import {modulesApi} from '../modules/api';
import PrintCalculator from '../modules/components/PrintCalculator';
import PrintingWorkspace from '../modules/components/PrintingWorkspace';
import CustomPanel from '../modules/components/CustomPanel';
import PrintingCatalog from './PrintingCatalog';
import PrintingCapacity from './PrintingCapacity';
import PrintingEventKits from './PrintingEventKits';
import PrintingOrders from './PrintingOrders';
import PrintingFinance from './PrintingFinance';
import PrintingMaterials from './PrintingMaterials';
import {usePrintingOfficeData} from './usePrintingOfficeData';
import {printingSections,type PrintingSection} from './officeModel';
import {currency} from '../utils/format';
import {publicStorefrontPath} from '../utils/storefrontRoute';
import '../modules/modules.css';
import './printing-office.css';

export default function PrintingOffice({section,business}:{section:PrintingSection;business:BusinessStatus}){
 const {settings,orders,products,reloadAdmin,loading:storeLoading,error:storeError}=useStore();
 const enabled=moduleIsActive(business,'custom'),needsProduction=!['catalog','orders'].includes(section);
 const office=usePrintingOfficeData(settings.id,enabled&&needsProduction&&Boolean(settings.id)),meta=printingSections[section];
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);const lock=useRef(false),attempt=useRef<{fingerprint:string;key:string}|undefined>(undefined);
 const [metricRevision,setMetricRevision]=useState(0);
 const [productionRevision,setProductionRevision]=useState(0);
 const [metrics,setMetrics]=useState<DashboardMetrics>(),[metricError,setMetricError]=useState('');
 useEffect(()=>{if(section!=='overview'||!settings.id)return;let active=true;void dashboardApi.getMetrics(settings.id).then(m=>{if(active)setMetrics(m);}).catch(e=>{if(active)setMetricError((e as Error).message);});return()=>{active=false;};},[section,settings.id,metricRevision]);
 const command=async(action:string,payload:unknown,print=false)=>{
  if(lock.current)return false;lock.current=true;setBusy(true);setError('');setNotice('');
  const fingerprint=JSON.stringify({action,payload});if(attempt.current?.fingerprint!==fingerprint)attempt.current={fingerprint,key:crypto.randomUUID()};
  try{if(print)await printingApi.command(settings.id,action,payload,attempt.current.key);else await modulesApi.command(settings.id,action,payload);attempt.current=undefined;setNotice('Alteração confirmada para esta loja.');await office.reload();return true;}catch(e){setError((e as Error).message);return false;}finally{lock.current=false;setBusy(false);}
 };
 const active=office.snapshot?.jobs.filter(j=>j.status==='waiting'||j.status==='printing');
 const waitingQuotes=office.projects?.requests.filter(r=>['quote','artwork_whatsapp'].includes(r.status));
 const requiresModule=['quotes','production','materials','costs'].includes(section);
 return <div className={'p3-office p3-office-'+section} data-printing-office={section}><header className="p3-page-heading"><div><div className="p3-breadcrumb"><Box size={16}/><span>Impressão 3D</span><ChevronRight size={14}/><span>{meta.label}</span></div><h1>{meta.title}</h1><p>{meta.description}</p></div>{!['orders','finance'].includes(section)&&<button className="secondary-button" disabled={office.loading} onClick={()=>{setMetricRevision(v=>v+1);void Promise.all([office.reload(),reloadAdmin({silent:true,force:true})]).catch(e=>setError((e as Error).message));}}><RefreshCw size={16}/>Atualizar oficina</button>}</header>

 {storeError&&<p role="alert" className="p3-error">{storeError}</p>}{error&&<p role="alert" className="p3-error">{error}</p>}{notice&&<p role="status" className="p3-success">{notice}</p>}
 {office.errors.length>0&&<div className="p3-error" role="alert"><strong>Parte da oficina não pôde ser carregada.</strong>{office.errors.map(e=><p key={e}>{e}</p>)}<button className="secondary-button" onClick={()=>void office.reload()}>Tentar carregar novamente</button></div>}
 {requiresModule&&!enabled?<div className="p3-empty"><Printer/><h2>Habilite a operação de impressão 3D</h2><p>O catálogo e os pedidos estão disponíveis. Produção, filamentos e projetos precisam do módulo Personalizados e 3D liberado para esta loja.</p><Link className="primary-button" to="/admin/negocio">Ver recursos da loja</Link></div>:<>
 {section==='overview'&&<><SalesNextSteps business={business}/><section className="p3-start"><div><span className="p3-eyebrow">COMECE POR AQUI</span><h2>Qual é o próximo passo da sua oficina?</h2><p>Responda quem pediu um projeto, prepare os próximos lotes e acompanhe as entregas.</p><div className="p3-row"><Link className="primary-button" to={printingSections.quotes.path}><FileCheck2 size={18}/>Revisar projetos</Link><Link className="secondary-button" to={printingSections.production.path}><Printer size={18}/>Abrir fila de impressão</Link></div></div><div className="p3-flow" aria-label="Fluxo de trabalho"><span><ClipboardList/>Orçar</span><ArrowRight/><span><Printer/>Produzir</span><ArrowRight/><span><Boxes/>Entregar</span></div></section>
 <section aria-label="Pendências da oficina"><div className="p3-metrics">{[{icon:ClipboardList,label:'Projetos para responder',value:waitingQuotes?.length,path:printingSections.quotes.path,caption:'Ideias e orçamentos em revisão',tone:'violet'},{icon:Printer,label:'Lotes na fila',value:active?.length,path:printingSections.production.path,caption:'Aguardando ou em impressão',tone:'neutral'},{icon:Wallet,label:'Recebido hoje',value:metrics?currency.format(metrics.receivedToday):undefined,path:printingSections.finance.path,caption:metricError?'Falha na consulta do caixa':'Pedidos recebidos · horário da loja',tone:'green'},{icon:Boxes,label:'Prontos para entregar',value:orders.filter(o=>o.status==='ready').length,path:printingSections.orders.path,caption:'Na lista de pedidos carregados',tone:'amber'}].map(({icon:Icon,label,value,path,caption,tone})=><Link className={'p3-metric '+tone} to={path} key={label}><Icon size={21}/><span>{label}</span><strong>{value??'—'}</strong><small>{caption}</small></Link>)}</div>
 <div className="p3-two-columns"><section className="p3-panel"><div className="p3-section-heading"><div><span className="p3-eyebrow">ATENDIMENTO</span><h2>Projetos aguardando sua atenção</h2></div><Link to={printingSections.quotes.path}>Ver todos <ArrowRight size={15}/></Link></div>{waitingQuotes?.slice(0,2).map(r=><Link className="p3-task" to={printingSections.quotes.path} key={r.id}><span className="p3-task-icon"><ClipboardList size={19}/></span><div><strong>{r.customer_name}</strong><p>{r.notes||r.print_plan?.description||r.quantity+' peças · '+(r.material||'material a definir')}</p><small>{new Date(r.due_at).toLocaleDateString('pt-BR')} · {r.final_cents==null?'Precisa de orçamento':'Valor definido, aguardando revisão'}</small></div><ChevronRight size={18}/></Link>)}{!waitingQuotes?.length&&<div className="p3-empty"><FileCheck2/><p>{office.loading?'Carregando projetos…':office.projects?'Nenhum projeto aguardando resposta.':'Consulte Orçamentos para verificar a disponibilidade.'}</p></div>}</section>
 <section className="p3-panel"><div className="p3-section-heading"><div><span className="p3-eyebrow">BANCADA</span><h2>Próximas impressões</h2></div><Link to={printingSections.production.path}>Abrir fila <ArrowRight size={15}/></Link></div>{active?.slice(0,2).map(j=><Link className="p3-task" to={printingSections.production.path} key={j.id}><span className="p3-task-icon"><Printer size={19}/></span><div><strong>{j.description}</strong><p>{j.quantity} peças · {j.status==='printing'?'Em impressão':'Aguardando preparação'}</p><small>{j.classification==='private'?'Uso próprio':j.request_id?'Projeto personalizado':'Lote de catálogo / avulso'}</small></div><ChevronRight size={18}/></Link>)}{!active?.length&&<div className="p3-empty"><Printer/><p>{office.loading?'Carregando lotes…':office.snapshot?'Nenhum lote ativo. Prepare sua próxima impressão.':'Abra a fila para conferir os lotes.'}</p></div>}</section></div>
 </section><details className="p3-overview-details"><summary>Mais ferramentas da oficina</summary><div className="p3-quick-grid">{[{icon:Layers3,title:'Conferir filamentos',text:'Saldo e material necessário para os próximos lotes.',path:printingSections.materials.path},{icon:Box,title:'Organizar catálogo',text:products.length+' peças cadastradas. Confira fotos, preço e prazo.',path:printingSections.catalog.path},{icon:Wallet,title:'Revisar preços',text:'Ajuste material, hora de máquina e margem da loja.',path:printingSections.costs.path}].map(({icon:Icon,title,text,path})=><Link className="p3-panel" to={path} key={title}><Icon size={25}/><h2>{title}</h2><p>{text}</p><span>Abrir área <ArrowRight size={15}/></span></Link>)}</div></details></>}
 {section==='catalog'&&!storeError&&(storeLoading?<p role="status">Carregando catálogo…</p>:<PrintingCatalog/>)}
 {section==='orders'&&!storeError&&(storeLoading?<p role="status">Carregando pedidos…</p>:<PrintingOrders/>)}
 {section==='finance'&&<PrintingFinance jobs={office.snapshot?.jobs}/>}
 {enabled&&office.loading&&requiresModule&&!office.snapshot&&<p role="status">Carregando os dados da sua oficina…</p>}
 {section==='costs'&&office.snapshot&&<div className="p3-two-columns p3-cost-layout"><div className="food-modules"><PrintCalculator applyLabel="Conferir preço sugerido" key={settings.id} allowImport items={office.snapshot.items} extended initialCosts={office.snapshot.costDefaults} urgencyBps={office.projects?.settings.urgency_bps||0} onSaveDefaults={office.snapshot.workflowAvailable?costs=>command('cost_defaults',{costs},true):undefined} onApply={(_,price)=>setNotice('Preço sugerido por unidade: '+currency.format(price/100)+'. Abra um orçamento para aplicar o valor ao projeto.')}/></div><aside className="p3-panel"><span className="p3-eyebrow">SEU PREÇO, COM CRITÉRIO</span><h2>Do custo à proposta</h2><ol className="p3-instructions"><li>Importe peso e tempo do arquivo fatiado, incluindo suportes e purga.</li><li>Confira o custo do filamento e da hora de máquina.</li><li>Inclua acabamento, embalagem e taxas.</li><li>Revise o resultado e defina o preço com o cliente.</li></ol><p>Os padrões salvos pertencem somente a esta loja. A revisão manual continua sendo o caminho recomendado.</p><Link className="secondary-button" to={printingSections.quotes.path}>Preparar orçamento <ArrowRight size={16}/></Link></aside></div>}
 {section==='quotes'&&office.projects&&office.snapshot&&<div className="food-modules p3-project-workspace"><CustomPanel printingOffice errorMessage={error} requests={office.projects.requests} files={office.projects.files} command={(a,d)=>command(a,d)} busy={busy} urgencyBps={office.projects.settings.urgency_bps} reload={office.reload} onError={setError} printTools={{items:office.snapshot.items,orders:office.snapshot.orders,extendedCosts:office.snapshot.workflowAvailable,costDefaults:office.snapshot.costDefaults,saveDefaults:office.snapshot.workflowAvailable?costs=>command('cost_defaults',{costs},true):undefined,save:d=>command('quote_save',d,true)}}/></div>}
 {section==='production'&&<PrintingEventKits store={settings.id} onCreated={()=>{setProductionRevision(v=>v+1);void office.reload()}}/>}
 {section==='production'&&office.snapshot&&<PrintingCapacity store={settings.id} jobs={office.snapshot.jobs}/>}
 {section==='production'&&office.projects&&<div className="food-modules"><PrintingWorkspace key={productionRevision} view="production" store={settings.id} requests={office.projects.requests} files={office.projects.files} command={(a,d)=>command(a,d)} busy={busy} urgencyBps={office.projects.settings.urgency_bps} reload={office.reload} onError={setError}/></div>}
 {section==='materials'&&office.snapshot&&<PrintingMaterials store={settings.id} data={office.snapshot} reload={office.reload}><div className="food-modules"><PrintingWorkspace view="purchases" store={settings.id} requests={office.projects?.requests||[]} files={office.projects?.files||[]} command={(a,d)=>command(a,d)} busy={busy} urgencyBps={0} reload={office.reload} onError={setError}/></div></PrintingMaterials>}
 </>}
 <footer className="p3-office-footer"><span>{settings.name} · Oficina de impressão 3D</span><a href={publicStorefrontPath(settings.slug)} target="_blank" rel="noreferrer">Ver catálogo online <ExternalLink size={14}/></a></footer>
 </div>;
}



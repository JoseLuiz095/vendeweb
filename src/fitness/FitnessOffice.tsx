import { FitnessPremiumShell, FitnessPremiumHero, FitnessContextHelp } from './FitnessPremium';
import { FitnessReviewQueue } from './FitnessReviewQueue';
import FitnessAttention from './FitnessAttention';
import { fitnessSlotDay } from './uxNavigation';
import { useEffect,useState,useRef } from 'react';
import { AnimatedReveal, SmoothCollapse } from '../components/ui/MotionPrimitives';
import { Link,useNavigate,useSearchParams } from 'react-router-dom';
import { CalendarDays,UserPlus,Search,MessageCircle,Check,ChevronRight,ClipboardCheck,ReceiptText,Salad,Users,Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useStore } from '../contexts/StoreContext';
import { businessApi,moduleIsActive,type BusinessStatus } from '../platform/api';
import { planHasFeature } from '../utils/plan';
import FitnessAdminPage from '../platform/FitnessAdminPage';
import { FitnessWorkouts } from '../platform/FitnessWorkouts';
import { FitnessNutrition } from '../platform/FitnessNutrition';
import { FitnessOffersAdmin } from '../platform/FitnessOffersAdmin';
import { FitnessProfessionalFollowup } from '../platform/FitnessFollowup';
import { useFitnessOffice } from './useFitnessOffice';
import { officePaths,officeTitles,type OfficeArea } from './officeModel';
import { day,OfficeHeading,OfficeLink,OfficeEmpty,OfficeError } from './OfficePrimitives';
import { FitnessOfficeContracts } from './FitnessOfficeContracts';
import { FitnessOfficeFinance } from './FitnessOfficeFinance';
import { FitnessOfficePeople } from './FitnessOfficePeople';
import { FitnessNutritionDocuments } from './FitnessNutritionDocuments';
import { FitnessQuickCommand } from './FitnessQuickCommand';
import { FitnessPartnerHub } from './FitnessPartnerHub';
import { FitnessQuickSaleModal } from './FitnessQuickSaleModal';
import { fitnessPartnerComboApi, type FitnessPartnerLink } from '../services/fitnessPartnerComboApi';
import { evaluateFitnessGoLiveChecklist } from './workoutQuickPresets';
import './fitness-office.css';
import './fitness-didactic-mobile.css';
import RoutineWorkspace from '../workbench/RoutineWorkspace';
import WorkspaceTour from '../workbench/WorkspaceTour';
import {PwaAccessCard} from '../components/PwaAccessCard';
import {FitnessSecondFactor} from './FitnessSecondFactor';

export default function FitnessOffice({business,area}:{business:BusinessStatus;area:OfficeArea}){
 const {membership,user}=useAuth();const {settings,planUsage}=useStore();const store=membership!.storeId;const [params]=useSearchParams();const navigate=useNavigate();
 const {data,loading,ready,errors,reload,commercial}=useFitnessOffice(store,user!.id,membership!.role,business);
 const [visited,setVisited]=useState<OfficeArea[]>([area]);
 const [quickSaleOpen,setQuickSaleOpen]=useState(false);
 const [quickSaleClientId,setQuickSaleClientId]=useState('');
 const [partnerLink,setPartnerLink]=useState<FitnessPartnerLink|null>(null);
 useEffect(()=>{setVisited(current=>current.includes(area)?current:[...current,area]);},[area]);
 useEffect(()=>{if(!commercial)return;let alive=true;void fitnessPartnerComboApi.listPartnerLinks(store).then(res=>{if(alive)setPartnerLink(res.items.find(l=>l.store_id===store&&l.active)||null);}).catch(()=>{if(alive)setPartnerLink(null);});return()=>{alive=false;};},[store,commercial]);
 const training=moduleIsActive(business,'training'),nutrition=moduleIsActive(business,'nutrition'),appointments=moduleIsActive(business,'appointments'),clientsEnabled=moduleIsActive(business,'clients');
 const canFinance=commercial&&planHasFeature(planUsage.plan,'finance');
 const allowed=(part:OfficeArea)=>part==='finance'?canFinance:part==='contracts'||part==='store'||part==='partners'?commercial:part==='training'?training:part==='people'?clientsEnabled:part==='agenda'?appointments:true;
 const [finishing,setFinishing]=useState('');
 const [attendanceNotice,setAttendanceNotice]=useState('');
 const [clock,setClock]=useState(()=>Date.now());
 useEffect(()=>{
   if(area!=='today'||!appointments)return;
   setClock(Date.now());
   const timer=window.setInterval(()=>setClock(Date.now()),60000);
   return ()=>window.clearInterval(timer);
 },[area,appointments]);
 const ended=(data.agenda?.appointments||[]).filter(a=>
   a.status==='confirmed' && Date.parse(a.ends_at)<=clock && fitnessSlotDay(a.starts_at)===fitnessSlotDay(new Date(clock).toISOString()));
 async function finishVisit(id:string){
   if(finishing||!appointments||settings.id!==store||!ended.some(a=>a.id===id))return;
   setFinishing(id);setAttendanceNotice('');
   try{
     await businessApi.operate(store,'appointments.complete',{id});
     setAttendanceNotice('Atendimento concluído na agenda. Confira pacote e recebimento separadamente.');
     await reload();
   }catch{setAttendanceNotice('Confira a situação na agenda antes de repetir a operação.');}
   finally{setFinishing('');}
 }
 const [absenceDays,setAbsenceDays]=useState(14);
 const lastVisit=new Map<string,number>();
 const futureVisits=new Set<string>();
 const now=clock;
 for(const a of data.agenda?.appointments||[]){
   if(!a.client_id)continue;
   const date=Date.parse(a.starts_at);
   if(a.status==='completed'&&date<=now)lastVisit.set(a.client_id,Math.max(lastVisit.get(a.client_id)||0,date));
   if(['scheduled','confirmed'].includes(a.status)&&date>=now)futureVisits.add(a.client_id);
 }
 const followUp=data.clients.filter(c=>c.active!==false&&lastVisit.has(c.id)&&!futureVisits.has(c.id)&&now-lastVisit.get(c.id)!>=absenceDays*86400000)
   .sort((a,b)=>lastVisit.get(a.id)!-lastVisit.get(b.id)!);
 const upcoming=(data.agenda?.appointments||[]).filter(a=>!['completed','cancelled'].includes(a.status)&&Date.parse(a.starts_at)>=clock).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 const pending=data.orders.filter(o=>o.state==='pending'),deliveries=data.orders.filter(o=>o.state==='paid'&&o.fulfillment_state!=='delivered');
 const trainingAction=useRef('');if(area==='training')trainingAction.current=params.get('action')||'';
 const trainingWorkout=useRef('');if(area==='training')trainingWorkout.current=params.get('ficha')||'';
 const contexts=useRef<Partial<Record<OfficeArea,string>>>({});const requestedClient=params.get('person');if(area==='training'||area==='nutrition'||requestedClient)contexts.current[area]=requestedClient||undefined;
 const checklist=evaluateFitnessGoLiveChecklist({
  hasPix:Boolean(settings.pixKey?.trim()||settings.pixCopyPaste?.trim()),
  hasWhatsapp:Boolean(settings.whatsapp?.trim()),
  windowsCount:(data.agenda?.windows||[]).filter(w=>w.active).length,
  approvedWorkoutsCount:data.workouts.filter(w=>w.status==='approved').length,
  studentsCount:data.clients.filter(c=>c.active!==false).length,
 });
 const pageContent=(part:OfficeArea)=>{
  if(!allowed(part))return <section className="fo-panel"><OfficeEmpty title="Área indisponível para este acesso">Confira o módulo, o plano contratado e as permissões da sua conta. Os registros existentes foram preservados.</OfficeEmpty></section>;
  if(part==='today')return <div className="fo-today">
   <OfficeHeading title="Tudo pronto para o próximo atendimento?" description="Agenda, entregas e pagamentos que precisam da sua atenção.">
    <div className="fo-actions">
     {clientsEnabled&&<Link className="primary-button" to={`${officePaths.people}?action=new`}><UserPlus size={18} aria-hidden="true"/>Cadastrar aluno</Link>}
     {appointments&&<OfficeLink area="agenda">Ver agenda</OfficeLink>}
     {commercial&&<Link className={clientsEnabled?'secondary-button':'primary-button'} to={`${officePaths.contracts}?sale=new`}>Registrar venda</Link>}
     {(clientsEnabled||training||commercial)&&<SmoothCollapse className="vw-density-details fo-more-actions" variant="bare" title="Mais ações">
      <div className="vw-density-details__body fo-actions">
       {clientsEnabled&&<Link className="secondary-button" to={`${officePaths.people}?action=search`}><Search size={18} aria-hidden="true"/>Buscar aluno</Link>}
       {training&&<Link className="secondary-button" to={`${officePaths.training}?action=new`}>Criar treino</Link>}
       {commercial&&<><button type="button" className="secondary-button" onClick={()=>setQuickSaleOpen(true)}><MessageCircle size={18} aria-hidden="true"/>Venda rápida (WhatsApp)</button><OfficeLink area="partners">Parceria e combos</OfficeLink></>}
      </div>
     </SmoothCollapse>}
     <WorkspaceTour scope={`fitness-today:${store}`} active={area==='today'} steps={[
   {target:'.fo-quick-trigger',title:'Busca rápida de aluno ou treino',description:'Toque aqui (ou aperte Ctrl+K no notebook) para achar um aluno, abrir uma ficha ou copiar o link do portal.'},
   {target:'.fo-actions',title:'Atalhos de 1 toque',description:'Cadastre um aluno, abra a agenda ou registre uma venda. Expanda Mais ações para ver os outros atalhos.'},
   {target:'.fo-attention',title:'Pendências do dia',description:'Confira pagamentos recebidos, entregas de fichas e a lista de alunos vinculados.'},
   {target:'.fo-columns',title:'Agenda e fichas em andamento',description:'Acompanhe os próximos horários e retome rascunhos sem procurar em menus.'},
  ]}/></div></OfficeHeading>
   <FitnessPremiumHero eyebrow="SUA PRÓXIMA AÇÃO" title={commercial&&!errors.orders&&pending.length?'Conferir pagamentos':commercial&&!errors.orders&&deliveries.length?'Acompanhar entregas':appointments&&!errors.agenda&&upcoming[0]?'Próximo atendimento':'Sua rotina está organizada'} description={commercial&&!errors.orders&&pending.length?'Confira o crédito recebido antes de liberar qualquer acesso.':commercial&&!errors.orders&&deliveries.length?'Revise o andamento dos serviços e fichas contratados.':appointments&&!errors.agenda&&upcoming[0]?day(upcoming[0].starts_at)+' · '+String(data.services.find(s=>s.id===upcoming[0].service_id)?.name||'Atendimento individual'):'Abra a área que precisa para continuar.'}>
    {commercial&&!errors.orders&&(pending.length>0||deliveries.length>0)?<Link className="primary-button" to={officePaths.contracts+(pending.length?'':'?queue=delivery')}>Abrir pendências</Link>:appointments?<OfficeLink area="agenda" primary>Abrir agenda do dia</OfficeLink>:clientsEnabled?<OfficeLink area="people" primary>Ver alunos</OfficeLink>:null}
   </FitnessPremiumHero>
   {(data.areas?.training||data.areas?.nutrition)&&<Link className="secondary-button" to={'/profissional?area-profissional=messages&loja-profissional='+encodeURIComponent(store)}>Conteúdo e notificações</Link>}
   <FitnessContextHelp actions={[
     ...(clientsEnabled?[{label:'Localizar ou cadastrar aluno',detail:'Central de pessoas',onClick:()=>navigate(officePaths.people+'?action=search')}]:[]),
     ...(training&&data.areas?.training?[{label:'Preparar ficha',detail:'Modelos e rascunhos',onClick:()=>navigate(officePaths.training+'?action=new')},{label:'Registrar avaliação física',detail:'Medidas e revisão',onClick:()=>navigate(officePaths.assessment)}]:[]),
     ...(appointments?[{label:'Abrir agenda',detail:'Horários e atendimentos',onClick:()=>navigate(officePaths.agenda)}]:[]),
     ...(commercial?[{label:'Registrar venda',detail:'Pagamento e entrega',onClick:()=>navigate(officePaths.contracts)}]:[]),
     ...((data.areas?.training||data.areas?.nutrition)?[{label:'Conteúdo e notificações',detail:'Calendário, posts, stories e avisos aos alunos',onClick:()=>navigate('/profissional?area-profissional=messages&loja-profissional='+encodeURIComponent(store))}]:[]),
     {label:'Assistente VendeWeb',detail:'Dúvidas gerais de uso e ferramentas de IA',onClick:()=>navigate('/admin/ia')}
   ]}/>
   <div className="fo-attention">{commercial&&<><Link to={officePaths.contracts}><ReceiptText aria-hidden="true"/><strong>{errors.orders?'Indisponível':pending.length}</strong><span>Pagamento para conferir<ChevronRight size={16}/></span></Link><Link to={`${officePaths.contracts}?queue=delivery`}><ClipboardCheck aria-hidden="true"/><strong>{errors.orders?'Indisponível':deliveries.length}</strong><span>Entrega para acompanhar<ChevronRight size={16}/></span></Link></>}<Link to={officePaths.people}><Users aria-hidden="true"/><strong>{errors.clients?'Indisponível':data.clients.filter(c=>c.active!==false).length}</strong><span>Pessoas consultadas<ChevronRight size={16}/></span></Link></div>
   {commercial&&!errors.orders&&[...pending,...deliveries].length>0&&<section className="fo-panel fo-stack"><h2>Resolva a próxima contratação</h2>{[...pending,...deliveries].slice(0,4).map(o=><article className="fitness-next-task" key={o.id}><h3>{o.student_name||'Aluno vinculado'} · {o.offer_name}</h3><p>{o.state==='pending'?'Confira o crédito no extrato antes de confirmar o recebimento.':o.fulfillment_state==='review_pending'?'Recebimento confirmado. Prepare e revise a entrega destinada a esta pessoa.':'Confira o agendamento e o andamento do atendimento.'}</p><Link className="primary-button" to={`${officePaths.contracts}?contract=${encodeURIComponent(o.id)}`}>{o.state==='pending'?'Conferir recebimento':o.fulfillment_state==='review_pending'?'Preparar entrega':'Acompanhar contratação'}</Link></article>)}</section>}
   {attendanceNotice && <p role="status">{attendanceNotice}</p>}
   {appointments && !errors.agenda && ended.length>0 && <section className="fo-panel">
    <h2>Conferir presenças de hoje</h2>
    <p>Conclua somente atendimentos realizados. Para faltas ou mudanças, abra a agenda.</p>
    {ended.map(a=><article className="fo-row" key={a.id}>
      <div><strong>{String(data.clients.find(c=>c.id===a.client_id)?.name||'Atendimento individual')}</strong>
      <small>{day(a.starts_at)} · {String(data.services.find(s=>s.id===a.service_id)?.name||'Serviço cadastrado')}</small></div>
      <button className="secondary-button" disabled={!!finishing} onClick={()=>void finishVisit(a.id)}>Concluir atendimento</button>
    </article>)}
   </section>}
   {ready&&clientsEnabled&&appointments&&!errors.agenda&&!errors.clients&&<SmoothCollapse className="fo-panel" variant="bare" title={`Retornos para revisar · ${followUp.length}`}>
     <p>Somente atendimentos concluídos na agenda carregada, sem próximo horário agendado ou confirmado. Confira pausas e solicitações antes de entrar em contato.</p>
     <label>Intervalo mínimo <select value={absenceDays} onChange={e=>setAbsenceDays(Number(e.target.value))}>{[7,14,21,30].map(d=><option value={d} key={d}>{d} dias</option>)}</select></label>
     {followUp.map(c=><p key={c.id}><strong>{String(c.name||'Aluno')}</strong> · última sessão em {new Date(lastVisit.get(c.id)!).toLocaleDateString('pt-BR')}</p>)}
     {!followUp.length&&<p>Nenhum retorno identificado nesse recorte.</p>}
     <Link to={officePaths.agenda}>Conferir agenda</Link>
   </SmoothCollapse>}
   <div className="fo-columns"><section className="fo-panel"><div className="fo-panel-heading"><h2 className="vw-inline-icon"><CalendarDays size={20} aria-hidden="true"/>Próximos atendimentos</h2><span className="fo-badge">Individual</span></div>{errors.agenda?<OfficeError message="Não foi possível consultar a agenda." retry={()=>void reload()}/>:!upcoming.length?<OfficeEmpty title="Nenhum próximo atendimento encontrado">Confira disponibilidade e serviços antes de oferecer um horário.</OfficeEmpty>:upcoming.slice(0,4).map(a=><article className="fo-row" key={a.id}><CalendarDays aria-hidden="true"/><div><strong>{String(data.clients.find(c=>c.id===a.client_id)?.name||'Atendimento individual')}</strong><small>{day(a.starts_at)} · {a.status==='confirmed'?'Confirmado':a.status==='scheduled'?'Agendado':'Solicitação'} · {String(data.services.find(s=>s.id===a.service_id)?.name||'Serviço cadastrado')}</small></div><Link className="secondary-button" to={`${officePaths.agenda}?dia=${fitnessSlotDay(a.starts_at)}`}>Abrir na agenda</Link></article>)}<Link className="fo-text-link" to={officePaths.agenda}>Ver agenda completa →</Link></section>
   <section className="fo-panel fo-stack"><h2>Continue de onde parou</h2>{data.areas?.training?<><div className="fo-note"><strong>{data.workouts.filter(w=>w.status==='draft').length} fichas em rascunho</strong><p>Revisão, aprovação e atribuição continuam separadas. A ficha anterior permanece no histórico.</p></div><OfficeLink area="training" primary>Preparar treino</OfficeLink></>:<p>O atendimento profissional aparece quando seu vínculo e as autorizações individuais estiverem disponíveis.</p>}<OfficeLink area="nutrition">Gerenciar fichas da nutricionista</OfficeLink>{commercial&&<OfficeLink area="partners">Parceria e combos com nutricionista</OfficeLink>}</section></div>
   {(data.areas?.training||data.areas?.nutrition)&&area==='today'&&<FitnessReviewQueue key={store} store={store}/>}
   {data.areas?.training&&!errors.authorized&&area==='today'&&<FitnessAttention key={store} store={store} students={data.authorized}/>}


   {commercial&&checklist.pendingCount>0&&<SmoothCollapse className="fo-panel fo-checklist" variant="bare" title={`Preparar loja para começar hoje · ${checklist.doneCount} de ${checklist.items.length} prontos`}><ul className="fo-checklist__list">{checklist.items.map(item=><li key={item.id} className={item.done?'is-done':''}><span>{item.done?<Check size={16} aria-hidden="true"/>:<ChevronRight size={16} aria-hidden="true"/>}{item.label}</span>{!item.done&&<Link className="secondary-button" to={item.to}>{item.actionLabel}</Link>}</li>)}</ul></SmoothCollapse>}</div>;
  if(part==='people')return <><OfficeHeading title="Pessoas e acompanhamentos" description="Uma pessoa, um espaço para o atendimento e a contratação."/><FitnessOfficePeople store={store} clients={data.clients} authorized={data.authorized} authorizationError={errors.authorized} linkedClients={data.linkedClients} areas={data.areas} orders={data.orders} ordersError={errors.orders} partnerLink={partnerLink} commercial={commercial} error={errors.clients} reload={reload} active={area===part} onOpenQuickSaleForClient={(cid)=>{setQuickSaleClientId(cid);setQuickSaleOpen(true);}}/></>;
  if(part==='partners')return <FitnessPartnerHub store={store} clients={data.clients} commercial={commercial} onOpenQuickSale={()=>setQuickSaleOpen(true)}/>;
  if(part==='training'){
   const client=contexts.current[part];
   const person=data.clients.find(item=>item.id===client);
   const authorized=data.authorized.find(item=>item.client_id===client&&item.purpose==='training');
   return <><OfficeHeading title="Treinos e modelos" description="Monte por aluno, organize os dias e revise antes de atribuir."/>{data.areas?.training?<FitnessWorkouts key={`training:${client||''}`} store={store} professional contextClient={client} startNew={trainingAction.current==='new'} focusedWorkout={trainingWorkout.current} linked={authorized||data.linkedClients?.some(item=>item.client_id===client)?true:data.linkedClients?false:null} studentUser={errors.authorized?undefined:authorized?.student_user_id} phone={typeof person?.phone==='string'?person.phone:undefined} onFocusWorkout={id=>{
    const next=new URLSearchParams({person:client||''});
    if(trainingAction.current==='new')next.set('action','new');
    if(id)next.set('ficha',id);
    navigate(`${officePaths.training}?${next}`,{replace:true});
   }}/>:<OfficeEmpty title={data.areas?.needs_mfa?'Confirme o segundo fator da conta':'Perfil de treinamento não disponível'}>Use seu vínculo profissional já cadastrado. A gestão da loja não substitui essa confirmação.</OfficeEmpty>}</>;
  }
  if(part==='nutrition')return <><OfficeHeading title="Fichas de nutrição" description="Anexe o arquivo final recebido da nutricionista, mantendo sua autoria e conteúdo.">{commercial&&<OfficeLink area="partners">Parceria e combos</OfficeLink>}</OfficeHeading>{commercial&&<FitnessNutritionDocuments store={store} client={contexts.current[part]} clients={data.clients} linkedClients={data.linkedClients} manager/>}{nutrition&&data.areas?.nutrition&&<SmoothCollapse className="fo-panel" variant="bare" title="Meu atendimento como nutricionista vinculada"><FitnessNutrition store={store} editor/></SmoothCollapse>}</>;
  if(part==='care'||part==='assessment')return <><OfficeHeading title={part==='care'?'Atendimentos e acompanhamento':'Avaliações profissionais'} description="Conteúdo restrito ao perfil e à autorização de cada pessoa."/><div className="fo-actions">{data.areas?.training&&<OfficeLink area="training">Treinos e modelos</OfficeLink>}<OfficeLink area="nutrition">Fichas da nutricionista</OfficeLink><OfficeLink area="people">Abrir pessoa</OfficeLink></div>{data.areas?.training?<FitnessProfessionalFollowup store={store} initialTab={part==='assessment'?'assessment':'evolution'}/>:data.areas?.nutrition?<FitnessProfessionalFollowup store={store} kind="nutrition" initialTab="assessment"/>:<OfficeEmpty title="Nenhum atendimento clínico disponível à sua conta">Os dados operacionais e as contratações continuam nas áreas próprias.</OfficeEmpty>}</>;
  if(part==='agenda')return <><OfficeHeading title="Agenda individual" description="Próximos atendimentos, disponibilidade e bloqueios no mesmo espaço."/><OfficeLink area="store">Preparar serviços de atendimento</OfficeLink><FitnessAdminPage embeddedArea="agenda-fitness"/></>;
  if(part==='contracts')return <><OfficeHeading title="Vendas e entregas" description="Pagamento, entrega e acesso com situações independentes."><div className="fo-actions"><button type="button" className="secondary-button" onClick={()=>setQuickSaleOpen(true)}>Venda rápida (WhatsApp)</button><OfficeLink area="store" primary>Preparar oferta</OfficeLink></div></OfficeHeading><p className="fo-note">Esta área acompanha serviços e conteúdo Fitness. <Link to="/admin/pedidos?workspace=products">Consultar pedidos de produtos →</Link></p><FitnessOfficeContracts store={store} orders={data.orders} clients={data.clients} error={errors.orders} reload={reload} active={area===part}/></>;
  if(part==='finance')return <><OfficeHeading title="Seu financeiro, sem trabalho duplicado" description="Recebimentos, contas e despesas com origem identificada."/><Link className="secondary-button" to="/admin/financeiro?legacy=1">Abrir financeiro e caderneta</Link><FitnessOfficeFinance store={store} orders={data.orders} ordersError={errors.orders}/></>;
  if(part==='store')return <><OfficeHeading title="Sua loja, pronta para contratar" description="Serviços, profissionais responsáveis e ofertas no mesmo lugar."/><div className="fo-actions"><a href={`/${settings.slug}`} target="_blank" rel="noreferrer" className="primary-button">Ver página pública</a><OfficeLink area="partners">Parceria e divisão de combos</OfficeLink><Link to="/admin/operacao?tab=services&legacy=1" className="secondary-button">Cadastrar serviço e responsável</Link><Link to="/admin/produtos" className="secondary-button">Catálogo de produtos</Link></div><SmoothCollapse className="fo-panel" variant="bare" title="Vendas de produtos: catálogo, estoque e pedidos"><div className="fo-actions"><Link to="/admin/produtos">Produtos</Link><Link to="/admin/estoque">Estoque e locais</Link><Link to="/admin/pedidos?workspace=products">Pedidos de produtos</Link><Link to="/admin/vendas-presenciais">Venda presencial</Link></div><p>O fluxo de produtos mantém suas regras próprias de estoque e entrega.</p></SmoothCollapse><FitnessOffersAdmin store={store} offersOnly/></>;
  if(part==='team')return <><OfficeHeading title="Equipe e responsabilidades" description="Uma conta pode reunir gestão e treinamento; outros profissionais mantêm seus próprios acessos."/><div className="fo-columns"><section className="fo-panel fo-stack"><h2>Gestão e atendimento na sua conta</h2><p>Os recursos de gestão aparecem conforme seu vínculo administrativo. Treinos e avaliações dependem também do perfil profissional e do consentimento do aluno.</p><Link to="/admin/operacao?tab=services&legacy=1" className="secondary-button">Gerenciar responsáveis e serviços</Link></section><section className="fo-panel fo-stack"><h2>Nutricionista e gestor independentes</h2><p>A nutricionista pode usar sua própria área de atendimento. Um gestor não recebe acesso clínico automaticamente.</p><Link className="secondary-button" to="/profissional">Abrir minha área profissional</Link></section></div><FitnessAdminPage embeddedArea="alunos-fitness"/></>;
  return <><OfficeHeading title="Encontre o ajuste que precisa" description="Configurações agrupadas pelo objetivo da sua rotina."/><SmoothCollapse className="fo-panel" variant="bare" title="Aplicativo e notificações"><PwaAccessCard role="admin" scope={`${user?.id||''}:${store}`} name={settings.name||'VendeWeb Admin'} notifications={settings.notificationsDesktopEnabled}/></SmoothCollapse><RoutineWorkspace storeId={store} storeName={settings.name} segment="fitness" actions={[['Meu assistente VendeWeb','Ajuda de uso e ferramentas de IA','/admin/ia'],['Análises da loja','Indicadores disponíveis no seu plano','/admin/analytics'],['Receber pelas vendas','Pix e integrações de recebimento','/admin/configuracoes#settings-pix'],['Parceria e combos','Conectar nutricionista e dividir combos',officePaths.partners],['Agenda e atendimento','Disponibilidade, bloqueios e serviços',officePaths.agenda],['Equipe e acesso','Responsáveis e sessões dos alunos',officePaths.team],['Minha loja','Identidade e ofertas',officePaths.store],['Meu plano VendeWeb','Assinatura da plataforma, separada das cobranças aos alunos','/admin/plano'],['Demais configurações','Campos atuais da loja e preferências','/admin/configuracoes']].filter(([, ,path])=>path!=='/admin/analytics'||planHasFeature(planUsage.plan,'analytics')).map(([label,detail,to])=>({label,detail,to}))}/></>;
 };
 return <FitnessPremiumShell><div className="fitness-office" data-testid="fitness-office" data-guided-workspace><div className="fo-breadcrumb"><span>{settings.name}</span><span> / {officeTitles[area]}</span><div className="fo-breadcrumb-actions"><FitnessQuickCommand store={store} clients={data.clients} workouts={data.workouts} clientsEnabled={clientsEnabled} training={Boolean(training && data.areas?.training)} appointments={appointments} commercial={commercial}/><button type="button" disabled={loading} onClick={()=>void reload()}>Atualizar</button></div></div>{!ready?<p role="status">Conferindo sua rotina e seus vínculos…</p>:<>{data.areas?.needs_mfa&&<FitnessSecondFactor onVerified={()=>void reload()}/>} {errors.profile&&<OfficeError message="Não foi possível conferir o vínculo da sua conta com o treinamento." retry={()=>void reload()}/>} {visited.includes(area)?null:<p role="status">Abrindo área…</p>}{visited.map(part=><div key={part} hidden={area!==part} className="fo-area"><AnimatedReveal>{pageContent(part)}</AnimatedReveal></div>)}{quickSaleOpen&&<FitnessQuickSaleModal store={store} clients={data.clients} partnerLink={partnerLink} initialClientId={quickSaleClientId} onClose={()=>{setQuickSaleOpen(false);setQuickSaleClientId('');}} onCompleted={reload}/>}</>}</div></FitnessPremiumShell>;
}



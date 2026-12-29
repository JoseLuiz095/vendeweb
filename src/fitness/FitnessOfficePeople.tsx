import { useAuth } from '../contexts/AuthContext';
import { AnimatedDrawer,AnimatedTabs,SmoothCollapse } from '../components/ui/MotionPrimitives';
import WorkspaceList from '../workbench/WorkspaceList';
import { useEffect,useMemo,useRef,useState,type FormEvent } from 'react';
import {useOfficeSearchParams} from './useOfficeSearchParams';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Link2, MessageCircle } from 'lucide-react';
import { businessApi,type BusinessRecord } from '../platform/api';
import type { AuthorizedStudent } from '../platform/professionalApi';
import type { FitnessOfferOrder } from '../services/fitnessOffersApi';
import { FitnessAssessments,FitnessEvolution } from '../platform/FitnessFollowup';
import { FitnessOfficeContracts } from './FitnessOfficeContracts';
import { FitnessNutritionDocuments } from './FitnessNutritionDocuments';
import { FitnessIntakeCard } from './FitnessIntakeCard';
import { isIntakeFilled, summarizeIntake, type StudentIntakeData } from './fitnessDidacticCatalog';
import { fitnessPartnerComboApi, type FitnessPartnerLink } from '../services/fitnessPartnerComboApi';
import { OfficeEmpty,OfficeError } from './OfficePrimitives';
import type { FitnessStudent } from '../services/fitnessApi';
import { officePaths, paymentLabels, deliveryLabel } from './officeModel';
import type { ProfessionalAreas } from './useFitnessOffice';
import { buildStudentPortalInviteLink, buildWhatsAppShareUrl } from './workoutQuickPresets';

export function FitnessOfficePeople({store,clients,authorized,authorizationError,linkedClients,areas,orders,ordersError,partnerLink=null,commercial,error,reload,active=true,onOpenQuickSaleForClient}:{store:string;clients:BusinessRecord[];authorized:AuthorizedStudent[];authorizationError?:string;linkedClients:FitnessStudent[]|null;areas:ProfessionalAreas|null;orders:FitnessOfferOrder[];ordersError?:string;partnerLink?:FitnessPartnerLink|null;commercial:boolean;error?:string;reload:()=>Promise<void>;active?:boolean;onOpenQuickSaleForClient?:(clientId:string)=>void}){
 const {user}=useAuth();const navigate=useNavigate();const searchScope=`fitnessPeopleSearch:${user?.id||''}:${store}`;
 const [params,setParams]=useOfficeSearchParams(active);const [query,setQuery]=useState(()=>{try{return sessionStorage.getItem(searchScope)||''}catch{return ''}}),[tab,setTab]=useState('overview'),[form,setForm]=useState(params.get('action')==='new'),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[notice,setNotice]=useState(''),[draft,setDraft]=useState(false),[copiedPortal,setCopiedPortal]=useState(false),[intakePreview,setIntakePreview]=useState<StudentIntakeData|null>(null);
 useEffect(()=>{try{setQuery(sessionStorage.getItem(searchScope)||'')}catch{setQuery('')}},[searchScope]);
 const [financialFilter,setFinancialFilter]=useState('all');
 const [retainedPerson,setRetainedPerson]=useState(params.get('person')||'');const requestedPerson=params.get('person');const requestedAction=params.get('action');
 useEffect(()=>{if(requestedPerson)setRetainedPerson(requestedPerson);},[requestedPerson]);
 const [savedPerson,setSavedPerson]=useState<BusinessRecord|null>(null);
 const saving=useRef(false);
 const registrationAttempt=useRef<{scope:string;id:string}|null>(null);
 const [forwarding,setForwarding]=useState(false);
 const [forwardedPerson,setForwardedPerson]=useState('');
 const personId=requestedPerson||retainedPerson;
 const selected=clients.find(c=>c.id===personId)||(savedPerson?.id===personId?savedPerson:undefined);
 useEffect(()=>{setCopiedPortal(false);},[selected?.id,store]);
 useEffect(()=>{
  if(!selected?.id){setIntakePreview(null);return;}
  let alive=true;
  void fitnessPartnerComboApi.getIntake(store,selected.id).then(res=>{if(alive)setIntakePreview(res.data);}).catch(()=>{if(alive)setIntakePreview(null);});
  return()=>{alive=false;};
 },[store,selected?.id]);
 useEffect(()=>{
  if(!active||(requestedAction!=='new'&&requestedAction!=='search'))return;
  const next=new URLSearchParams(params);
  next.delete('action');
  if(!draft||window.confirm('Descartar a avaliação não salva?')){
   setForm(requestedAction==='new');
   setDraft(false);
   setTab('overview');
   setRetainedPerson('');
   next.delete('person');
  }
  setParams(next,{replace:true});
 },[active,draft,params,requestedAction,setParams]);
 const training=selected&&areas?.training?authorized.find(a=>a.client_id===selected.id&&a.purpose==='training'):undefined;
 const requestedArea=params.get('area');
 useEffect(()=>{
  if(active&&requestedArea==='evolution'&&training&&!draft)setTab('evolution');
 },[active,requestedArea,training?.client_id,draft]);
 const nutrition=selected&&areas?.nutrition?authorized.find(a=>a.client_id===selected.id&&a.purpose==='nutrition'):undefined;
 const choose=(id:string|null)=>{if(draft&&!window.confirm('Descartar a avaliação não salva e trocar de pessoa?'))return;setDraft(false);setTab('overview');setRetainedPerson(id||'');const next=new URLSearchParams(params);next.delete('area');next.delete('ficha');if(id)next.set('person',id);else next.delete('person');setParams(next);};
 const save=async(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  if(saving.current)return;
  const submitter=(event.nativeEvent as SubmitEvent).submitter;
  const prepareTraining=submitter instanceof HTMLButtonElement&&submitter.value==='training'&&Boolean(areas?.training);
  const fields=new FormData(event.currentTarget);
  const name=String(fields.get('name')).trim();
  if(name.length<2){setFailure('Informe pelo menos dois caracteres no nome.');return;}

  if(registrationAttempt.current?.scope!==searchScope){
   registrationAttempt.current={scope:searchScope,id:crypto.randomUUID()};
  }
  saving.current=true;
  setBusy(true);
  setFailure('');
  try{
   const result=await businessApi.operate(store,'clients.save',{
    id:registrationAttempt.current.id,
    name,
    email:String(fields.get('email')||'').trim()||null,
    phone:String(fields.get('phone')||'').trim()||null,
    active:true,
   });
   if(!result.item?.id)throw new Error('O cadastro retornou sem identificação. Atualize a lista antes de tentar cadastrar novamente.');
   const person=result.item;
   registrationAttempt.current=null;
   setSavedPerson(person);
   setForm(false);
   setNotice('Aluno cadastrado. Convide a pessoa para vincular a conta na loja.');
   choose(person.id);
   if(prepareTraining)navigate(`${officePaths.training}?person=${encodeURIComponent(person.id)}&action=new`);
   try{await reload();}
   catch{setFailure('O aluno foi salvo. Atualize a lista para consultar os dados mais recentes.');}
  }catch(cause){
   setFailure(cause instanceof Error?cause.message:'Não foi possível cadastrar o aluno.');
  }finally{
   saving.current=false;
   setBusy(false);
  }
 };
 const forwardNutrition=async()=>{
  if(!selected||!partnerLink||forwarding)return;
  setForwarding(true);
  setFailure('');
  try{
   await fitnessPartnerComboApi.requestPartnerNutrition(store,selected.id);
   setForwardedPerson(selected.id);
   setNotice('Encaminhamento registrado. Avise a nutricionista para combinar a continuidade.');
  }catch(cause){
   setFailure(cause instanceof Error?cause.message:'Não foi possível registrar o encaminhamento.');
  }finally{setForwarding(false);}
 };
 const linked=selected&&Boolean(training||nutrition||linkedClients?.some(item=>item.client_id===selected.id));
 const portal=`/fitness/${encodeURIComponent(store)}/treinos`;
 const absolutePortal=typeof window!=='undefined'?buildStudentPortalInviteLink(window.location.origin,store,linked?'authorizations':'treinos'):portal;
 const shareMessage=selected?`Olá, ${String(selected.name||'').split(' ')[0]||'tudo bem'}! Acesse sua área do aluno para entrar e acompanhar seu treino: ${absolutePortal}`:`Acesse seu portal do aluno para criar sua conta e acompanhar seus treinos: ${absolutePortal}`;
 const copyPortal=async()=>{try{await navigator.clipboard.writeText(absolutePortal);setCopiedPortal(true);setNotice('Link do portal copiado para enviar ao aluno.');}catch{setFailure('Não foi possível copiar o link automaticamente. Use o botão Abrir portal para copiar da barra de endereço.');}};
 const purchases=useMemo(()=>{
  const map=new Map<string,FitnessOfferOrder[]>();
  if(commercial&&!ordersError)for(const order of orders){if(!order.client_id)continue;const list=map.get(order.client_id)||[];list.push(order);map.set(order.client_id,list);}
  return map;
 },[commercial,orders,ordersError]);
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('pt-BR');
 const digits=query.replace(/\D/g,'');
 const phoneQuery=/^[+\d() .-]+$/.test(query)&&digits.length>0;
 const rows=clients.filter(c=>{
  const matches=normalize(`${c.name||''} ${c.email||''} ${c.phone||''}`).includes(normalize(query))||(phoneQuery&&String(c.phone||'').replace(/\D/g,'').includes(digits));
  if(!matches)return false;
  if(!commercial||ordersError||financialFilter==='all')return true;
  return (purchases.get(c.id)||[]).some(o=>o.state===financialFilter);
 });
 const intakeSummary=intakePreview&&isIntakeFilled(intakePreview)?summarizeIntake(intakePreview):null;
 return <div className="fo-stack">{(error||failure)&&<OfficeError message={error?'Não foi possível consultar as pessoas desta loja.':failure} retry={()=>void reload()}/>} {notice&&<p role="status">{notice}</p>}
 {selected&&<><button type="button" className="fo-back" onClick={()=>choose(null)}>← Voltar às pessoas</button><div className="fo-person-heading"><span className="fo-avatar" aria-hidden="true">{String(selected.name||'A').slice(0,1)}</span><div><h2>{String(selected.name||'Aluno')}</h2><p>{[selected.email,selected.phone].filter(Boolean).map(String).join(' · ')||'Contato não informado'}</p></div><span className="fo-badge">{selected.active===false?'Arquivado':'Cadastro ativo'}</span><Link className="secondary-button" to={`/admin/operacao?tab=clients&legacy=1&edit=${encodeURIComponent(selected.id)}&returnTo=${encodeURIComponent('/admin/fitness/pessoas?'+params.toString())}`}>Editar cadastro desta pessoa</Link></div>
 <AnimatedTabs className="fo-tabs" ariaLabel="Áreas da pessoa" layoutId={`fitness-person-tabs-${store}-${selected.id}`} value={tab} onChange={id=>{if(draft&&id!==tab&&!window.confirm('Descartar a avaliação não salva?'))return;setDraft(false);setTab(id);}} items={[['overview','Resumo'],['intake','Ficha de cadastro'],...(training?[['evolution','Evolução do treino'],['training-assessment','Avaliação de treino']]:[]),...(nutrition?[['nutrition-assessment','Avaliação nutricional']]:[]),...(commercial?[['nutrition-documents','Fichas da nutricionista'],['contracts','Contratações']]:[])].map(([id,label])=>({id,label}))}/>
 {tab==='overview'&&<div className="fo-columns">
  <section className="fo-panel fo-stack">
   <h2>Continue o atendimento</h2>
   <div className="fo-actions">
    {areas?.training&&<>
     <Link className="primary-button" to={`${officePaths.training}?person=${encodeURIComponent(selected.id)}&action=new`}>Preparar treino</Link>
     <Link className="secondary-button" to={`${officePaths.training}?person=${encodeURIComponent(selected.id)}`}>Ver fichas e modelos</Link>
     {params.get('ficha')&&<Link className="secondary-button" to={`${officePaths.training}?person=${encodeURIComponent(selected.id)}&ficha=${encodeURIComponent(params.get('ficha')||'')}`}>Retomar ficha selecionada</Link>}
    </>}
    {training&&<button className="secondary-button" type="button" onClick={()=>setTab('training-assessment')}>Avaliar treino</button>}
    {nutrition&&<button className="secondary-button" type="button" onClick={()=>setTab('nutrition-assessment')}>Avaliar nutrição</button>}
    <button className="secondary-button" type="button" onClick={()=>setTab('intake')}>{intakeSummary?'Ver ficha de cadastro':'Preencher ficha de cadastro'}</button>
    {commercial&&linked&&<button className="secondary-button" type="button" onClick={()=>setTab('nutrition-documents')}>Anexar ficha final</button>}
    {commercial&&onOpenQuickSaleForClient&&<button className="secondary-button" type="button" onClick={()=>onOpenQuickSaleForClient(selected.id)}>Registrar venda para esta pessoa</button>}
   </div>
   {commercial&&partnerLink&&<div className="fo-note">
    <strong>Encaminhamento à nutricionista</strong>
    <p>A profissional confirma a avaliação e a entrega no perfil dela. O encaminhamento não registra pagamento.</p>
    {forwardedPerson===selected.id
     ?<a className="secondary-button" href={buildWhatsAppShareUrl(partnerLink.whatsapp,'Olá! Registrei um encaminhamento de nutrição pelo VendeWeb. Podemos combinar o próximo passo?')} target="_blank" rel="noopener noreferrer">Avisar nutricionista</a>
     :<button className="secondary-button" type="button" disabled={forwarding} onClick={()=>void forwardNutrition()}>{forwarding?'Registrando…':'Registrar encaminhamento'}</button>}
   </div>}
   {intakeSummary&&<div className="fo-intake-summary"><strong>Ficha de cadastro: {intakeSummary.headline}</strong><small>{intakeSummary.waterLabel}</small>{intakeSummary.tags.length>0&&<div className="fo-intake-tags">{intakeSummary.tags.map(tag=><span className="fo-intake-tag" key={tag}>{tag}</span>)}</div>}</div>}
   <div className="fo-note"><strong>Autorização por finalidade</strong><p>{[training&&'Treino autorizado',nutrition&&'Nutrição autorizada'].filter(Boolean).join(' · ')||'Aguardando autorização do aluno no portal.'}</p></div>
  </section>
  <section className="fo-panel fo-stack">
   {commercial&&<><h2>Contratações consultadas</h2>{ordersError?<p role="alert">Não foi possível conferir os pagamentos. Atualize antes de tomar uma decisão.</p>:<>{(purchases.get(selected.id)||[]).length===0?<p>Nenhuma contratação registrada nesta consulta.</p>:(purchases.get(selected.id)||[]).map(order=><div className="fo-note" key={order.id}><strong>{order.offer_name}</strong><p>Pagamento: {paymentLabels[order.state]} · {deliveryLabel(order)}</p><Link to={`${officePaths.contracts}?contract=${encodeURIComponent(order.id)}`}>Abrir contratação</Link></div>)}</>}<small>Contratação e pagamento não comprovam presença nem vigência de plano de academia.</small></>}
   <h2>Conta e acompanhamento</h2>
   {authorizationError?<p role="status">Não foi possível conferir as autorizações. Atualize para tentar novamente.</p>:linked
    ?<><p>Conta vinculada. O aluno autoriza cada profissional no próprio portal.</p><a href={`${portal}#fitness-portal-authorizations`} target="_blank" rel="noreferrer" className="secondary-button">Abrir portal de autorizações</a></>
    :<><p>{linkedClients?'Vínculo pendente para este cadastro.':'Confira pelo portal se o aluno já tem conta vinculada.'} Envie o convite para a pessoa entrar com a conta confirmada e completar o perfil.</p><a href={portal} target="_blank" rel="noreferrer" className="secondary-button">Abrir portal para vincular conta</a></>}
   <div className="fo-share-actions"><button type="button" className="secondary-button" onClick={()=>void copyPortal()}>{copiedPortal?<Check size={16} aria-hidden="true"/>:<Link2 size={16} aria-hidden="true"/>}<span>{copiedPortal?'Link copiado':'Copiar link do portal'}</span></button><a className="secondary-button" href={buildWhatsAppShareUrl(typeof selected.phone==='string'?selected.phone:'',shareMessage)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true"/><span>Enviar link no WhatsApp</span></a></div>
   <Link to={officePaths.team} className="secondary-button">Consultar acessos e sessões</Link>
  </section>
 </div>}
 {tab==='intake'&&<FitnessIntakeCard key={`intake:${selected.id}`} store={store} clientId={selected.id} studentName={String(selected.name||'Aluno')} studentUserId={training?.student_user_id||nutrition?.student_user_id||null} mode="professional" onSaved={setIntakePreview}/>}
 {tab==='evolution'&&training&&<FitnessEvolution key={training.student_user_id} store={store} student={training.student_user_id}/>}
 {tab==='training-assessment'&&training&&<FitnessAssessments key={`training:${training.student_user_id}`} store={store} student={training.student_user_id} kind="training" onDraftChange={setDraft}/>}
 {tab==='nutrition-assessment'&&nutrition&&<FitnessAssessments key={`nutrition:${nutrition.student_user_id}`} store={store} student={nutrition.student_user_id} kind="nutrition" onDraftChange={setDraft}/>}
 {tab==='nutrition-documents'&&commercial&&<FitnessNutritionDocuments key={selected.id} store={store} client={selected.id} linkedClients={linked?[{client_id:selected.id,name:String(selected.name||'Aluno')}]:linkedClients} manager/>}
 {tab==='contracts'&&commercial&&<FitnessOfficeContracts clients={clients} store={store} orders={orders} reload={reload} client={selected.id} active={active}/>}
 </>}<div hidden={Boolean(selected)} className="fo-stack"><div className="fo-toolbar"><label>Buscar pessoa<input type="search" value={query} onChange={e=>{setQuery(e.target.value);try{sessionStorage.setItem(searchScope,e.target.value)}catch{/* Search remains usable when browser storage is unavailable. */}}} placeholder="Nome, e-mail ou telefone"/></label>{commercial&&!ordersError&&<label>Pagamento nas contratações<select aria-label="Pagamento nas contratações" value={financialFilter} onChange={e=>setFinancialFilter(e.target.value)}><option value="all">Todos</option><option value="pending">A conferir</option><option value="paid">Recebido</option></select></label>}<button type="button" className="primary-button" aria-expanded={form} onClick={()=>setForm(v=>!v)}>Cadastrar pessoa</button></div>
 <AnimatedDrawer open={form} onOpenChange={(next)=>{if(!next&&!busy){registrationAttempt.current=null;setForm(false);}}} title="Cadastro de aluno" eyebrow="Pessoas e alunos" description="Cadastre a pessoa para vincular acesso, treinos e contratações." size="sm" busy={busy}>
 <form className="fo-stack" onSubmit={save}>
  <label>Nome<input autoFocus name="name" required minLength={2} maxLength={120}/></label>
  <div className="fo-fields">
   <label>E-mail<input type="email" name="email" maxLength={200}/></label>
   <label>Telefone<input type="tel" name="phone" maxLength={30}/></label>
  </div>
  <p className="fo-muted">Informe o mesmo e-mail ou telefone que o aluno usa para entrar. Você pode preparar o treino enquanto ele confirma a conta e autoriza o profissional.</p>
  <div className="fo-actions">
   <button className="primary-button" disabled={busy}>{busy?'Salvando…':'Salvar cadastro'}</button>
   {areas?.training&&<button className="secondary-button" value="training" disabled={busy}>Salvar e preparar treino</button>}
   <button type="button" className="secondary-button" disabled={busy} onClick={()=>{registrationAttempt.current=null;setForm(false);}}>Cancelar</button>
  </div>
 </form>
 </AnimatedDrawer>
 {commercial&&ordersError&&<p role="status">Pagamentos indisponíveis. A busca continua disponível.</p>}
 <section className="fo-panel">{!rows.length&&!error?<OfficeEmpty title={query||financialFilter!=='all'?'Nenhuma pessoa encontrada':'Comece pelo primeiro aluno'}>{query||financialFilter!=='all'?'Altere a busca ou os filtros.':'Cadastre a pessoa; o vínculo de acesso será conferido separadamente.'}</OfficeEmpty>:<WorkspaceList label="Pessoas consultadas da loja" items={rows} getId={client=>client.id} sorts={[{id:'name',label:'Nome',value:client=>String(client.name||'').toLocaleLowerCase('pt-BR')},{id:'active',label:'Cadastro ativo',kind:'number',value:client=>client.active===false?0:1}]} renderItem={client=>{const contracts=purchases.get(client.id)||[];const pending=contracts.filter(o=>o.state==='pending').length;const received=contracts.filter(o=>o.state==='paid').length;return <article className="fo-row fo-people-row" key={client.id}><span className="fo-avatar" aria-hidden="true">{String(client.name||'A').slice(0,1)}</span><div><strong>{String(client.name||'Pessoa cadastrada')}</strong><small>{[client.email,client.phone].filter(Boolean).map(String).join(' · ')||'Sem contato informado'}</small>{commercial&&!ordersError&&<small>{pending} pagamento(s) a conferir · {received} recebido(s)</small>}</div><span className="fo-badge">{client.active===false?'Arquivado':'Ativo'}</span><button type="button" className="secondary-button" onClick={()=>choose(client.id)}>Abrir atendimento</button></article>}}/>}</section>
 <SmoothCollapse className="fo-panel" variant="bare" title="Edição e histórico do cadastro"><Link className="secondary-button" to="/admin/operacao?tab=clients&legacy=1">Editar e arquivar cadastros existentes</Link></SmoothCollapse>
 </div>
 </div>;
}


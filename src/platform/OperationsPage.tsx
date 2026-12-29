import {localReturnPath} from '../modules/navigation';
import { professionalCredential } from '../utils/professionalCredential';
import { InfoHint } from '../components/ui/InfoHint';
import { BookOpen, ChevronRight, Plus, Search, Users } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { businessApi, moduleIsActive, type BusinessRecord, type ModuleCode } from './api';
import { useBusinessStatus } from './useBusinessStatus';
import { getBusinessSegment } from '../segments/businessSegments';
import { fitnessApi } from '../services/fitnessApi';
import { professionalApi, type Council, type ProfessionalKind, type StaffMember } from './professionalApi';
import './business.css';
import {useStore} from '../contexts/StoreContext';
import {restFetch} from '../lib/supabaseRest';
import {serviceMarketingSource,type MarketingSource} from '../marketing/offerMarketing';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
const OfferMarketingStudio=lazy(()=>import('../marketing/OfferMarketingStudio'));
const CampaignVisitsPanel=lazy(()=>import('../marketing/CampaignVisitsPanel'));

type Tab='clients'|'services'|'appointments'|'followups'|'campaigns'|'links';
type Field={key:string;label:string;type?:string;required?:boolean;options?:{id:string;name:string}[]};
const tabModules:Record<Tab,ModuleCode>={clients:'clients',services:'appointments',appointments:'appointments',followups:'clients',campaigns:'creator',links:'creator'};
const emptyLists=():Record<Tab,BusinessRecord[]>=>({clients:[],services:[],appointments:[],followups:[],campaigns:[],links:[]});
const dateLabel=(value:unknown)=>value?new Date(String(value)).toLocaleString('pt-BR'):'Sem data';
const localDate=(value:unknown)=>{if(!value)return '';const date=new Date(String(value));if(!Number.isFinite(date.getTime()))return '';return new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,16);};

export default function OperationsPage() {
  const {settings}=useStore();
  const [marketingSource,setMarketingSource]=useState<MarketingSource|null>(null),[marketingBusy,setMarketingBusy]=useState('');
  const [searchParams,setSearchParams]=useSearchParams();
  const navigate=useNavigate();
  const requestedEdit=searchParams.get('edit');
  const returnPath=localReturnPath(searchParams.get('returnTo'),['/admin/fitness/pessoas'],['person','busca','pagina']);
  const handledEdit=useRef('');
  const queryTab=searchParams.get('tab');
  const requestedTab=(['clients','services','appointments','followups','campaigns','links'].includes(queryTab||'')?queryTab:null) as Tab|null;
  const {membership,user}=useAuth();const store=membership?.storeId||'';
  const activeStore=useRef(store);activeStore.current=store;
  const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const isCurrent=()=>mounted.current&&activeStore.current===store;
  const {state,error:statusError,loading:statusLoading,reload:reloadStatus}=useBusinessStatus(store);
  const [tab,setTab]=useState<Tab>(requestedTab||'clients');const [lists,setLists]=useState(emptyLists);
  const [failedLists,setFailedLists]=useState<Tab[]>([]);
  const [values,setValues]=useState<Record<string,string>>({});const [editing,setEditing]=useState('');
  const [loading,setLoading]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [query,setQuery]=useState('');
  const [clientFilter,setClientFilter]=useState<'all'|'active'|'archived'>('all');
  const [clientFormOpen,setClientFormOpen]=useState(false);
  const [guideStep,setGuideStep]=useState(0);
  const [staff,setStaff]=useState<StaffMember[]>([]);
  const [staffError,setStaffError]=useState('');
  const [providerUser,setProviderUser]=useState('');
  const [campaignDetail,setCampaignDetail]=useState<string>();
  const [staffOpen,setStaffOpen]=useState(false);
  const [profileUser,setProfileUser]=useState('');
  const [profileName,setProfileName]=useState('');
  const [profileKind,setProfileKind]=useState<ProfessionalKind>('general');
  const [profileCouncil,setProfileCouncil]=useState<Council>('OUTRO');
  const [profileRegistration,setProfileRegistration]=useState('');
  const profile=state?.profile?getBusinessSegment(state.profile.primary_segment):null;
  const ownerTraining=profile?.id==='fitness'&&membership?.role==='owner'&&moduleIsActive(state,'training');
  const optionalRegistration=ownerTraining&&profileUser===user?.id&&profileKind==='training'&&profileCouncil==='CREF';
  const serviceKind=values.kind||'general';
  const clientLabel=['personal','fitness'].includes(profile?.id||'')?'Alunos':profile?.id==='nutrition'?'Pacientes':'Clientes';
  const fitnessClients=profile?.id==='fitness'&&tab==='clients';
  const labels:Record<Tab,string>={clients:clientLabel,services:'Serviços e pacotes',appointments:'Agenda',followups:'Acompanhamentos',campaigns:'Campanhas',links:'Links comerciais'};
  const permitted=(Object.keys(tabModules) as Tab[]).filter(key=>moduleIsActive(state,tabModules[key]));
  const permissionKey=permitted.join(',');
  const canAssign=membership?.role==='owner'||membership?.role==='admin';
  useEffect(()=>{setMarketingSource(null);setMarketingBusy('');},[store]);
  const promoteService=async(id:string)=>{if(marketingBusy||!moduleIsActive(state,'creator')||settings.id!==store)return;setMarketingBusy(id);setError('');try{const publicData=await restFetch<{services:{id:string;name:string;description:string;price_cents:number}[]}>('rpc/food_business_public',{method:'POST',body:{p_store:store}});if(!isCurrent())return;const service=publicData.services?.find(item=>item.id===id);if(!service)throw new Error('Este serviço ainda não aparece na vitrine pública. Confira o responsável e a publicação antes de divulgar.');setMarketingSource(serviceMarketingSource(service,settings));}catch(e){if(isCurrent())setError(e instanceof Error?e.message:'Não foi possível conferir a oferta pública.');}finally{if(isCurrent())setMarketingBusy('');}};
  useEffect(()=>{
    let active=true;setStaff([]);setStaffError('');
    if(!store||!canAssign||!moduleIsActive(state,'appointments'))return;
    void (async()=>{if(ownerTraining)await fitnessApi.ensureOwnerTraining(store);return professionalApi.staff(store);})().then(rows=>{if(active)setStaff(rows);}).catch(cause=>{if(active)setStaffError((cause as Error).message);});
    return()=>{active=false;};
  },[store,canAssign,permissionKey,ownerTraining]);
  useEffect(()=>{
    if(!ownerTraining||tab!=='services'||editing||providerUser||serviceKind==='nutrition')return;
    const own=staff.find(item=>item.user_id===user?.id&&item.professional_active&&item.kind==='training');
    if(own)setProviderUser(own.user_id);
  },[ownerTraining,tab,editing,providerUser,serviceKind,staff,user?.id]);
  const load=useCallback(async()=>{
    const keys=permissionKey.split(',').filter(Boolean) as Tab[];
    const results=await Promise.allSettled(keys.map(key=>businessApi.operate(store,`${key}.list`)));
    const next=emptyLists();const failed:Tab[]=[];
    results.forEach((result,index)=>{if(result.status==='fulfilled'&&Array.isArray(result.value.items))next[keys[index]]=result.value.items;else failed.push(keys[index]);});
    return {lists:next,failed};
  },[store,permissionKey]);
  useEffect(()=>{
    let active=true;setLists(emptyLists());setFailedLists([]);setError('');setNotice('');setValues({});setEditing('');setQuery('');
    if(!permissionKey||!store){setLoading(false);return;}
    setLoading(true);void load().then(next=>{if(active){setLists(next.lists);setFailedLists(next.failed);}}).catch(e=>{if(active)setError((e as Error).message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[load,store,permissionKey]);
  useEffect(()=>{
    const permittedTabs=permissionKey.split(',').filter(Boolean) as Tab[];
    const first=requestedTab&&permittedTabs.includes(requestedTab)?requestedTab:permittedTabs[0];
    if(first){setTab(first);setValues({});setEditing('');setProviderUser('');setClientFormOpen(false);setCampaignDetail(undefined);setQuery('');setNotice('');}
  },[permissionKey,requestedTab]);
  const choices=(key:Tab)=>lists[key].filter(item=>item.active!==false).map(item=>({id:item.id,name:String(item.name||item.title||item.label||item.id)}));
  const fields:Record<Tab,Field[]>={
    clients:[{key:'name',label:'Nome',required:true},{key:'email',label:'E-mail',type:'email'},{key:'phone',label:'Telefone'}],
    services:[{key:'name',label:'Nome do serviço ou pacote',required:true},{key:'description',label:'Descrição comercial'},{key:'price_cents',label:'Valor (R$)',type:'number',required:true},{key:'duration_minutes',label:'Duração da sessão (minutos)',type:'number',required:true},{key:'kind',label:'Tipo',options:[{id:'general',name:'Serviço geral'},...(moduleIsActive(state,'training')?[{id:'training',name:'Treinamento'}]:[]),...(moduleIsActive(state,'nutrition')?[{id:'nutrition',name:'Atendimento nutricional administrativo'}]:[])]}],
    appointments:[{key:'client_id',label:profile?.id==='personal'||profile?.id==='fitness'?'Aluno':profile?.id==='nutrition'?'Paciente':'Cliente',required:true,options:choices('clients')},{key:'service_id',label:'Serviço',required:true,options:choices('services')},{key:'starts_at',label:'Início',type:'datetime-local',required:true},{key:'ends_at',label:'Término',type:'datetime-local',required:true},{key:'status',label:'Situação',options:[{id:'scheduled',name:'Agendado'},{id:'confirmed',name:'Confirmado'}]}],
    followups:[{key:'client_id',label:profile?.id==='personal'||profile?.id==='fitness'?'Aluno':profile?.id==='nutrition'?'Paciente':'Cliente',required:true,options:choices('clients')},{key:'title',label:'Tarefa administrativa',required:true},{key:'type',label:'Tipo de acompanhamento',options:[{id:'administrative',name:'Administrativo'},...(moduleIsActive(state,'training')?[{id:'training',name:'Acompanhamento de treino'}]:[]),...(moduleIsActive(state,'nutrition')?[{id:'nutrition',name:'Retorno administrativo'}]:[])]},{key:'due_at',label:'Prazo',type:'datetime-local',required:true}],
    campaigns:[{key:'title',label:'Nome da campanha',required:true},{key:'starts_at',label:'Início da campanha',type:'datetime-local',required:true},{key:'ends_at',label:'Prazo final',type:'datetime-local',required:true},{key:'status',label:'Situação',options:[{id:'draft',name:'Rascunho'},{id:'active',name:'Em andamento'},{id:'completed',name:'Concluída'},{id:'cancelled',name:'Cancelada'}]}],
    links:[{key:'label',label:'Título do link',required:true},{key:'url',label:'Endereço HTTPS',type:'url',required:true},{key:'campaign_id',label:'Campanha (opcional)',options:choices('campaigns')}],
  };
  const recordStatus=(item:BusinessRecord)=>fields[tab].find(field=>field.key==='status')?.options?.find(option=>option.id===item.status)?.name
    || ({completed:'Concluído',cancelled:'Cancelado',pending:'Pendente',done:'Concluído'} as Record<string,string>)[String(item.status)]
    || String(item.status||(item.active===false?'Arquivado':'Ativo'));
  const appointmentSummary = (item: BusinessRecord) => {
    const service = lists.services.find(record => record.id === item.service_id);
    const summary = `${dateLabel(item.starts_at)} · ${String(service?.name || 'Serviço')}`;
    if (profile?.id !== 'services') return summary;
    const minutes = (Date.parse(String(item.ends_at)) - Date.parse(String(item.starts_at))) / 60_000;
    return Number.isInteger(minutes) && minutes > 0 ? `${summary} · ${minutes} min reservados` : summary;
  };
  const serviceNextStep = (item: BusinessRecord) => {
    if (profile?.id !== 'services' || tab !== 'appointments') return '';
    if (item.status === 'scheduled') return 'Equipe: confirme o horário em Editar.';
    if (item.status === 'confirmed') return 'Equipe: conclua após o atendimento.';
    return '';
  };
  const records=useMemo(()=>lists[tab].filter(item=>{
    if(fitnessClients&&clientFilter!=='all'&&(item.active===false)!==(clientFilter==='archived'))return false;
    return `${JSON.stringify(item)} ${recordStatus(item)}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'));
  }),[lists,tab,query,fitnessClients,clientFilter]);
  const reset=()=>{setValues({});setEditing('');setProviderUser('');};
  const changeTab=(next:Tab)=>{setTab(next);reset();setClientFormOpen(false);setCampaignDetail(undefined);setQuery('');setNotice('');setSearchParams(current=>{const params=new URLSearchParams(current);params.set('tab',next);params.delete('edit');params.delete('returnTo');return params;},{replace:true});};
  const showClientForm=()=>{setClientFormOpen(true);requestAnimationFrame(()=>{document.querySelector<HTMLElement>('#business-record-form input, #business-record-form select, #business-record-form textarea')?.focus();});};
  const submit=async(event:FormEvent)=>{
    event.preventDefault();if(busy)return;const returnAfterSave=tab==='clients'&&editing===requestedEdit?returnPath:undefined;setBusy(true);setError('');setNotice('');
    try {
      if(tab==='services'&&(!canAssign||!providerUser))throw new Error('Selecione o responsável ativo por este serviço nesta loja.');
      const data:Record<string,unknown>={};
      for(const field of fields[tab]) {
        const raw=values[field.key]??(field.key==='campaign_id'?'':field.options?.[0]?.id||'');
        data[field.key]=field.type==='datetime-local'?(raw?new Date(raw).toISOString():null):field.type==='number'?Math.round(Number(raw)*(field.key==='price_cents'?100:1)):raw||null;
      }
      if(editing)data.id=editing;
      // Edições mantêm o profissional persistido no servidor. Reenviar o
      // usuário atual transferia silenciosamente a agenda de outro membro.
      if(tab==='appointments'&&!editing){
        const selected=lists.services.find(item=>item.id===data.service_id);
        if(!selected?.professional_user_id)throw new Error('Atribua um prestador ao serviço antes de agendar.');
        data.professional_id=selected.professional_user_id;
      }
      if(tab==='clients'||tab==='services'||tab==='links')data.active=true;
      if(tab==='followups')data.status=editing?lists.followups.find(item=>item.id===editing)?.status||'pending':'pending';
      const saved=await businessApi.operate(store,`${tab}.save`,data);
      if(tab==='services'){
        const id=saved.item?.id;
        if(typeof id!=='string')throw new Error('Serviço salvo, mas o servidor não retornou o identificador para atribuir o prestador.');
        await professionalApi.assign(store,id,providerUser);
      }
      const next=await load();if(!isCurrent())return;setLists(next.lists);setFailedLists(next.failed);reset();setClientFormOpen(false);setNotice(`${labels[tab]}: registro salvo no servidor.`);if(returnAfterSave)navigate(returnAfterSave);
    }catch(e){if(isCurrent())setError((e as Error).message);}finally{if(isCurrent())setBusy(false);}
  };
  const updateState=async(item:BusinessRecord,action:string)=>{
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{await businessApi.operate(store,`${tab}.${action}`,{id:item.id,...(tab==='followups'?{status:'done'}:{})});const next=await load();if(!isCurrent())return;setLists(next.lists);setFailedLists(next.failed);setNotice('Alteração salva. O histórico foi preservado.');}
    catch(e){if(isCurrent())setError((e as Error).message);}finally{if(isCurrent())setBusy(false);}
  };
  const repeatRecord=(item:BusinessRecord)=>{
    if(busy||editing||Object.values(values).some(Boolean))return;
    if(tab==='appointments'){
      setValues({client_id:String(item.client_id||''),service_id:String(item.service_id||''),status:'scheduled'});
      setNotice('Cliente e serviço preenchidos. Escolha o novo horário e confira o profissional do serviço.');
    }else if(tab==='campaigns'){
      setValues({title:String(item.title||'')+' (cópia)',status:'draft'});
      setNotice('Informe as datas da nova campanha. Links e resultados permanecem na anterior.');
    }else return;
    showClientForm();
  };
  const edit=(item:BusinessRecord)=>{
    const next:Record<string,string>={};for(const field of fields[tab])next[field.key]=field.type==='datetime-local'?localDate(item[field.key]):field.key==='price_cents'?String(Number(item[field.key]||0)/100):String(item[field.key]??'');
    setEditing(item.id);setValues(next);setProviderUser(String(item.professional_user_id||''));showClientForm();
  };
  useEffect(()=>{
    if(!requestedEdit||requestedTab!=='clients'||tab!=='clients'||loading||statusLoading||failedLists.includes('clients')||!moduleIsActive(state,'clients'))return;
    const key=store+':'+requestedEdit;
    if(handledEdit.current===key)return;
    const item=lists.clients.find(client=>client.id===requestedEdit);
    if(!item){if(lists.clients.length){handledEdit.current=key;setNotice('O cadastro solicitado não está na lista disponível desta loja. Busque o contato antes de editar.');}return;}
    handledEdit.current=key;edit(item);
  },[requestedEdit,requestedTab,tab,store,loading,statusLoading,lists.clients,failedLists,state]);
  const cancelRecord=()=>{const destination=tab==='clients'&&editing===requestedEdit?returnPath:undefined;reset();setClientFormOpen(false);if(destination)navigate(destination);};
  const saveProfile=async(event:FormEvent)=>{
    event.preventDefault();if(busy||!profileUser||membership?.role!=='owner')return;
    setBusy(true);setError('');setNotice('');
    try{
      const savedUser=profileUser;
      await professionalApi.save({store,user:savedUser,name:profileName.trim(),kind:profileKind,council:profileCouncil,registration:profileRegistration.trim(),active:true});
      const next=await professionalApi.staff(store);
      if(isCurrent()){setStaff(next);if(profile?.id==='fitness' && (!values.kind || values.kind===profileKind))setProviderUser(savedUser);setProfileUser('');setProfileName('');setProfileRegistration('');setNotice('Prestador confirmado. Confira a seleção em “Quem presta este serviço” e salve o serviço.');}
    }catch(cause){if(isCurrent())setError((cause as Error).message);}
    finally{if(isCurrent())setBusy(false);}
  };
  return <div className={`business-workspace${fitnessClients?' fitness-clients':''}`}><header className="business-heading"><div>{fitnessClients?<><span className="fitness-clients-heading-icon" aria-hidden="true"><Users size={24}/></span><div><h1>Alunos</h1><p>Encontre e acompanhe seus alunos.</p></div></>:<><span className="eyebrow">{profile?.label||'OPERAÇÃO'}</span><h1>{profile?.adminTitle||'Minha operação'}</h1><InfoHint>Contatos, compromissos e tarefas com acesso verificado por negócio.</InfoHint></>}</div>{fitnessClients?<button className="primary-button fitness-client-create" type="button" onClick={()=>{if(!clientFormOpen){reset();showClientForm();}else document.querySelector<HTMLInputElement>('#business-record-form input')?.focus();}} aria-expanded={clientFormOpen} aria-controls="business-client-form"><Plus size={19} aria-hidden="true"/> Cadastrar aluno</button>:<div className="business-actions"><button type="button" className="primary-button" aria-expanded={clientFormOpen} aria-controls="business-client-form" disabled={!permitted.includes(tab)} onClick={()=>{reset();showClientForm();}}><Plus size={19}/>{({clients:"Cadastrar cliente",services:"Novo serviço",appointments:"Novo atendimento",followups:"Nova tarefa",campaigns:"Nova campanha",links:"Novo link"} as Record<Tab,string>)[tab]}</button><Link className="secondary-button" to="/admin/negocio">Ver meus módulos</Link></div>}</header>
    {(statusError||error||failedLists.includes(tab))&&<div className="business-message business-message--error" role="alert"><strong>Não foi possível carregar ou salvar</strong><p>{error||statusError||`Não foi possível consultar ${labels[tab].toLocaleLowerCase('pt-BR')}. Tente novamente.`}</p><button type="button" onClick={()=>{void reloadStatus();if(permissionKey)void load().then(next=>{if(isCurrent()){setLists(next.lists);setFailedLists(next.failed);setError('');}}).catch(e=>{if(isCurrent())setError((e as Error).message);});}}>Tentar novamente</button></div>}
    {notice&&<p className="business-message" role="status">{notice}</p>}
    {(statusLoading||loading)&&<p role="status">Carregando operação…</p>}
    {!statusLoading&&!loading&&state&&!permitted.length&&<section className="business-card"><h2>Prepare os módulos do negócio</h2><InfoHint label="Sobre Prepare os módulos do negócio">Seu catálogo e os pedidos continuam disponíveis. Configure o segmento ou solicite ao Master os módulos complementares.</InfoHint><Link className="primary-button" to="/admin/negocio">Configurar segmento e módulos</Link></section>}
    {!statusLoading&&!loading&&permitted.length>0&&<><nav className="business-tabs" aria-label="Operação por módulo">{permitted.map(key=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>changeTab(key)}>{labels[key]}</button>)}</nav>
      {['personal','fitness','nutrition'].includes(profile?.id||'')&&<p className="business-muted">Área administrativa de atendimento. Não registre prontuários, diagnósticos ou informações de saúde nestes formulários.</p>}
      {fitnessClients&&<section className="business-card fitness-client-guide" aria-labelledby="fitness-client-guide-title"><div className="fitness-guide-heading"><BookOpen size={23} aria-hidden="true"/><div><h2 id="fitness-client-guide-title">Como começar</h2><p>Do cadastro à ficha: escolha uma etapa para entender o próximo passo.</p></div></div><div className="fitness-guide-steps" role="group" aria-label="Etapas da jornada do aluno">{['Cadastrar','Vincular acesso','Atribuir treino'].map((label,index)=><button key={label} type="button" aria-pressed={guideStep===index} onClick={()=>setGuideStep(index)}><span>{index+1}</span>{label}<ChevronRight size={16} aria-hidden="true"/></button>)}</div><div className="fitness-guide-description" aria-live="polite">{guideStep===0?<><p>Informe nome e contato. O cadastro não cria acesso nem atribui uma ficha.</p><button type="button" className="business-text-button" onClick={()=>{if(!clientFormOpen){reset();showClientForm();}else document.querySelector<HTMLInputElement>('#business-record-form input')?.focus();}}>Cadastrar aluno</button></>:guideStep===1?<p>Para receber uma ficha, o aluno precisa ter uma conta vinculada à loja. O cadastro de contato não faz esse vínculo automaticamente.</p>:<><p>Após a revisão profissional, selecione um aluno com conta vinculada na ficha aprovada.</p>{moduleIsActive(state,'training')&&<Link className="business-text-button" to="/admin/fitness#treinos">Ir para fichas de treino</Link>}</>}</div></section>}
      {tab==='campaigns'||tab==='links'?<p className="business-muted">Planejamento comercial e links. As campanhas não publicam automaticamente em redes sociais.</p>:null}
      {tab==='campaigns'&&moduleIsActive(state,'creator')&&<Suspense fallback={<p role="status">Abrindo visitas de campanha…</p>}><CampaignVisitsPanel key={store} store={store}/></Suspense>}
      {tab==='services'&&canAssign&&<SmoothCollapse id="prestadores-loja" className="business-card business-staff-settings" variant="bare" open={staffOpen||!staff.some(item=>item.professional_active)} onOpenChange={setStaffOpen} keepMounted title="Equipe e prestadores da loja"><h2>Prestadores da loja</h2><p>{profile?.id==='fitness'?'O proprietário é o responsável padrão pelos serviços de treinamento. O CREF pode ser informado para exibição ao aluno.':'Um serviço profissional só aparece na vitrine após atribuir uma conta ativa com nome e registro. Confirme o registro junto ao conselho antes de publicar.'}</p>{staffError&&<p role="alert">Não foi possível consultar a equipe: {staffError}. É necessária a migração de identidade profissional.</p>}{profile?.id==='fitness'&&<p>Você pode atualizar seu nome e CREF abaixo. O registro é declarado pela loja e não representa uma verificação externa. Nutrição e outros profissionais mantêm os requisitos de cadastro.</p>}{membership?.role==='owner'&&<form className="business-form-grid" onSubmit={event=>void saveProfile(event)}><label>Conta da equipe<select required value={profileUser} onChange={event=>{const selected=staff.find(item=>item.user_id===event.target.value);setProfileUser(event.target.value);setProfileName(selected?.name||'');setProfileRegistration(selected?.registration||'');if(selected?.kind){setProfileKind(selected.kind);setProfileCouncil(selected.council||'OUTRO');}}}><option value="">Selecione uma conta vinculada a esta loja</option>{staff.map(item=><option value={item.user_id} key={item.user_id}>{item.email}</option>)}</select></label><label>Nome profissional<input required minLength={3} maxLength={120} value={profileName} onChange={event=>setProfileName(event.target.value)}/></label><label>Área<select value={profileKind} onChange={event=>{const kind=event.target.value as ProfessionalKind;setProfileKind(kind);setProfileCouncil(kind==='nutrition'?'CRN':kind==='training'?'CREF':'OUTRO');}}><option value="general">Outro serviço profissional</option>{moduleIsActive(state,'training')&&<option value="training">Treinamento</option>}{moduleIsActive(state,'nutrition')&&<option value="nutrition">Nutrição</option>}</select></label><label>Conselho<select value={profileCouncil} onChange={event=>setProfileCouncil(event.target.value as Council)}><option value="CRN">CRN</option><option value="CREF">CREF</option>{profileKind==='general'&&<option value="OUTRO">Outro</option>}</select></label><label>{optionalRegistration?'CREF (opcional, para exibição)':'Registro (inclua a região quando aplicável)'}<input required={!optionalRegistration} minLength={3} maxLength={50} value={profileRegistration} onChange={event=>setProfileRegistration(event.target.value)} placeholder="Número e região informados pelo profissional"/></label><div className="business-actions"><button className="secondary-button" disabled={busy||!profileUser}>Confirmar prestador</button></div></form>}{!staff.some(item=>item.professional_active)&&<p role="status" className="business-muted">Ainda não há prestador confirmado. Vincule primeiro a conta da profissional à loja; nenhum nome ou CRN fictício é criado aqui.</p>}</SmoothCollapse>}
      {tab==='campaigns'&&campaignDetail&&<section className="business-card business-campaign-detail" aria-label="Links da campanha"><div className="business-card-heading"><h2>{String(lists.campaigns.find(item=>item.id===campaignDetail)?.title||'Campanha')}</h2><button type="button" className="secondary-button" onClick={()=>setCampaignDetail(undefined)}>Fechar detalhes</button></div><p>Prazo: {dateLabel(lists.campaigns.find(item=>item.id===campaignDetail)?.ends_at)}</p><p>Links comerciais vinculados. Esta área não publica em redes sociais.</p>{lists.links.filter(item=>item.campaign_id===campaignDetail).map(item=><article className="business-campaign-link" key={item.id}><strong>{String(item.label)}</strong><span>{String(item.url)}</span><button type="button" className="secondary-button" onClick={()=>{setTab('links');const next:Record<string,string>={};for(const field of fields.links)next[field.key]=String(item[field.key]??'');setValues(next);setEditing(item.id);showClientForm();}}>Editar link</button></article>)}{!lists.links.some(item=>item.campaign_id===campaignDetail)&&<p>Nenhum link vinculado nos registros carregados.</p>}<button type="button" className="primary-button" onClick={()=>{reset();setTab('links');setValues({campaign_id:campaignDetail});showClientForm();}}>Criar link nesta campanha</button></section>}
      <div className={`business-operation-grid${!clientFormOpen?' business-list-only':''}${fitnessClients?' fitness-client-grid':''}`}><section id="business-client-form" className="business-card fitness-client-form" hidden={!clientFormOpen}><h2>{fitnessClients?(editing?'Editar aluno':'Cadastrar aluno'):(editing?'Editar registro':`Novo registro · ${labels[tab].toLocaleLowerCase('pt-BR')}`)}</h2>{fitnessClients&&<p>Adicione os dados de contato para identificar o aluno.</p>}<form id="business-record-form" className="business-form-grid" onSubmit={e=>void submit(e)}>
        {fields[tab].map(field=><label key={`${tab}:${field.key}`}>{field.label}{field.options?<select required={field.required} value={values[field.key]??(field.required===false||field.key==='campaign_id'?'':field.options[0]?.id||'')} onChange={e=>{if(tab==='services'&&field.key==='kind')setProviderUser('');setValues(current=>({...current,[field.key]:e.target.value}));}}>{(field.required||field.key==='campaign_id')&&<option value="">{field.required?'Selecione':'Sem campanha'}</option>}{field.options.map(option=><option value={option.id} key={option.id}>{option.name}</option>)}</select>:<input required={field.required} type={field.type||'text'} min={field.type==='number'?'0':undefined} step={field.key==='price_cents'?'0.01':undefined} maxLength={field.type===undefined?240:undefined} value={values[field.key]||''} onChange={e=>{if(tab==='services'&&field.key==='kind')setProviderUser('');setValues(current=>({...current,[field.key]:e.target.value}));}}/>}</label>)}
        {tab==='services'&&<><label>Quem presta este serviço<select required value={providerUser} onChange={event=>setProviderUser(event.target.value)}><option value="">Selecione um prestador confirmado</option>{staff.filter(item=>item.professional_active&&(values.kind==='nutrition'||values.kind==='training'?item.kind===values.kind:true)).map(item=><option value={item.user_id} key={item.user_id}>{item.name}{professionalCredential(item.council, item.registration)}</option>)}</select></label>{profile?.id==='fitness'&&!providerUser&&<div className="fitness-wide business-message"><p>{staffError?'Não foi possível carregar os profissionais. Resolva o erro em Prestadores da loja antes de salvar.':'Se o responsável ainda não aparece, confirme seu cadastro profissional acima. Para treinamento ou nutrição, escolha a área e o conselho correspondentes.'}</p>{membership?.role==='owner'&&<button type="button" className="secondary-button" disabled={Boolean(staffError)||!user||!staff.some(item=>item.user_id===user.id)} onClick={()=>{const kind=values.kind==='nutrition'?'nutrition':values.kind==='training'?'training':'general';const selected=staff.find(item=>item.user_id===user?.id);setStaffOpen(true);setProfileUser(user!.id);setProfileName(selected?.name||'');setProfileRegistration(selected?.registration||'');setProfileKind(kind);setProfileCouncil(kind==='nutrition'?'CRN':kind==='training'?'CREF':'OUTRO');document.getElementById('prestadores-loja')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}}>Cadastrar meus dados profissionais</button>}{membership?.role!=='owner'&&<p>Peça ao proprietário da loja para confirmar o prestador.</p>}</div>}</>}
        {tab==='appointments'&&(!lists.clients.length||!lists.services.length)&&<p>Cadastre um cliente e um serviço antes de agendar. Datas são salvas em UTC e exibidas no horário deste dispositivo.</p>}
        <div className="business-actions"><button className="primary-button" disabled={busy||!moduleIsActive(state,tabModules[tab])}>{busy?'Salvando…':fitnessClients?'Salvar aluno':'Salvar registro'}</button>{<button className="secondary-button" type="button" onClick={cancelRecord}>Cancelar</button>}</div>
      </form></section>
      <section className="business-card fitness-client-list"><div className="business-card-heading"><h2>{labels[tab]}</h2>{!failedLists.includes(tab)&&<span className="business-badge">{records.length} registros carregados</span>}</div><label className="business-search">{fitnessClients?'Buscar aluno':'Buscar registros'}<span className="fitness-search-wrap">{fitnessClients&&<Search size={19} aria-hidden="true"/>}<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={fitnessClients?'Nome, e-mail ou telefone':'Nome, título ou situação'}/></span></label>{fitnessClients&&<div className="fitness-client-filters" role="group" aria-label="Situação do cadastro">{([['all','Todos'],['active','Ativos'],['archived','Arquivados']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={clientFilter===value} onClick={()=>setClientFilter(value)}>{label}</button>)}</div>}
      {!records.length?<div className="business-empty"><strong>{error||failedLists.includes(tab)?'Não foi possível confirmar os registros':query||fitnessClients&&clientFilter!=='all'?'Nenhum resultado para este filtro':'Comece pelo primeiro registro'}</strong><p>{error||failedLists.includes(tab)?'Tente atualizar a consulta antes de concluir que a lista está vazia.':query||fitnessClients&&clientFilter!=='all'?'Ajuste a busca ou o filtro.':fitnessClients?'Cadastre um aluno e depois vincule seu acesso para atribuir uma ficha.':'Use o formulário para organizar esta parte do negócio.'}</p></div>:<ul className="business-record-list">{records.map(item=><li key={item.id}><div><strong>{String(item.name||item.title||item.label||(tab==='appointments'?lists.clients.find(client=>client.id===item.client_id)?.name:'')||'Atendimento')}</strong><small>{tab==='appointments'?appointmentSummary(item):tab==='followups'?dateLabel(item.due_at):tab==='campaigns'?dateLabel(item.ends_at):tab==='links'?String(item.url):fitnessClients?[item.email,item.phone].filter(Boolean).join(' · '):String(item.email||item.phone||item.description||'')}</small><span>{fitnessClients?(item.active===false?'Cadastro arquivado':'Cadastro ativo'):recordStatus(item)}</span>{serviceNextStep(item) && <small>{serviceNextStep(item)}</small>}</div><div className="business-record-actions">{(tab==='appointments'||tab==='campaigns')&&!busy&&!editing&&!Object.values(values).some(Boolean)&&<button type="button" onClick={()=>repeatRecord(item)}>{tab==='campaigns'?'Duplicar campanha':profile?.id==='nutrition'?'Agendar retorno':'Agendar novamente'}</button>}{tab==='services'&&moduleIsActive(state,'creator')&&item.active!==false&&<button type="button" disabled={Boolean(marketingBusy)||settings.id!==store} onClick={()=>void promoteService(item.id)}>{marketingBusy===item.id?'Conferindo oferta…':'Divulgar serviço'}</button>}{tab==='campaigns'&&<button type="button" onClick={()=>setCampaignDetail(item.id)}>Ver links da campanha</button>}<button type="button" disabled={busy} onClick={()=>edit(item)}>Editar</button>{tab==='appointments'?<><button type="button" disabled={busy||['completed','cancelled'].includes(String(item.status))} onClick={()=>void updateState(item,'complete')}>Concluir</button><button type="button" disabled={busy||['completed','cancelled'].includes(String(item.status))} onClick={()=>void updateState(item,'cancel')}>Cancelar</button></>:tab==='followups'?<button type="button" disabled={busy||item.status==='done'} onClick={()=>void updateState(item,'status')}>Concluir tarefa</button>:<button type="button" disabled={busy||item.active===false||(tab==='campaigns'&&item.status==='cancelled')} onClick={()=>void updateState(item,'archive')}>Arquivar</button>}</div></li>)}</ul>}
      <p className="business-muted">Lista limitada pelo servidor. Desativar um módulo preserva seus registros.</p></section></div>
    </>}
    {moduleIsActive(state,'creator')&&marketingSource&&marketingSource.storeId===store&&settings.id===store&&<Suspense fallback={<p role="status">Abrindo divulgação…</p>}><OfferMarketingStudio key={store+':'+marketingSource.id} source={marketingSource} settings={settings} close={()=>setMarketingSource(null)}/></Suspense>}
  </div>;
}

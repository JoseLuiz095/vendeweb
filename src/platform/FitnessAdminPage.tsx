import { fitnessSlotDay } from '../fitness/uxNavigation';
import {FitnessSecondFactor} from '../fitness/FitnessSecondFactor';
import { FitnessProfessionalFollowup } from './FitnessFollowup';
import './fitnessJourneys.css';
import { InfoHint } from '../components/ui/InfoHint';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { businessApi, moduleIsActive, type BusinessRecord } from './api';
import { useBusinessStatus } from './useBusinessStatus';
import { fitnessApi, type FitnessBlock, type FitnessStatus, type FitnessStudent, type FitnessWindow } from '../services/fitnessApi';
import { FitnessWorkouts } from './FitnessWorkouts';
import { FitnessOffersAdmin } from './FitnessOffersAdmin';
import './business.css';
import './fitness.css';
import { FitnessNutrition } from './FitnessNutrition';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

const weekDays = ['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
const toUtc = (local: string) => local ? new Date(local).toISOString() : '';
const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR');
const toLocal = (value:string) => {const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,16);};
const money = (cents: unknown) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(cents || 0)/100);
const appointmentStatus:Record<string,string>={scheduled:'Agendado',confirmed:'Confirmado',completed:'Concluído',cancelled:'Cancelado'};

export default function FitnessAdminPage({embeddedArea}:{embeddedArea?:'agenda-fitness'|'alunos-fitness'}) {
  const {membership,user}=useAuth();
  const location=useLocation();
  const store=membership?.storeId || '';
  const activeStore=useRef(store);activeStore.current=store;
  const {state:business,loading:businessLoading,error:businessError}=useBusinessStatus(store);
  const [status,setStatus]=useState<FitnessStatus|null>(null);
  const [services,setServices]=useState<BusinessRecord[]>([]);
  const [studentSessions,setStudentSessions]=useState<FitnessStudent[]>([]);
  const [studentSessionsError,setStudentSessionsError]=useState('');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [weekday,setWeekday]=useState(1);
  const [windowId,setWindowId]=useState('');
  const [start,setStart]=useState('08:00');
  const [end,setEnd]=useState('18:00');
  const [timezone,setTimezone]=useState('America/Sao_Paulo');
  const [step,setStep]=useState(60);
  const [buffer,setBuffer]=useState(0);
  const [blockStart,setBlockStart]=useState('');
  const [blockId,setBlockId]=useState('');
  const [blockEnd,setBlockEnd]=useState('');
  const [blockReason,setBlockReason]=useState('');
  const [serviceId,setServiceId]=useState('');
  const [cancelPolicy,setCancelPolicy]=useState('');
  const [reschedulePolicy,setReschedulePolicy]=useState('');
  const [cancelBefore,setCancelBefore]=useState(24);
  const [priceConfirmed,setPriceConfirmed]=useState(false);
  const [agendaDate,setAgendaDate]=useState('');
  const [agendaRange,setAgendaRange]=useState<'upcoming'|'today'|'week'|'date'>('upcoming');
  const selectedDay=new URLSearchParams(location.search).get('dia');
  useEffect(()=>{
    if(selectedDay&&/^\d{4}-\d{2}-\d{2}$/.test(selectedDay)){
      setAgendaDate(selectedDay);
      setAgendaRange('date');
    }
  },[selectedDay]);
  const [agendaSettingsOpen,setAgendaSettingsOpen]=useState(false);
  const [extraWeekdays,setExtraWeekdays]=useState<number[]>([]);
  const ownerTraining=membership?.role==='owner'&&business?.profile?.primary_segment==='fitness'&&moduleIsActive(business,'training');
  const prepareOwner=useCallback(async()=>{if(ownerTraining)await fitnessApi.ensureOwnerTraining(store);},[store,ownerTraining]);
  const professional=status?.professionals.some(item=>item.user_id===user?.id&&item.active)===true;
  const selectedService=services.find(item=>item.id===serviceId);
  const selectedTerm=status?.terms.find(item=>item.service_id===serviceId);
  const isPublished=Boolean(selectedService?.active!==false&&selectedTerm?.published_at&&selectedTerm.price_confirmed);

  const reload=useCallback(async()=>{
    if(!store)return;
    await prepareOwner();
    const [nextStatus,nextServices]=await Promise.all([
      fitnessApi.status(store),
      businessApi.operate(store,'services.list',{limit:200}),
    ]);
    if(activeStore.current!==store)return;
    if(!Array.isArray(nextStatus.professionals)||!Array.isArray(nextStatus.windows)||!Array.isArray(nextStatus.blocks)||!Array.isArray(nextStatus.terms)||!Array.isArray(nextStatus.appointments))throw new Error('A agenda não retornou uma resposta válida.');
    setStatus(nextStatus);
    setServices(nextServices.items || []);
  },[store,prepareOwner]);

  useEffect(()=>{
    let current=true;
    setStatus(null);setServices([]);setError('');setNotice('');setAgendaDate('');setAgendaSettingsOpen(false);setExtraWeekdays([]);setLoading(true);
    if(!store){setLoading(false);return;}
    if(businessLoading)return;
    prepareOwner().then(()=>Promise.all([fitnessApi.status(store),businessApi.operate(store,'services.list',{limit:200})]))
      .then(([nextStatus,nextServices])=>{if(current){
        if(!Array.isArray(nextStatus.professionals)||!Array.isArray(nextStatus.windows)||!Array.isArray(nextStatus.blocks)||!Array.isArray(nextStatus.terms)||!Array.isArray(nextStatus.appointments))throw new Error('A agenda não retornou uma resposta válida.');
        setStatus(nextStatus);setServices(nextServices.items || []);
      }})
      .catch(cause=>{if(current)setError((cause as Error).message);})
      .finally(()=>{if(current)setLoading(false);});
    return()=>{current=false;};
  },[store,businessLoading,prepareOwner]);

  const reloadStudentSessions=useCallback(async()=>{
    if(!store)return;
    const result=await fitnessApi.listStudentSessions(store);
    if(activeStore.current!==store)return;
    if(!Array.isArray(result.students))throw new Error('O servidor não retornou os alunos Fitness esperados.');
    setStudentSessions(result.students);
  },[store]);

  useEffect(()=>{
    let current=true;
    setStudentSessions([]);setStudentSessionsError('');
    if(!store||loading||embeddedArea==='agenda-fitness')return;
    void fitnessApi.listStudentSessions(store).then(result=>{
      if(current){
        if(!Array.isArray(result.students))throw new Error('O servidor não retornou os alunos Fitness esperados.');
        setStudentSessions(result.students);
      }
    }).catch(cause=>{if(current)setStudentSessionsError((cause as Error).message);});
    return()=>{current=false;};
  },[store,user?.id,loading,embeddedArea]);

  const run=async(action:()=>Promise<unknown>,message:string):Promise<boolean>=>{
    if(busy)return false;
    setBusy(true);setError('');setNotice('');
    try{
      await action();
      try{await reload();if(activeStore.current===store)setNotice(message);}
      catch{if(activeStore.current===store)setNotice('O servidor confirmou a operação, mas o painel não conseguiu atualizar. Recarregue antes de repetir.');}
      return true;
    }
    catch(cause){if(activeStore.current===store)setError((cause as Error).message);return false;}
    finally{if(activeStore.current===store)setBusy(false);}
  };

  const saveWindow=(event:FormEvent)=>{
    event.preventDefault();
    if(start>=end){setError('O horário de término precisa ser posterior ao início.');return;}
    const targetDays=windowId?[weekday]:[...new Set([weekday,...extraWeekdays])];
    void run(async()=>{
      for(const dayIndex of targetDays){
        await fitnessApi.saveWindow({store,id:windowId||null,professional:user!.id,weekday:dayIndex,start,end,timezone,stepMinutes:step,bufferMinutes:buffer});
      }
    },targetDays.length>1?`Disponibilidade salva para ${targetDays.length} dias no servidor.`:'Disponibilidade salva no servidor.').then(saved=>{if(saved){setWindowId('');setExtraWeekdays([]);}});
  };
  const saveBlock=(event:FormEvent)=>{
    event.preventDefault();
    if(!blockStart||!blockEnd||blockStart>=blockEnd){setError('Informe um intervalo válido para o bloqueio.');return;}
    void run(()=>fitnessApi.saveBlock({store,id:blockId||null,professional:user!.id,starts:toUtc(blockStart),ends:toUtc(blockEnd),reason:blockReason.trim()}),'Bloqueio salvo no servidor.').then(saved=>{if(saved){setBlockId('');setBlockStart('');setBlockEnd('');setBlockReason('');}});
  };
  const editWindow=(item:FitnessWindow)=>{setWindowId(item.id);setWeekday(item.weekday);setExtraWeekdays([]);setStart(item.starts_local.slice(0,5));setEnd(item.ends_local.slice(0,5));setTimezone(item.timezone);setStep(item.step_minutes);setBuffer(item.buffer_minutes);};
  const editBlock=(item:FitnessBlock)=>{setBlockId(item.id);setBlockStart(toLocal(item.starts_at));setBlockEnd(toLocal(item.ends_at));setBlockReason(item.reason);};
  const disableWindow=(item:FitnessWindow)=>{if(!window.confirm('Desativar esta janela? Reservas existentes permanecem no histórico.'))return;void run(()=>fitnessApi.disableWindow(store,item.id),'Janela desativada no servidor.');};
  const deleteBlock=(item:FitnessBlock)=>{if(!window.confirm('Remover este bloqueio? O período poderá voltar a aparecer como disponível.'))return;void run(()=>fitnessApi.deleteBlock(store,item.id),'Bloqueio removido no servidor.');};
  const releaseStudentSession=(student:FitnessStudent)=>{
    if(!student.session_active||busy)return;
    if(!window.confirm(`Liberar uma nova sessão Fitness para ${student.name}? A sessão atual será revogada.`))return;
    void (async()=>{
      const released=await run(()=>fitnessApi.releaseStudentSession(store,student.client_id,'user_request'),'Sessão atual revogada. O aluno pode entrar novamente no portal.');
      if(!released)return;
      try{await reloadStudentSessions();setStudentSessionsError('');}
      catch(cause){setStudentSessionsError((cause as Error).message);}
    })();
  };
  const publish=(event:FormEvent)=>{
    event.preventDefault();
    if(!serviceId||!cancelPolicy.trim()||!reschedulePolicy.trim()||!priceConfirmed){setError('Confirme o serviço, o preço e as regras antes de publicar.');return;}
    void run(()=>fitnessApi.publishService({store,service:serviceId,cancelPolicy:cancelPolicy.trim(),reschedulePolicy:reschedulePolicy.trim(),cancelBeforeMinutes:cancelBefore*60,priceConfirmed:true}),'Serviço publicado no servidor.');
  };

  useEffect(()=>{if (!businessLoading && !loading && location.hash) { if(location.hash==='#configuracoes-agenda')setAgendaSettingsOpen(true); document.getElementById(location.hash.slice(1))?.scrollIntoView(); }},[businessLoading,loading,location.hash]);

  const areaHash=location.hash.slice(1);
  const area=embeddedArea||(['treinos','ofertas-fitness','agenda-fitness','nutricao','evolucao','alunos-fitness'].includes(areaHash)?areaHash:areaHash==='configuracoes-agenda'?'agenda-fitness':'inicio');
  const isFitness=business?.profile?.primary_segment==='fitness';
  if(businessLoading||loading)return <div className="business-workspace"><p role="status">Carregando agenda da academia…</p></div>;
  if(businessError||error&&!status)return <div className="business-workspace"><div className="business-message business-message--error" role="alert"><strong>Agenda indisponível</strong><p>{businessError||error}</p><button type="button" onClick={()=>{setLoading(true);void reload().catch(cause=>setError((cause as Error).message)).finally(()=>setLoading(false));}}>Tentar novamente</button></div></div>;
  if(!isFitness)return <div className="business-workspace"><section className="business-card"><h1>Agenda Fitness/Academia</h1><p>Este painel pertence ao segmento Fitness/Academia.</p><Link to="/admin/negocio">Ver segmento da loja</Link></section></div>;
  const appointments=(status?.appointments||[]).filter(item=>Number.isFinite(Date.parse(item.starts_at))).slice().sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
  const today=fitnessSlotDay(new Date().toISOString());
  const endOfWeek=fitnessSlotDay(new Date(Date.now()+6*86400000).toISOString());
  const visibleAppointments=appointments.filter(item=>{
    const day=fitnessSlotDay(item.starts_at);
    if(agendaRange==='date')return day===agendaDate;
    if(agendaRange==='today')return day===today;
    if(['cancelled','completed'].includes(item.status)||Date.parse(item.starts_at)<Date.now())return false;
    return agendaRange!=='week'||day<=endOfWeek;
  });
  return <div className="business-workspace fitness-admin">
    <header hidden={Boolean(embeddedArea)} className="business-heading"><div><span className="eyebrow">FITNESS/ACADEMIA</span><h1>Fitness da loja</h1><InfoHint label="Sobre Agenda do Personal Trainer">Defina a disponibilidade real e publique serviços somente depois de confirmar as condições.</InfoHint></div><Link className="secondary-button" to="/admin/operacao?tab=services">Gerenciar serviços</Link></header>
    {error&&<div className="business-message business-message--error" role="alert"><strong>Não foi possível concluir</strong><p>{error}</p></div>}
    {notice&&<div className="business-message" role="status">{notice}</div>}
    <nav hidden={Boolean(embeddedArea)} className="fitness-area-nav" aria-label="Áreas do Fitness">{[['inicio','Início'],['treinos','Treinos'],['evolucao','Alunos e evolução'],['agenda-fitness','Agenda'],['ofertas-fitness','Vendas e ofertas'],...(moduleIsActive(business,'nutrition')?[['nutricao','Nutrição']]:[]),['alunos-fitness','Equipe e acesso']].filter(([id])=>!['treinos','evolucao','ofertas-fitness'].includes(id)||moduleIsActive(business,'training')).map(([id,label])=><a key={id} href={`#${id}`} aria-current={area===id?'page':undefined}>{label}</a>)}</nav>
    {area==='inicio'&&<section className="business-card"><h2>Sua rotina, por próximo passo</h2><p>Prepare a ficha, aprove a versão e escolha entre atribuir ao aluno ou criar uma oferta.</p><div className="fitness-journey-start"><a href="#treinos"><strong>Criar e atribuir treinos</strong><span>Modelos, dias A–G e revisão profissional.</span></a><a href="/admin/operacao?tab=clients"><strong>Cadastrar alunos</strong><span>Cadastro e vínculo de acesso são etapas distintas.</span></a><a href="#ofertas-fitness"><strong>Ofertas e pagamentos</strong><span>Pedido, confirmação e entrega separados.</span></a><a href="#agenda-fitness"><strong>Agenda individual</strong><span>Próximos atendimentos e disponibilidade.</span></a></div></section>}
    {moduleIsActive(business,'appointments')&&<section hidden={area!=='agenda-fitness'} id="agenda-fitness" className="business-card fitness-agenda" aria-labelledby="fitness-agenda-title">
      <div className="business-card-heading"><div><h2 id="fitness-agenda-title">Agenda</h2><p className="business-muted">Horário de Brasília.</p></div><a href="#configuracoes-agenda" className="secondary-button" onClick={()=>setAgendaSettingsOpen(true)}>Disponibilidade e bloqueios</a></div>
      <div className="business-actions" aria-label="Período da agenda">
        <button type="button" className="secondary-button" aria-pressed={agendaRange==='upcoming'} onClick={()=>{setAgendaRange('upcoming');setAgendaDate('');}}>Próximos</button>
        <button type="button" className="secondary-button" aria-pressed={agendaRange==='today'} onClick={()=>{setAgendaRange('today');setAgendaDate(today);}}>Hoje</button>
        <button type="button" className="secondary-button" aria-pressed={agendaRange==='week'} onClick={()=>{setAgendaRange('week');setAgendaDate('');}}>7 dias</button>
        <label className="fitness-agenda-date">Consultar dia <input type="date" value={agendaDate} onChange={event=>{setAgendaDate(event.target.value);setAgendaRange(event.target.value?'date':'upcoming');}}/></label>
      </div>
      {visibleAppointments.length?<ul className="fitness-agenda-list">{visibleAppointments.map(item=><li key={item.id}>
        <strong>{new Date(item.starts_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · {String(services.find(service=>service.id===item.service_id)?.name||'Serviço')}</strong>
        {item.client_id&&studentSessions.find(student=>student.client_id===item.client_id)&&<span>{studentSessions.find(student=>student.client_id===item.client_id)?.name}</span>}
        <span>Situação: {appointmentStatus[item.status]||item.status}</span>
        {embeddedArea&&item.client_id&&moduleIsActive(business,'clients')&&<Link className="secondary-button" to={`/admin/fitness/pessoas?person=${encodeURIComponent(item.client_id)}`}>Abrir ficha do aluno</Link>}
      </li>)}</ul>:<p className="business-muted">{(agendaRange==='date'||agendaRange==='today')?'Nenhum atendimento neste dia entre os registros carregados.':'Nenhum próximo atendimento no período entre os registros carregados.'}</p>}
      {appointments.length>=200&&<p className="business-muted">A consulta retorna até 200 registros; outros atendimentos podem não aparecer.</p>}
      {moduleIsActive(business,'training')&&<p><a href="#ofertas-fitness">Consultar pedidos e ofertas Fitness</a> · Um pedido não significa que o horário esteja confirmado.</p>}
    </section>}
    <section hidden={area!=='alunos-fitness'} className="business-card"><div className="business-card-heading"><h2>Perfil profissional</h2><span className={`business-badge ${professional?'is-active':''}`}>{professional?'Ativo':'Pendente'}</span></div><p>{professional?'Sua conta é responsável pelos atendimentos desta loja. O registro profissional pode ser atualizado em Gerenciar serviços.':'Ative sua conta como Personal Trainer desta loja antes de oferecer horários.'}</p>{!professional&&<button className="primary-button" disabled={busy||!user} onClick={()=>void run(()=>fitnessApi.setProfessional(store,user!.id,true),'Perfil profissional ativado no servidor.')}>Ativar meu perfil profissional</button>}</section>

    {!embeddedArea&&moduleIsActive(business,'training')&&<div id="treinos" hidden={area!=='treinos'}><FitnessWorkouts key={store} store={store} professional={professional}/></div>}
    {!embeddedArea&&moduleIsActive(business,'training')&&<div hidden={area!=='ofertas-fitness'} id="ofertas-fitness"><FitnessOffersAdmin store={store}/></div>}
    {!embeddedArea&&moduleIsActive(business,'nutrition')&&<div id="nutricao" hidden={area!=='nutricao'}><FitnessNutrition key={store} store={store} editor/></div>}
    <div hidden={area!=='agenda-fitness'} id="configuracoes-agenda"><SmoothCollapse className="business-card" variant="bare" open={agendaSettingsOpen} onOpenChange={setAgendaSettingsOpen} keepMounted title="Configurar disponibilidade e bloqueios"><div className="fitness-admin-grid">
      <section className="business-card">
        <h2>Disponibilidade semanal</h2><InfoHint label="Sobre Disponibilidade semanal">Defina o fuso local. O intervalo entre sessões é aplicado pelo servidor.</InfoHint>
        <form className="business-form-grid" onSubmit={saveWindow}>
          <label>Dia da semana<select value={weekday} onChange={e=>setWeekday(Number(e.target.value))}>{weekDays.map((day,index)=><option key={day} value={index}>{day}</option>)}</select></label>
          <label>Fuso horário<select value={timezone} onChange={e=>setTimezone(e.target.value)}><option value="America/Sao_Paulo">Brasília / São Paulo</option><option value="America/Manaus">Manaus</option><option value="America/Belem">Belém</option><option value="America/Recife">Recife</option><option value="America/Bahia">Bahia</option></select></label>
          <label>Início<input required type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
          <label>Término<input required type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
          <label>Passo entre horários (min)<input required type="number" min="5" max="240" value={step} onChange={e=>setStep(Number(e.target.value))}/></label>
          <label>Intervalo após sessão (min)<input required type="number" min="0" max="120" value={buffer} onChange={e=>setBuffer(Number(e.target.value))}/></label>
          {!windowId&&<fieldset className="fitness-wide fitness-weekday-batch"><legend>Aplicar este mesmo horário também em (opcional)</legend><div className="fitness-student-days">{['D','S','T','Q','Q','S','S'].map((short,index)=><label key={weekDays[index]} title={weekDays[index]}><input type="checkbox" aria-label={`Aplicar também em ${weekDays[index]}`} checked={index===weekday||extraWeekdays.includes(index)} disabled={index===weekday} onChange={e=>setExtraWeekdays(current=>e.target.checked?[...new Set([...current,index])]:current.filter(d=>d!==index))}/><span>{short}</span></label>)}</div><div className="fitness-appointment-actions"><button type="button" className="secondary-button" onClick={()=>setExtraWeekdays([1,2,3,4,5].filter(d=>d!==weekday))}>Seg a Sex</button><button type="button" className="secondary-button" onClick={()=>setExtraWeekdays([1,2,3,4,5,6].filter(d=>d!==weekday))}>Seg a Sáb</button>{extraWeekdays.length>0&&<button type="button" className="secondary-button" onClick={()=>setExtraWeekdays([])}>Só este dia</button>}</div></fieldset>}
          <div className="business-actions"><button className="primary-button" disabled={busy||!professional}>{windowId?'Atualizar disponibilidade':'Salvar disponibilidade'}</button>{windowId&&<button type="button" className="secondary-button" onClick={()=>{setWindowId('');setExtraWeekdays([]);}}>Cancelar edição</button>}</div>
        </form>
        {status?.windows.some(item=>item.active)?<ul className="fitness-records">{status.windows.filter(item=>item.active).map(item=><li key={item.id}><strong>{weekDays[item.weekday]||`Dia ${item.weekday}`}</strong><span>{item.starts_local.slice(0,5)}–{item.ends_local.slice(0,5)} · {item.timezone} · passo {item.step_minutes} min · intervalo {item.buffer_minutes} min</span><div className="fitness-appointment-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>editWindow(item)}>Editar</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>disableWindow(item)}>Desativar</button></div></li>)}</ul>:<p className="business-muted">Nenhum horário configurado.</p>}
      </section>
      <section className="business-card">
        <h2>Folgas e compromissos</h2><InfoHint label="Sobre Folgas e compromissos">Bloqueios retiram horários da vitrine. Reservas existentes continuam no histórico.</InfoHint>
        <form className="business-form-grid" onSubmit={saveBlock}>
          <label>Início<input required type="datetime-local" value={blockStart} onChange={e=>setBlockStart(e.target.value)}/></label>
          <label>Fim<input required type="datetime-local" value={blockEnd} onChange={e=>setBlockEnd(e.target.value)}/></label>
          <label className="fitness-wide">Motivo administrativo<input required maxLength={120} value={blockReason} onChange={e=>setBlockReason(e.target.value)} placeholder="Ex.: folga"/></label>
          <div className="business-actions"><button className="primary-button" disabled={busy||!professional}>{blockId?'Atualizar bloqueio':'Bloquear período'}</button>{blockId&&<button type="button" className="secondary-button" onClick={()=>setBlockId('')}>Cancelar edição</button>}</div>
        </form>
        {status?.blocks.length?<ul className="fitness-records">{status.blocks.map(item=><li key={item.id}><strong>{dateTime(item.starts_at)} a {dateTime(item.ends_at)}</strong><span>{item.reason}</span><div className="fitness-appointment-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>editBlock(item)}>Editar</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>deleteBlock(item)}>Remover</button></div></li>)}</ul>:<p className="business-muted">Nenhum bloqueio registrado.</p>}
      </section>
    </div></SmoothCollapse></div>
    <section hidden={area!=='ofertas-fitness'} className="business-card"><h2>Publicar acompanhamento</h2><InfoHint label="Sobre Publicar acompanhamento">Cadastre o serviço no painel antes de publicá-lo. Nenhuma cobrança é feita pela agenda.</InfoHint><form className="business-form-grid" onSubmit={publish}><label>Serviço<select required value={serviceId} onChange={e=>{setServiceId(e.target.value);setPriceConfirmed(false);const term=status?.terms.find(item=>item.service_id===e.target.value);setCancelPolicy(term?.cancel_policy||'');setReschedulePolicy(term?.reschedule_policy||'');setCancelBefore((term?.cancel_before_minutes||1440)/60);}}><option value="">Selecione</option>{services.filter(item=>item.active!==false&&item.kind==='training').map(item=><option value={item.id} key={item.id}>{String(item.name)} · {money(item.price_cents)}</option>)}</select></label><div className="fitness-price">{selectedService?<><strong>Preço registrado: {money(selectedService.price_cents)}</strong><span>{isPublished?'Publicado':'Não publicado'}</span></>:<span>Selecione um serviço de treino ativo.</span>}</div><label className="fitness-wide">Regra de cancelamento<textarea required maxLength={1000} value={cancelPolicy} onChange={e=>setCancelPolicy(e.target.value)} placeholder="Informe a regra definida pelo negócio."/></label><label className="fitness-wide">Regra de reagendamento<textarea required maxLength={1000} value={reschedulePolicy} onChange={e=>setReschedulePolicy(e.target.value)} placeholder="Informe a regra definida pelo negócio."/></label><label>Antecedência mínima para cancelar (horas)<input required type="number" min="0" max="168" value={cancelBefore} onChange={e=>setCancelBefore(Number(e.target.value))}/></label><label className="fitness-check"><input type="checkbox" checked={priceConfirmed} onChange={e=>setPriceConfirmed(e.target.checked)}/><span>Conferi o preço deste serviço com o responsável.</span></label><div className="business-actions"><button className="primary-button" disabled={busy||!professional||!selectedService||!priceConfirmed}>Publicar condições</button></div></form></section>
    {moduleIsActive(business,'training')&&<section hidden={area!=='alunos-fitness'} id="alunos-fitness" className="business-card" aria-labelledby="fitness-student-sessions-title">
      <h2 id="fitness-student-sessions-title">Alunos e sessões Fitness</h2>
      <p>Consultar e liberar sessões exige uma sessão Admin com MFA validada. Liberar a troca revoga a sessão atual e permite que o aluno entre de novo no portal.</p>
      {studentSessionsError?<div className="business-message business-message--error" role="alert"><p>{studentSessionsError.includes('FITNESS_ADMIN_MFA_REQUIRED')?'Valide o MFA (AAL2) no Admin para consultar ou liberar sessões de alunos.':'Não foi possível consultar as sessões dos alunos. Tente novamente; se o problema continuar, solicite suporte para verificar a configuração da loja.'}</p>{studentSessionsError.includes('FITNESS_ADMIN_MFA_REQUIRED')&&<FitnessSecondFactor onVerified={()=>{setStudentSessionsError('');void reloadStudentSessions().catch(cause=>setStudentSessionsError((cause as Error).message));}}/>}<button type="button" className="secondary-button" disabled={busy} onClick={()=>{setStudentSessionsError('');void reloadStudentSessions().catch(cause=>setStudentSessionsError((cause as Error).message));}}>Tentar novamente</button></div>
      :studentSessions.length===0?<p className="business-muted">Nenhum aluno cadastrado nesta loja.</p>
      :<ul className="fitness-records">{studentSessions.map(student=><li key={student.client_id}><strong>{student.name}</strong><span>{student.session_active?'Sessão autorizada':'Sem sessão ativa'}</span>{student.session_active&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>releaseStudentSession(student)}>Liberar troca de sessão</button>}</li>)}</ul>}
    </section>}
    {!embeddedArea&&moduleIsActive(business,'training')&&<div hidden={area!=='evolucao'}><FitnessProfessionalFollowup key={store} store={store}/></div>}
    {area==='alunos-fitness'&&<section className="business-card"><h2>Equipe e permissões</h2><p>O proprietário usa a própria conta para Treinamento, com CREF informativo e opcional. Nutrição exige perfil próprio, CRN e autorização do aluno.</p><Link className="secondary-button" to="/admin/operacao?tab=services">Conferir profissionais e serviços</Link></section>}
  </div>;
}

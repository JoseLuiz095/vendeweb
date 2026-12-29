import { fitnessOffersApi,type FitnessOfferOrder } from '../services/fitnessOffersApi';
import { professionalCredential } from '../utils/professionalCredential';
import { InfoHint } from '../components/ui/InfoHint';
import { SupabaseHttpError } from '../lib/supabaseRest';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Link2 } from 'lucide-react';
import { fitnessApi, type FitnessStudent, type FitnessWorkout } from '../services/fitnessApi';
import { FitnessWorkoutEditor } from './FitnessWorkoutEditor';
import { FitnessWorkoutSession } from './FitnessWorkoutSession';
import { FitnessWorkoutPdfButton } from '../fitness/FitnessWorkoutPdfButton';
import { buildStudentPortalInviteLink } from '../fitness/workoutQuickPresets';
import { FitnessFirstWorkout } from '../fitness/FitnessFirstWorkout';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

const newWorkout=():FitnessWorkout=>({id:'',title:'',level:'basic',source:'custom',status:'draft',description:'',approved_at:null,exercises:[]});

const levels: Record<FitnessWorkout['level'],string> = { basic:'Básico',medium:'Médio',advanced:'Avançado' };

export function FitnessWorkouts({store,professional,professionalPortal=false,contextClient:requestedClient,startNew=false,focusedWorkout,linked,studentUser,phone,onFocusWorkout,deliveryOrder,onDelivered}:{store:string;professional:boolean;professionalPortal?:boolean;contextClient?:string;startNew?:boolean;focusedWorkout?:string;linked?:boolean|null;studentUser?:string;phone?:string;onFocusWorkout?:(id:string)=>void;deliveryOrder?:Pick<FitnessOfferOrder,'id'|'client_id'|'student_name'|'offer_name'>;onDelivered?:()=>Promise<void>}) {
  const contextClient=professionalPortal||deliveryOrder?undefined:requestedClient;
  const [deliveryReceipts,setDeliveryReceipts]=useState<Record<string,'assigned'|'superseded'>>({});
  const [deliveryReadFailed,setDeliveryReadFailed]=useState(false);
  const [deliveryChecked,setDeliveryChecked]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const inFlight=useRef(false);
  const [reviewed,setReviewed]=useState<Record<string,boolean>>({});
  const [workouts,setWorkouts]=useState<FitnessWorkout[]>([]);
  const [students,setStudents]=useState<FitnessStudent[]>([]);
  const [selectedStudent,setSelectedStudent]=useState<Record<string,string>>({});
  const [editing,setEditing]=useState<FitnessWorkout|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [search,setSearch]=useState('');
  const [levelFilter,setLevelFilter]=useState<'all'|FitnessWorkout['level']>('all');
  const activeStore=useRef(store); activeStore.current=store;
  const initialFocus=useRef(focusedWorkout);
  const visibleWorkouts=workouts.filter(workout=>focusedWorkout?workout.id===focusedWorkout:(levelFilter==='all'||workout.level===levelFilter) && `${workout.title} ${workout.description}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));

  const reload=useCallback(async()=>{
    const [nextWorkouts,nextStudents]=await Promise.all([fitnessApi.listWorkouts(store),fitnessApi.listStudents(store)]);
    if(!Array.isArray(nextWorkouts)||!Array.isArray(nextStudents.students))throw new Error('O servidor não retornou as fichas e os alunos esperados.');
    if(activeStore.current!==store)return;
    setWorkouts(nextWorkouts);
    setStudents(nextStudents.students);
    return nextWorkouts;
  },[store]);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');setNotice('');setWorkouts([]);setStudents([]);setEditing(null);setSelectedStudent({});setSearch('');setLevelFilter('all');setBusy(false);
    void Promise.all([fitnessApi.listWorkouts(store),fitnessApi.listStudents(store)])
      .then(([nextWorkouts,nextStudents])=>{
        if(!Array.isArray(nextWorkouts)||!Array.isArray(nextStudents.students))throw new Error('O servidor não retornou as fichas e os alunos esperados.');
        if(active){setWorkouts(nextWorkouts);setStudents(nextStudents.students);if(startNew&&professional&&!initialFocus.current)setEditing(newWorkout());}
      })
      .catch(cause=>{if(active)setError((cause as Error).message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[store,startNew,professional]);

  useEffect(()=>{
    setDeliveryReceipts({});
    setDeliveryReadFailed(false);
    setDeliveryChecked(false);
    if(!contextClient||!professional)return;
    let active=true;
    void fitnessApi.activeAssignments(store,contextClient)
      .then(rows=>{
        if(!Array.isArray(rows))throw new Error('Resposta de atribuições inválida.');
        if(active){
          setDeliveryReceipts(Object.fromEntries(rows.map(row=>[`${store}:${contextClient}:${row.workout_id}`,row.superseded_at?'superseded':'assigned'])));
          setDeliveryChecked(true);
        }
      })
      .catch(()=>{if(active)setDeliveryReadFailed(true);});
    return()=>{active=false;};
  },[store,contextClient,professional,refresh]);

  const run=async(action:()=>Promise<unknown>,success:string):Promise<boolean>=>{
    if(inFlight.current)return false;
    inFlight.current=true;
    setBusy(true);setError('');setNotice('');
    try{
      await action();
      try{await reload();if(activeStore.current===store)setNotice(success);}
      catch{if(activeStore.current===store)setError('A operação foi confirmada pelo servidor, mas a lista não atualizou. Recarregue antes de repetir.');}
      return activeStore.current===store;
    }catch(cause){if(activeStore.current===store)setError((cause as Error).message);return false;}
    finally{inFlight.current=false;if(activeStore.current===store)setBusy(false);}
  };
  const copyWorkout=async(workout:FitnessWorkout)=>{
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try {
      const revision=await fitnessApi.reviseWorkout(store,workout.id);
      if(contextClient&&activeStore.current===store)onFocusWorkout?.(revision.id);
      try {
        const updated=await reload();
        if(activeStore.current!==store||!updated)return;
        const copy=updated.find(item=>item.id===revision.id);
        if(contextClient&&copy?.status==='draft')setEditing(copy);
        setNotice('Nova versão criada como rascunho. A versão aprovada foi preservada.');
      }
      catch {if(activeStore.current===store)setError('A cópia foi criada no servidor, mas a lista não atualizou. Recarregue antes de repetir.');}
    } catch(cause) {
      if(activeStore.current!==store)return;
      if(cause instanceof SupabaseHttpError && cause.status===404 && (cause.details==='PGRST202' || /could not find the function[^\n]*food_fitness_workout_revision_v1/i.test(cause.message))) {
        setEditing({...workout,id:'',source:'custom',status:'draft',is_private_template:false,approved_at:null,exercises:workout.exercises.map(exercise=>({...exercise,id:crypto.randomUUID()}))});
      } else setError((cause as Error).message);
    } finally {if(activeStore.current===store)setBusy(false);}
  };
  const copyStudentPortal=async()=>{
    try{
      await navigator.clipboard.writeText(buildStudentPortalInviteLink(window.location.origin,store));
      setNotice('Link do portal do aluno copiado. Envie ao aluno para acessar a ficha.');
    }catch{
      setError('Não foi possível copiar o link automaticamente neste navegador.');
    }
  };
  const saveEdit=(draft:FitnessWorkout)=>{
    void run(async()=>{
      const saved=await fitnessApi.saveWorkout(store,draft);
      if(contextClient&&saved?.id&&activeStore.current===store)onFocusWorkout?.(saved.id);
    },'Ficha em rascunho salva no servidor.').then(saved=>{if(saved)setEditing(null);});
  };
  if(editing) return <section className="business-card fitness-workouts" aria-label="Editor de ficha">
    {error && <div className="business-message business-message--error" role="alert">{error.includes('Campos não permitidos no exercício') ? 'O servidor desta loja ainda não aceita os detalhes da ficha. Nenhum dado foi salvo; mantenha a ficha aberta enquanto a compatibilidade é corrigida.' : error}</div>}
    {contextClient&&<p className="business-muted">Esta ficha está sendo preparada para o aluno selecionado. A atribuição ocorre após a revisão e a autorização.</p>}
    <FitnessWorkoutEditor key={editing.id || 'new'} workout={editing} busy={busy} onSave={saveEdit} onCancel={()=>setEditing(null)}/>
  </section>;

  const contextualStudent=students.find(student=>student.client_id===contextClient);
  const recipients=contextClient?(contextualStudent?[contextualStudent]:[]):students;
  const journeyWorkout=focusedWorkout
    ? workouts.find(item=>item.id===focusedWorkout)
    : [...workouts].reverse().find(item=>deliveryReceipts[`${store}:${contextClient}:${item.id}`]==='assigned');
  const journeyReceipt=deliveryReceipts[`${store}:${contextClient}:${journeyWorkout?.id}`];
  return <section className="business-card fitness-workouts" aria-label="Fichas de treino">
    {contextClient&&<div className="fitness-delivery-context"><Link to={`/admin/fitness/pessoas?${new URLSearchParams({person:contextClient,...(focusedWorkout?{ficha:focusedWorkout}:{})})}`}>Voltar à página do aluno</Link>{contextualStudent&&<p>Preparando treino para <strong>{contextualStudent.name}</strong></p>}{!loading&&!contextualStudent&&<p>Para atribuir, confira o vínculo e a autorização de treino deste aluno.</p>}</div>}
    {deliveryOrder&&<div className="fitness-delivery-context"><strong>Entrega de {deliveryOrder.student_name||'aluno vinculado'} · {deliveryOrder.offer_name}</strong><p>Prepare um rascunho ou escolha uma versão própria aprovada abaixo. A entrega exige a autorização ativa da pessoa e o perfil do profissional contratado.</p></div>}
    <h2>Fichas de treino</h2><p>Crie a ficha e salve como rascunho. Após a revisão e aprovação profissional, {professionalPortal?'atribua ao aluno autorizado. As ofertas de venda são gerenciadas pela loja.':'escolha entre atribuir a um aluno ou criar uma oferta para venda.'}</p>{!professional&&<p className="business-message">Para criar, revisar ou atribuir fichas, ative seu perfil profissional nesta página e confira seu cadastro.</p>}
    <InfoHint label="Sobre Fichas de treino">Modelos genéricos para revisão. O Personal Trainer deve conferir, ajustar ao aluno e aprovar antes de atribuir. Estas fichas não são prescrição individualizada.</InfoHint>
    {error&&<div className="business-message business-message--error" role="alert">{error} <button type="button" onClick={()=>void reload().catch(cause=>setError((cause as Error).message))}>Tentar novamente</button></div>}
    {notice&&<div className="business-message" role="status">{notice}</div>}
    {deliveryReadFailed&&<p role="status">Histórico de atribuições indisponível. Atualize para conferir as fichas já entregues.</p>}
    {contextClient&&<FitnessFirstWorkout
      key={`${store}:${contextClient}:${journeyWorkout?.id||''}`}
      store={store}
      workout={journeyWorkout}
      authorized={Boolean(contextualStudent)}
      linked={linked}
      studentUser={studentUser}
      assigned={journeyReceipt==='assigned'}
      superseded={journeyReceipt==='superseded'}
      assignmentKnown={deliveryChecked}
      phone={phone}
      refresh={refresh}
      onRefresh={()=>{setRefresh(value=>value+1);void reload().catch(cause=>setError((cause as Error).message));}}
    />}
    {focusedWorkout&&<button type="button" className="secondary-button" onClick={()=>onFocusWorkout?.('')}>Ver todas as fichas e modelos</button>}
    {loading?<p role="status">Consultando fichas no servidor…</p>:<>
      <div className="fitness-appointment-actions"><button type="button" className="primary-button" disabled={busy||!professional} onClick={()=>setEditing(newWorkout())}>Criar ficha de treino</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={()=>void run(()=>fitnessApi.seedWorkouts(store),'Modelos Básico, Médio e Avançado preparados como rascunho no servidor.')}>Preparar três fichas em rascunho</button></div>
      {!contextClient&&<SmoothCollapse variant="bare" title="Acesso dos alunos"><section aria-label="Acesso Fitness dos alunos">
        <h3>Acesso dos alunos</h3>
        <p className="business-muted">Cada sessão é limitada ao aluno e a esta loja. A liberação exige uma sessão Admin com MFA.</p>
        {students.length===0?<p className="business-muted">Nenhum aluno cadastrado nesta loja.</p>:<div className="fitness-workout-list">{students.map(student=><article className="fitness-workout-card" key={student.client_id}>
          <div className="business-card-heading"><h4>{student.name}</h4><span className="business-badge">{student.session_active?'Sessão ativa':'Sem sessão ativa'}</span></div>
          {student.session_active&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>{
            if(!window.confirm('Revogar a sessão Fitness de '+student.name+' e liberar uma nova entrada no portal?'))return;
            void run(()=>fitnessApi.releaseStudentSession(store,student.client_id,'lost_device'),'Sessão revogada. O aluno precisa entrar novamente no portal.');
          }}>Revogar e liberar troca de sessão</button>}
        </article>)}</div>}
      </section></SmoothCollapse>}
      <div className="fitness-discovery"><label className="fitness-catalog-search">Buscar ficha<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Nome ou descrição" /></label><label className="fitness-type-select">Nível<select value={levelFilter} onChange={event=>setLevelFilter(event.target.value as typeof levelFilter)}><option value="all">Todos</option><option value="basic">Básico</option><option value="medium">Médio</option><option value="advanced">Avançado</option></select></label></div>
      {workouts.length===0?<p className="business-muted">Nenhuma ficha cadastrada nesta loja.</p>:visibleWorkouts.length===0?<p className="business-muted">Nenhuma ficha corresponde à busca.</p>:<div className="fitness-workout-list">{visibleWorkouts.map(workout=><article className="fitness-workout-card" key={workout.id}>
        <div className="business-card-heading"><h3>{levels[workout.level]} · {workout.title}</h3><span className="business-badge">{workout.is_private_template?'Modelo particular':workout.status==='approved'?(contextClient?(deliveryReceipts[`${store}:${contextClient}:${workout.id}`]==='superseded'?'Substituída':deliveryReceipts[`${store}:${contextClient}:${workout.id}`]?'Entregue':!deliveryChecked?'Aprovada':'Pronta para atribuir'):'Aprovada'):'Rascunho · aguardando revisão'}</span></div>
        <div className="fitness-appointment-actions"><FitnessWorkoutPdfButton workout={workout} scope={store+':'+workout.id} disabled={busy}/>{workout.status==='approved'&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>void copyStudentPortal()}><Link2 size={16} aria-hidden="true"/><span>Copiar link do portal</span></button>}</div><p className="business-muted">{workout.exercises.length} {workout.exercises.length===1?'exercício':'exercícios'}</p><SmoothCollapse variant="bare" title="Ver detalhes e exercícios"><p>{workout.description}</p>{workout.professional&&<p className="business-provider">Responsável: <strong>{workout.professional.name}</strong>{professionalCredential(workout.professional.council, workout.professional.registration)}</p>}
        <ol>{workout.exercises.map(exercise=><li key={exercise.id}><strong>{exercise.name}</strong><span>{exercise.sets} séries · {exercise.repetitions} repetições · {exercise.rest_seconds}s de descanso</span><span>Carga/esforço: {exercise.load_or_effort}</span><span>Instruções: {exercise.instructions}</span><span>Alternativa: {exercise.alternative}</span></li>)}</ol></SmoothCollapse>
        {workout.status==='draft'&&<div className="fitness-appointment-actions"><button type="button" className="secondary-button" disabled={busy||!professional} onClick={()=>setEditing({...workout,exercises:workout.exercises.map(exercise=>({...exercise}))})}>Revisar e editar</button>{!workout.is_private_template&&<button type="button" className="primary-button" disabled={busy||!professional} onClick={()=>void run(()=>fitnessApi.approveWorkout(store,workout.id),'Ficha aprovada pelo Personal Trainer no servidor.')}>Aprovar após revisão profissional</button>}</div>}
        {workout.is_private_template&&<button type="button" className="secondary-button" disabled={busy||!professional} onClick={()=>void copyWorkout(workout)}>Usar como modelo</button>}
        {professional&&!deliveryOrder&&!workout.is_private_template&&<SmoothCollapse variant="bare" title="Salvar cópia como modelo particular">
          <form className="fitness-appointment-actions" onSubmit={event=>{
            event.preventDefault();
            const title=String(new FormData(event.currentTarget).get('title')||'').trim();
            if(title.length<2){setError('Informe pelo menos dois caracteres no nome do modelo.');return;}
            void run(()=>fitnessApi.saveWorkoutTemplate(store,workout.id,title),'Modelo particular salvo.');
          }}>
            <label>Nome do modelo<input name="title" required minLength={2} maxLength={120}/></label>
            <p>Confira o texto dos exercícios antes de reutilizar a ficha com outro aluno.</p>
            <button className="secondary-button" disabled={busy}>Salvar modelo particular</button>
          </form>
        </SmoothCollapse>}
        {workout.status==='approved'&&<button type="button" className="secondary-button" disabled={busy||!professional} onClick={()=>void copyWorkout(workout)}>{contextClient?'Usar como modelo':'Criar cópia para adaptar'}</button>}
        {workout.status==='approved'&&deliveryOrder&&<div className="fitness-delivery-context"><p>Destinatário: <strong>{deliveryOrder.student_name||'Pessoa desta contratação'}</strong></p><label className="fitness-check"><input type="checkbox" disabled={busy} checked={Boolean(reviewed[workout.id])} onChange={e=>setReviewed(v=>({...v,[workout.id]:e.target.checked}))}/>Revisei esta versão e confirmei sua adequação ao atendimento desta pessoa.</label><button type="button" className="primary-button" disabled={busy||!reviewed[workout.id]} onClick={()=>void run(()=>fitnessOffersApi.deliverWorkout(store,deliveryOrder.id,workout.id,Boolean(reviewed[workout.id])),'Entrega confirmada pelo servidor.').then(async delivered=>{if(delivered)await onDelivered?.()})}>Disponibilizar esta versão para {deliveryOrder.student_name||'o aluno'}</button></div>}
        {workout.status==='approved'&&!deliveryOrder&&<div className="fitness-appointment-actions"><p className="business-muted">Para um aluno: revise a ficha individualmente e selecione uma conta vinculada. {professionalPortal?'As ofertas são gerenciadas pela loja.':'Para vender: crie uma oferta separada.'}</p>{!professionalPortal&&!contextClient&&<a className="secondary-button" href="/admin/fitness/loja">Preparar oferta na minha loja</a>}{!contextClient&&students.length===0&&<p>{professionalPortal?'Nenhum aluno disponível. Solicite à loja o cadastro e o vínculo da conta do aluno.':<>Nenhum aluno disponível. <a href="/admin/operacao?tab=clients">Cadastrar aluno</a> e vincular sua conta são etapas separadas.</>}</p>}{!contextClient&&<label>Aluno<select value={selectedStudent[workout.id]??''} onChange={event=>setSelectedStudent(current=>({...current,[workout.id]:event.target.value}))}><option value="">Selecione um aluno com conta vinculada</option>{recipients.map(student=><option value={student.client_id} key={student.client_id}>{student.name}</option>)}</select></label>}<button type="button" className="secondary-button" disabled={busy||!professional||!(contextClient?contextualStudent:selectedStudent[workout.id])||Boolean(contextClient&&(!deliveryChecked||deliveryReceipts[`${store}:${contextClient}:${workout.id}`]))} onClick={()=>{
          const student=recipients.find(item=>item.client_id===(contextClient||selectedStudent[workout.id]));
          if(!student||!window.confirm(`Atribuir a ficha ${workout.title} a ${student.name} após revisão individual?`))return;
          void run(async()=>{
            try {
              await fitnessApi.assignWorkout(store,workout.id,student.client_id);
            } catch (cause) {
              if(contextClient&&activeStore.current===store){
                setDeliveryChecked(false);
                setRefresh(value=>value+1);
                void reload().catch(()=>{});
              }
              throw cause;
            }
            if(activeStore.current===store){
              setDeliveryReceipts(current=>({...current,[`${store}:${student.client_id}:${workout.id}`]:'assigned'}));
              if(contextClient){
                onFocusWorkout?.(workout.id);
                setRefresh(value=>value+1);
              }
            }
          },'Ficha atribuída ao aluno no servidor.');
        }}>Atribuir ficha</button></div>}
      </article>)}</div>}
    </>}
  </section>;
}

export function FitnessStudentWorkouts({store,accessToken,studentUserId}:{store:string;accessToken?:string;studentUserId?:string}) {
  const [reviewed,setReviewed]=useState<Record<string,boolean>>({});
  const [workouts,setWorkouts]=useState<FitnessWorkout[]>([]);
  const [loading,setLoading]=useState(true);
  const [selectedWorkout,setSelectedWorkout]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');setWorkouts([]);setSelectedWorkout('');
    void fitnessApi.listStudentWorkouts(store,accessToken)
      .then(rows=>{if(!Array.isArray(rows))throw new Error('Resposta inválida do servidor.');if(active)setWorkouts(rows);})
      .catch(cause=>{if(active)setError((cause as Error).message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[store,accessToken]);
  const workout=workouts.find(item=>item.id===selectedWorkout)||workouts[0];
  return <section className="business-card fitness-workouts" aria-label="Minhas fichas de treino">
    <h2>Minhas fichas de treino</h2>
    {loading?<p role="status">Consultando fichas atribuídas…</p>:error?<p role="alert">Não foi possível consultar suas fichas: {error}</p>:workouts.length===0?<p>Nenhuma ficha foi atribuída pelo Personal Trainer.</p>:workout&&<div className="fitness-workout-list">
      {workouts.length>1&&<label>Ficha de treino<select value={workout.id} onChange={event=>setSelectedWorkout(event.target.value)}>{workouts.map(item=><option key={item.id} value={item.id}>{item.title} · {levels[item.level]}</option>)}</select></label>}
      <article className="fitness-workout-card" key={workout.id}>
      <h3>{levels[workout.level]} · {workout.title}</h3>
      {workout.professional&&<p className="business-provider">Responsável: <strong>{workout.professional.name}</strong>{professionalCredential(workout.professional.council, workout.professional.registration)}</p>}
      <FitnessWorkoutPdfButton workout={workout} scope={store+':'+(accessToken||'')+':'+workout.id}/><FitnessWorkoutSession workout={workout} store={store} token={accessToken} studentUserId={studentUserId}/>
      {workout.description&&<SmoothCollapse variant="bare" title="Sobre esta ficha"><p>{workout.description}</p></SmoothCollapse>}
      </article>
    </div>}
  </section>;
}


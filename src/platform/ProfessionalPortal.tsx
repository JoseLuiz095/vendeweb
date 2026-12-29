import { Store } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { AnimatedReveal, SmoothCollapse } from '../components/ui/MotionPrimitives';
import { UserProfileMenu } from '../components/ui/UserProfileMenu';
import { appConfig } from '../lib/config';
import { FitnessContentStudio } from '../fitness/FitnessContentStudio';
import { dateTimeBrazil, scheduledIso } from '../fitness/fitnessContentStudioModel';
import { FitnessProfessionalWorkspace } from './FitnessProfessionalWorkspace';
import { professionalCredential } from '../utils/professionalCredential';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getSupabaseClient } from '../lib/supabase';
import { professionalApi, type OwnAssignment, type ProfessionalPublication, type AuthorizedStudent, type MessageRecipient } from './professionalApi';
import './business.css';

/** Área própria: não carrega painel do lojista nem dados de alunos. */
export default function ProfessionalPortal(){
  const {user,loading:authLoading,signOut}=useAuth();
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState(''),[captcha,setCaptcha]=useState(''),[captchaReset,setCaptchaReset]=useState(0);
  const [items,setItems]=useState<OwnAssignment[]>([]);
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [params,setParams]=useSearchParams();
  const [selectedStore,setSelectedStore]=useState(()=>params.get('loja-profissional')||'');
  const [publications,setPublications]=useState<ProfessionalPublication[]>([]);
  const [authorizedStudents,setAuthorizedStudents]=useState<AuthorizedStudent[]>([]);
  const [messageRecipients,setMessageRecipients]=useState<MessageRecipient[]>([]);
  const [postTitle,setPostTitle]=useState('');
  const [postBody,setPostBody]=useState('');
  const [postCategory,setPostCategory]=useState<'commercial'|'training'|'nutrition'>('commercial');
  const [postChannel,setPostChannel]=useState<ProfessionalPublication['channel']>('storefront');
  const [postRecipient,setPostRecipient]=useState('');
  const [groupMode,setGroupMode]=useState(false);
  const [groupRecipients,setGroupRecipients]=useState<string[]>([]);
  const [batchReport,setBatchReport]=useState('');
  const [postSchedule,setPostSchedule]=useState('');
  const [approved,setApproved]=useState(false);
  const [aiMode,setAiMode]=useState<'question'|'post_ideas'|'calendar'>('post_ideas');
  const [aiPrompt,setAiPrompt]=useState('');
  const [aiAnswer,setAiAnswer]=useState('');
  const [activePublication,setActivePublication]=useState('');
  const selectedAssignment=useMemo(()=>items.find(item=>item.store_id===selectedStore)||items[0],[items,selectedStore]);
  const eligibleRecipients=useMemo(()=>messageRecipients.filter(item=>postCategory==='commercial'||postCategory==='training'&&item.training_authorized||postCategory==='nutrition'&&item.nutrition_authorized),[messageRecipients,postCategory]);
  useEffect(()=>{
    let active=true;setItems([]);setError('');
    if(!user)return;
    setLoading(true);
    void professionalApi.mine().then(result=>{if(active){setItems(result);setSelectedStore(current=>result.some(item=>item.store_id===current)?current:result[0]?.store_id||'');}}).catch(cause=>{if(active)setError((cause as Error).message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[user?.id]);
  useEffect(()=>{
    let active=true;setPublications([]);setAuthorizedStudents([]);setMessageRecipients([]);
    if(!selectedAssignment)return;
    void Promise.all([professionalApi.publications(selectedAssignment.store_id),professionalApi.authorizedStudents(selectedAssignment.store_id),professionalApi.messageRecipients(selectedAssignment.store_id)])
      .then(([posts,students,recipients])=>{if(active){setPublications(posts);setAuthorizedStudents(students);setMessageRecipients(recipients);}})
      .catch(cause=>{if(active)setError((cause as Error).message);});
    return()=>{active=false;};
  },[selectedAssignment?.store_id]);
  useEffect(()=>{const requested=params.get('loja-profissional');if(!requested||requested===selectedStore||!items.some(item=>item.store_id===requested))return;const unsaved=postTitle||postBody||aiPrompt||aiAnswer||document.querySelector('.fitness-professional-workspace .fitness-builder,.fitness-professional-workspace .fitness-workout-edit,.fitness-professional-workspace .fitness-assessment-form');if(unsaved&&!window.confirm('Trocar de loja e descartar o conteúdo não salvo?')){const current=new URLSearchParams(params);current.set('loja-profissional',selectedStore);setParams(current,{replace:true});return;}setSelectedStore(requested);setPostTitle('');setPostBody('');setPostRecipient('');setGroupMode(false);setGroupRecipients([]);setBatchReport('');setActivePublication('');setApproved(false);setAiPrompt('');setAiAnswer('');},[params,items,selectedStore,postTitle,postBody,aiPrompt,aiAnswer,setParams]);
  const changeStore=(storeId:string)=>{
    if(busy)return;
    if(!items.some(item=>item.store_id===storeId))return;
    if((postTitle||postBody||aiPrompt||aiAnswer||document.querySelector('.fitness-professional-workspace .fitness-builder,.fitness-professional-workspace .fitness-workout-edit,.fitness-professional-workspace .fitness-assessment-form'))&&!window.confirm('Ao trocar de loja, o conteúdo não salvo será descartado. Deseja continuar?'))return;
    const next=new URLSearchParams(params);next.set('loja-profissional',storeId);next.delete('aluno-profissional');next.delete('acompanhamento-profissional');setParams(next);
    setSelectedStore(storeId);setActivePublication('');setPostTitle('');setPostBody('');setPostCategory('commercial');
    setPostChannel('storefront');setPostRecipient('');setGroupMode(false);setGroupRecipients([]);setBatchReport('');setPostSchedule('');setApproved(false);setAiPrompt('');setAiAnswer('');setError('');setNotice('');
  };
  const signInPassword=async(event:FormEvent)=>{event.preventDefault();if(busy||!captcha)return;setBusy(true);setError('');setNotice('');try{const {error:loginError}=await getSupabaseClient().auth.signInWithPassword({email:email.trim(),password,options:{captchaToken:captcha}});if(loginError)throw new Error('Confira a conta confirmada e a senha. Se precisar recuperar o acesso, procure o suporte da plataforma.');}catch(e){setError((e as Error).message)}finally{setPassword('');setCaptcha('');setCaptchaReset(v=>v+1);setBusy(false)}};
  const requestLink=async(event:FormEvent)=>{
    event.preventDefault();if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const {error:authError}=await getSupabaseClient().auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:`${window.location.origin}/profissional`,shouldCreateUser:false}});
      if(authError)throw authError;
      setNotice('Se esta conta estiver cadastrada, o link de acesso será enviado ao e-mail informado.');
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  };
  const useAssistant=async(event:FormEvent)=>{
    event.preventDefault();if(busy||!selectedAssignment)return;
    setBusy(true);setError('');setNotice('');setAiAnswer('');
    try{
      const {data,error:invokeError}=await getSupabaseClient().functions.invoke('food-professional-assistant',{body:{store_id:selectedAssignment.store_id,mode:aiMode,prompt:aiPrompt}});
      if(invokeError)throw invokeError;
      const response=String(data?.text||'');if(!response)throw new Error('O assistente não retornou uma sugestão.');
      setAiAnswer(response);
    }catch(cause){setError((cause as Error).message||'Assistente indisponível.');}
    finally{setBusy(false);}
  };
  const prepareContent=(content:{title:string;body:string;category:ProfessionalPublication['category'];dateTime:string;channel:ProfessionalPublication['channel']})=>{
    if(busy)return;
    if((postTitle.trim()||postBody.trim())&&!window.confirm('Substituir o conteúdo não salvo do editor por esta ideia?'))return;
    setActivePublication('');setPostTitle(content.title);setPostBody(content.body);setPostCategory(content.category);setPostChannel(content.channel);setPostSchedule(content.dateTime);
    setPostRecipient('');setGroupMode(false);setGroupRecipients([]);setApproved(false);setBatchReport('');setError('');setNotice('Ideia carregada para sua revisão. Nenhuma notificação foi enviada.');
    requestAnimationFrame(()=>document.getElementById('professional-content-editor')?.scrollIntoView({block:'start',behavior:'auto'}));
  };
  const chosenRecipients=groupRecipients.filter(id=>eligibleRecipients.some(person=>person.student_user_id===id));
  const hasRecipients=postChannel!=='student_message'||(groupMode?chosenRecipients.length>0&&chosenRecipients.length===groupRecipients.length:eligibleRecipients.some(person=>person.student_user_id===postRecipient));
  const validContent=postTitle.trim().length>=3&&postBody.trim().length>=3;
  const saveGroup=async(schedule:string|null)=>{
    if(busy||!selectedAssignment||!groupMode||activePublication||!hasRecipients||!validContent||schedule&&!approved)return;
    const targets=[...new Set(chosenRecipients)].slice(0,20),store=selectedAssignment.store_id;
    if(!targets.length)return;
    setBusy(true);setError('');setNotice('');setBatchReport('');
    let completed=0,failed=0,draftOnly=0;
    const failures:string[]=[];
    for(const recipient of targets){
      const id=crypto.randomUUID();
      try{
        const saved=await professionalApi.savePublication({store,id,title:postTitle.trim(),body:postBody.trim(),category:postCategory,channel:'student_message',recipient}) as {id?:string};
        if(!saved.id||saved.id!==id)throw Error('Identificador do rascunho não confirmado.');
        if(schedule){try{await professionalApi.approvePublication(store,id,schedule);}catch{draftOnly++;failures.push(id);continue;}}
        completed++;
      }catch{failed++;failures.push(id);}
    }
    try{setPublications(await professionalApi.publications(store));}catch{setError('Não foi possível atualizar o histórico. Atualize a página antes de tentar novamente.');}
    setBatchReport(`${completed} de ${targets.length} ${schedule?'programadas':'salvas como rascunho'}. ${draftOnly} com programação não confirmada e ${failed} com salvamento não confirmado. ${failures.length?'Confira o histórico antes de repetir; não há reenvio automático. IDs para conferência: '+failures.join(', '):'Nenhum envio foi realizado automaticamente por este editor.'}`);
    setApproved(false);setGroupRecipients([]);setGroupMode(false);setPostRecipient('');setPostTitle('');setPostBody('');setPostSchedule('');setBusy(false);
  };
  const saveDraft=async()=>{
    if(busy||!selectedAssignment||!hasRecipients||!validContent)return;
    if(groupMode&&postChannel==='student_message'){await saveGroup(null);return;}
    setBusy(true);setError('');setNotice('');
    try{
      await professionalApi.savePublication({store:selectedAssignment.store_id,id:activePublication||undefined,title:postTitle.trim(),body:postBody.trim(),category:postCategory,channel:postChannel,recipient:postRecipient||undefined});
      const next=await professionalApi.publications(selectedAssignment.store_id);setPublications(next);setPostTitle('');setPostBody('');setActivePublication('');setPostRecipient('');setApproved(false);setNotice('Rascunho privado salvo. Nenhum conteúdo foi publicado ou enviado.');
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  };
  const saveAndSchedule=async(event:FormEvent)=>{
    event.preventDefault();if(busy||!selectedAssignment||!approved||!postSchedule||!hasRecipients||!validContent)return;
    const when=scheduledIso(postSchedule);if(!when||Date.parse(when)<Date.now()+60000){setError('Escolha uma data e hora futuras, com pelo menos 1 minuto de antecedência.');return;}
    if(groupMode&&postChannel==='student_message'){await saveGroup(when);return;}
    setBusy(true);setError('');setNotice('');
    try{
      const saved=await professionalApi.savePublication({store:selectedAssignment.store_id,id:activePublication||undefined,title:postTitle.trim(),body:postBody.trim(),category:postCategory,channel:postChannel,recipient:postRecipient||undefined}) as {id?:string};
      if(!saved.id&&!activePublication)throw new Error('Não foi possível identificar o rascunho para agendamento.');
      await professionalApi.approvePublication(selectedAssignment.store_id,activePublication||saved.id!,when);
      const next=await professionalApi.publications(selectedAssignment.store_id);setPublications(next);setPostTitle('');setPostBody('');setPostSchedule('');setActivePublication('');setPostRecipient('');setApproved(false);setNotice(postChannel==='storefront'?'Publicação aprovada por você e programada para a vitrine.':'Envio aprovado por você e programado para a caixa de entrada do aluno.');
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  };
  const cancelPublication=async(id:string)=>{
    if(busy||!selectedAssignment)return;
    setBusy(true);setError('');setNotice('');
    try{await professionalApi.cancelPublication(selectedAssignment.store_id,id);setPublications(await professionalApi.publications(selectedAssignment.store_id));setNotice('Publicação cancelada e mantida no histórico.');}
    catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  };
  const editPublication=(post:ProfessionalPublication)=>{setActivePublication(post.id);setPostTitle(post.title);setPostBody(post.body);setPostCategory(post.category);setPostChannel(post.channel);setPostRecipient(post.recipient_student_user_id||'');setPostSchedule(post.scheduled_at?dateTimeBrazil(new Date(post.scheduled_at)):'');setGroupMode(false);setGroupRecipients([]);setApproved(false);};
  return <main className="container business-workspace"><section className="business-card">{user&&<div className="professional-portal-topbar"><span className="eyebrow">VENDEWEB · ÁREA PROFISSIONAL</span><UserProfileMenu className="user-profile-trigger--pill" initials={(selectedAssignment?.name||user.email||'PR').slice(0,2).toUpperCase()} title={selectedAssignment?.name||'Área Profissional'} subtitle={user.email} roleBadge={selectedAssignment?`${selectedAssignment.council} ${selectedAssignment.registration}`.trim():undefined} stores={items.map(i=>({id:i.store_id,name:i.store_name,active:i.store_id===selectedAssignment?.store_id}))} onSelectStore={changeStore} items={[{id:'admin',label:'Painel da loja',icon:Store,to:'/admin'}]} onLogout={()=>void signOut()}/></div>}{!user&&<span className="eyebrow">VENDEWEB · ÁREA PROFISSIONAL</span>}<h1>Minhas atribuições</h1><p>{user&&selectedAssignment&&selectedAssignment.kind!=='general'?'Escolha a loja e acesse sua rotina autorizada.':'Consulte seus serviços nas lojas às quais sua conta está vinculada. O atendimento e os dados de alunos dependem do vínculo e da autorização individual.'}</p>
    {authLoading||loading?<p role="status">Verificando acesso e atribuições…</p>:!user?<><form className="business-form-grid" onSubmit={event=>void signInPassword(event)}><label>E-mail da conta profissional<input required type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)}/></label><label>Senha<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><TurnstileWidget siteKey={appConfig.turnstileSiteKey} action="professional-login" onToken={setCaptcha} resetSignal={captchaReset}/><button className="primary-button" disabled={busy||!captcha}>{busy?'Entrando…':'Entrar na área profissional'}</button><p>Use uma conta confirmada e vinculada pela loja. Primeiro acesso e recuperação de conta continuam assistidos pelo suporte autorizado.</p></form><SmoothCollapse title="Entrar por link de e-mail, se o envio estiver configurado"><form className="business-form-grid" onSubmit={event=>void requestLink(event)}><label>E-mail da conta profissional<input required type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)}/></label><button className="primary-button" disabled={busy}>{busy?'Enviando…':'Receber link de acesso'}</button></form></SmoothCollapse></>:<><p>Conta: {user.email}</p>{items.length?<><label>Loja profissional<select value={selectedAssignment?.store_id||''} disabled={busy} onChange={event=>changeStore(event.target.value)}>{items.map(item=><option value={item.store_id} key={item.store_id}>{item.store_name}{professionalCredential(item.council, item.registration)}</option>)}</select></label><SmoothCollapse className="fp-professional-assignment" defaultOpen={selectedAssignment.kind==='general'} title={`Vínculo e serviços · ${selectedAssignment.store_name}`}><div className="fitness-professional-current-store">{[selectedAssignment].map(item=><article className="business-card" key={item.store_id}><h2>{item.store_name}</h2><p><strong>{item.name}</strong>{professionalCredential(item.council, item.registration)}</p><h3>Serviços atribuídos</h3>{item.services.length?<ul>{item.services.map(service=><li key={service.id}>{service.name}</li>)}</ul>:<p>Nenhum serviço atribuído nesta loja.</p>}</article>)}</div></SmoothCollapse>
      <FitnessProfessionalWorkspace key={`${selectedAssignment.store_id}:${selectedAssignment.kind}`} store={selectedAssignment.store_id} kind={selectedAssignment.kind} messages={<div className="fo-stack">{selectedAssignment.kind!=='general'&&<FitnessContentStudio key={selectedAssignment.store_id+':'+selectedAssignment.kind} kind={selectedAssignment.kind} brand={selectedAssignment.store_name} busy={busy} onPrepare={prepareContent} onAskAI={(prompt,mode)=>{setAiMode(mode);setAiPrompt(prompt);setAiAnswer('');requestAnimationFrame(()=>document.getElementById('professional-ai-assistant')?.scrollIntoView({block:'start',behavior:'auto'}));}}/>}<section className="business-card" id="professional-ai-assistant"><h2>Assistente profissional</h2><p>Use dúvidas gerais, ideias comerciais ou calendário. Não envie informações de alunos. Sugestões são rascunhos e não publicam sozinhas.</p><div className="fp-ai-prompts" aria-label="Perguntas prontas para o assistente">{[{label:'Como organizar meus atendimentos?',prompt:'Sugira uma rotina de organização de atendimentos e retornos, sem informações de pacientes.'},{label:'Como comunicar uma entrega?',prompt:'Crie um modelo genérico de mensagem cordial avisando que um material revisado está disponível, sem dados pessoais.'},{label:'Como divulgar meu serviço?',prompt:'Sugira formas de divulgar meu serviço profissional com responsabilidade, sem prometer resultados.'}].map(item=><button type="button" className="secondary-button" key={item.label} disabled={busy} onClick={()=>{setAiMode('question');setAiPrompt(item.prompt);setAiAnswer('')}}>{item.label}</button>)}</div><form className="business-form-grid" onSubmit={event=>void useAssistant(event)}><label>Tarefa<select value={aiMode} disabled={busy} onChange={event=>{setAiMode(event.target.value as typeof aiMode);setAiAnswer('');}}><option value="question">Dúvida de uso ou comunicação</option><option value="post_ideas">Ideias de publicação</option><option value="calendar">Calendário de publicações</option></select></label><label>O que deseja preparar?<textarea required maxLength={700} value={aiPrompt} onChange={event=>setAiPrompt(event.target.value)} placeholder="Ex.: ideias para apresentar o novo serviço da loja"/></label><button className="secondary-button" disabled={busy}>{busy?'Preparando…':'Pedir sugestão à IA'}</button></form>{aiAnswer&&<AnimatedReveal><div role="status" className="business-message"><strong>Sugestão para revisão</strong><p>{aiAnswer}</p>{aiMode==='question'&&<small>Esta resposta não é orientação clínica ou individual de saúde.</small>}{aiMode!=='question'&&<><small>Confira a sugestão antes de usá-la.</small><button type="button" className="secondary-button" disabled={busy} onClick={()=>{void navigator.clipboard.writeText(aiAnswer).then(()=>setNotice('Sugestão copiada.')).catch(()=>setError('Selecione o texto para copiar manualmente.'))}}>Copiar sugestão</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>prepareContent({title:'Sugestão de comunicação',body:aiAnswer.slice(0,3000),category:'commercial',dateTime:dateTimeBrazil(new Date(Date.now()+86400000)),channel:'student_message'})}>Preparar aviso da sugestão</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setPostBody(aiAnswer);setApproved(false);}}>Usar sugestão no rascunho</button></>}</div></AnimatedReveal>}</section>
      <section className="business-card" id="professional-content-editor"><h2>Publicação ou envio</h2><p>Revise todo o conteúdo antes de programar. A publicação na vitrine é pública; o envio interno só pode ir a alunos que autorizaram receber mensagens deste profissional. Conteúdo de Treinamento ou Nutrição também exige autorização clínica correspondente.</p>
        <form className="business-form-grid" onSubmit={event=>void saveAndSchedule(event)}><fieldset className="fcs-editor-fields" disabled={busy}>
          <label>Destino<select value={postChannel} onChange={event=>{setPostChannel(event.target.value as ProfessionalPublication['channel']);setPostRecipient('');setGroupMode(false);setGroupRecipients([]);setApproved(false);}}><option value="storefront">Publicar na vitrine</option><option value="student_message">Enviar pela VendeWeb a um aluno autorizado</option></select></label>
          {postChannel==='student_message'&&<><label>Destinatários<select value={groupMode?'group':'single'} disabled={busy||Boolean(activePublication)} onChange={event=>{setGroupMode(event.target.value==='group');setPostRecipient('');setGroupRecipients([]);setApproved(false);}}><option value="single">Um aluno</option>{selectedAssignment.kind!=='general'&&<option value="group">Vários alunos autorizados</option>}</select></label>{groupMode?<fieldset className="fcs-batch"><legend>Escolha até 20 alunos autorizados</legend><p>{chosenRecipients.length} selecionados · uma notificação por aluno, no mesmo horário.</p><div className="fcs-batch-list">{eligibleRecipients.map(person=><label key={person.student_user_id}><input type="checkbox" checked={groupRecipients.includes(person.student_user_id)} disabled={busy||(!groupRecipients.includes(person.student_user_id)&&groupRecipients.length>=20)} onChange={event=>{setGroupRecipients(prev=>event.target.checked?[...prev,person.student_user_id]:prev.filter(id=>id!==person.student_user_id));setApproved(false);}}/>{person.name}</label>)}</div><button type="button" className="secondary-button" disabled={busy||!eligibleRecipients.length} onClick={()=>{setGroupRecipients(eligibleRecipients.slice(0,20).map(person=>person.student_user_id));setApproved(false);}}>Selecionar até 20 autorizados</button><button type="button" className="secondary-button" disabled={busy||!groupRecipients.length} onClick={()=>{setGroupRecipients([]);setApproved(false);}}>Limpar seleção</button></fieldset>:<label>Aluno destinatário<select required value={postRecipient} onChange={event=>{setPostRecipient(event.target.value);setApproved(false);}}><option value="">Selecione um aluno que autorizou mensagens</option>{eligibleRecipients.map(person=><option value={person.student_user_id} key={person.student_user_id}>{person.name}</option>)}</select></label>}{!eligibleRecipients.length&&<small>Não há alunos com consentimento compatível com esta categoria.</small>}</>}
          <label>Título<input required maxLength={120} value={postTitle} onChange={event=>{setPostTitle(event.target.value);setApproved(false);}}/></label>
          <label>Categoria<select value={postCategory} onChange={event=>{setPostCategory(event.target.value as typeof postCategory);setPostRecipient('');setGroupRecipients([]);setApproved(false);}}><option value="commercial">Comercial</option>{selectedAssignment.kind==='training'&&<option value="training">Treinamento</option>}{selectedAssignment.kind==='nutrition'&&<option value="nutrition">Nutrição</option>}</select></label>
          <label>Conteúdo<textarea required maxLength={3000} value={postBody} onChange={event=>{setPostBody(event.target.value);setApproved(false);}}/></label>
          <label>Data e hora programadas (Brasília)<input required type="datetime-local" value={postSchedule} onChange={event=>{setPostSchedule(event.target.value);setApproved(false);}}/></label><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setPostSchedule(dateTimeBrazil(new Date(Date.now()+180000)));setApproved(false);}}>Próxima janela de envio (cerca de 3 min)</button>
          <label className="fitness-check"><input type="checkbox" checked={approved} onChange={event=>setApproved(event.target.checked)}/><span>Revisei este conteúdo e aprovo {postChannel==='storefront'?'sua publicação na vitrine':groupMode?`seu envio individual aos ${chosenRecipients.length} alunos selecionados`:'seu envio ao aluno selecionado'} em meu nome e registro.</span></label>
          <div className="business-actions"><button type="button" className="secondary-button" disabled={busy||!validContent||!hasRecipients} onClick={()=>void saveDraft()}>{busy?'Salvando…':activePublication?'Atualizar rascunho':'Salvar rascunho'}</button><button className="primary-button" disabled={busy||!approved||!postSchedule||!validContent||!hasRecipients}>{postChannel==='storefront'?'Revisar, aprovar e programar publicação':'Revisar, aprovar e programar envio'}</button></div>
        </fieldset></form>
        {batchReport&&<p role="status">{batchReport}</p>}<h3>Histórico e calendário</h3>{publications.length?<ul>{publications.map(post=><li key={post.id}><strong>{post.title}</strong> · {post.channel==='storefront'?'Vitrine':'Notificação interna ao aluno'} · {post.author_name}{professionalCredential(post.author_council, post.author_registration)}<span>{post.status==='scheduled'?`Programado para ${new Date(post.scheduled_at||'').toLocaleString('pt-BR')}`:post.status==='published'?`${post.channel==='storefront'?'Publicado':'Enviado'} em ${new Date(post.published_at||'').toLocaleString('pt-BR')}`:post.status==='cancelled'?'Cancelado':'Rascunho'}</span>{post.status==='draft'&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>editPublication(post)}>Editar rascunho</button>}{['draft','scheduled'].includes(post.status)&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>void cancelPublication(post.id)}>Cancelar</button>}</li>)}</ul>:<p role="status">Nenhuma publicação ou envio no calendário.</p>}</section>
      <section className="business-card"><h2>Alunos que autorizaram acesso</h2><p>As autorizações são concedidas pelo próprio aluno e podem ser revogadas. Esta lista não contém dados clínicos.</p>{authorizedStudents.length?<ul>{authorizedStudents.map(student=><li key={`${student.student_user_id}:${student.purpose}`}><strong>{student.name}</strong> · autorização de {student.purpose==='nutrition'?'Nutrição':'Treinamento'}</li>)}</ul>:<p role="status">Nenhum aluno autorizou acesso profissional nesta loja.</p>}</section>
      </div>}/></>:<p role="status">Não há perfil profissional ativo nesta conta. Peça ao proprietário da loja para confirmar o vínculo e o registro.</p>}<button type="button" className="secondary-button" onClick={()=>void signOut()}>Sair</button></>}
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section></main>;
}




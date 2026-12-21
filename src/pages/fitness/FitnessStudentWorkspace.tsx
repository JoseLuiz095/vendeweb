import { FitnessNutritionDocuments } from '../../fitness/FitnessNutritionDocuments';
import { FitnessIntakeCard } from '../../fitness/FitnessIntakeCard';
import { nutritionDocumentsApi } from '../../services/fitnessNutritionDocumentsApi';
import { useEffect, useState } from 'react';
import { Link,useLocation } from 'react-router-dom';
import { FitnessPremiumShell, FitnessContextHelp } from '../../fitness/FitnessPremium';
import { FitnessStudentToday } from './FitnessStudentToday';
import '../../platform/fitnessCommerce.css';
import { Ellipsis, CalendarDays, ChartNoAxesCombined, ClipboardCheck, Dumbbell, Home, Salad, ShoppingBag, UserRound } from 'lucide-react';
import { restFetch } from '../../lib/supabaseRest';
import { FitnessStudentWorkouts } from '../../platform/FitnessWorkouts';
import { FitnessNutrition } from '../../platform/FitnessNutrition';
import { FitnessStudentAgenda } from '../../platform/FitnessStudentAgenda';
import { FitnessStudentPreferences } from '../../platform/FitnessStudentPreferences';
import { FitnessOfferCheckout } from '../../platform/FitnessOfferCheckout';
import { FitnessAssessments, FitnessEvolution } from '../../platform/FitnessFollowup';
import '../../platform/fitnessJourneys.css';
type Modules={training:boolean;nutrition:boolean;appointments:boolean};
type Props={store:string;token:string;userId:string;clientId?:string;name:string;identity:string;offer:string|null;onSignOut:()=>void;busy:boolean;storePath?:string};
export function FitnessStudentWorkspace({store,token,userId,clientId,name,identity,offer,onSignOut,busy,storePath}:Props){
 const [visitedWorkouts,setVisitedWorkouts]=useState(false);
 const [external,setExternal]=useState(false);const [documentError,setDocumentError]=useState('');
 useEffect(()=>{let live=true;setExternal(false);setDocumentError('');void nutritionDocumentsApi.list(store,undefined,token).then(items=>{if(!Array.isArray(items))throw new Error('Resposta das fichas inválida.');if(live)setExternal(items.length>0)}).catch(()=>{if(live)setDocumentError('Não foi possível conferir as fichas fornecidas pela nutricionista. Abra Alimentação para tentar novamente.')});return()=>{live=false}},[store,token]);
 const location=useLocation();const [modules,setModules]=useState<Modules|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[revision,setRevision]=useState(0);
 useEffect(()=>{let live=true;setModules(null);setError('');void restFetch<Modules>('rpc/food_fitness_student_modules_v1',{method:'POST',token,body:{p_store:store}}).then(value=>{if(typeof value.training!=='boolean'||typeof value.nutrition!=='boolean'||typeof value.appointments!=='boolean')throw new Error('Não foi possível consultar as áreas desta loja.');if(live)setModules(value)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[store,token,retry]);
 const links=[{id:'home',label:'Início',icon:Home},...(modules?.training?[{id:'workouts',label:'Meu treino',icon:Dumbbell}]:[]),...((modules?.nutrition||external||documentError)?[{id:'nutrition',label:'Alimentação',icon:Salad}]:[]),{id:'evolution',label:'Evolução',icon:ChartNoAxesCombined},{id:'intake',label:'Ficha de cadastro',icon:ClipboardCheck},...(modules?.appointments?[{id:'agenda',label:'Agenda',icon:CalendarDays}]:[]),{id:'purchases',label:'Compras',icon:ShoppingBag},{id:'profile',label:'Perfil e avisos',icon:UserRound},{id:'authorizations',label:'Autorizações profissionais',icon:UserRound}];
 const requested=location.hash.replace('#fitness-portal-','');const area=links.some(l=>l.id===requested)?requested:requested==='more'?'more':offer?'purchases':'home';
 useEffect(()=>{if(area==='workouts')setVisitedWorkouts(true);},[area]);
 useEffect(()=>{setVisitedWorkouts(false);},[store,token]);
 if(error)return <p role="alert">{error} <button type="button" className="secondary-button" onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button></p>;
 if(!modules)return <p role="status">Preparando suas áreas…</p>;
 return <FitnessPremiumShell><div className="fitness-student-workspace"><nav className="fitness-student-dock" aria-label="Áreas do aluno">{[{id:'home',label:'Hoje',icon:Home},...links.filter(l=>['workouts','nutrition','evolution'].includes(l.id)).map(l=>({...l,label:l.id==='workouts'?'Treino':l.id==='nutrition'?'Nutrição':l.label})),{id:'more',label:'Mais',icon:Ellipsis}].map(({id,label,icon:Icon})=><a key={id} href={`#fitness-portal-${id}`} aria-current={area===id||id==='more'&&['intake','purchases','agenda','profile','authorizations'].includes(area)?'page':undefined}><Icon aria-hidden="true"/>{label}</a>)}</nav>
 {area==='home'&&<FitnessContextHelp actions={links.filter(link=>['workouts','nutrition','evolution','agenda','purchases','authorizations'].includes(link.id)).map(link=>({label:link.label,detail:link.id==='authorizations'?'Permissões, avisos e mensagens':'Abrir esta área',href:'#fitness-portal-'+link.id}))}/>}
 {area==='home'&&<FitnessStudentToday key={`${store}:${revision}`} store={store} token={token} clientId={clientId} name={name} training={modules.training} appointments={modules.appointments} nutrition={Boolean(modules.nutrition||external||documentError)}/>}
 {storePath&&<Link className="fitness-back" to={storePath}>← Voltar à minha loja</Link>}
 {area==='more'&&<section className="business-card"><h2>Meu espaço</h2><div className="fitness-more-links">{links.filter(l=>['intake','purchases','agenda','authorizations','profile'].includes(l.id)).map(({id,label,icon:Icon})=><a key={id} href={`#fitness-portal-${id}`}><Icon aria-hidden="true"/>{label}</a>)}</div></section>}
 {area==='intake'&&<FitnessIntakeCard store={store} clientId={clientId||userId} studentName={name} studentUserId={userId} mode="student" token={token}/>}
 <div hidden={area!=='workouts'} id="fitness-portal-workouts">{modules.training&&(visitedWorkouts||area==='workouts')&&<FitnessStudentWorkouts key={`workouts:${revision}`} store={store} accessToken={token} studentUserId={userId}/>}</div>
 {area==='nutrition'&&<section className="business-card" id="fitness-portal-nutrition"><h2>Minha alimentação</h2>{modules.nutrition&&<FitnessNutrition key={revision} store={store} token={token}/>}<FitnessNutritionDocuments key={`${store}:${revision}`} store={store} token={token}/></section>}
 {area==='evolution'&&<><FitnessEvolution store={store} token={token}/><FitnessAssessments store={store} token={token}/></>}
 {area==='agenda'&&modules.appointments&&<FitnessStudentAgenda store={store} token={token}/>}
 {area==='purchases'&&<FitnessOfferCheckout store={store} token={token} selected={offer} selectedOrder={new URLSearchParams(location.search).get('compra')}/>}
 {(area==='profile'||area==='authorizations')&&<>{area==='profile'&&<section id="fitness-portal-profile" className="business-card"><h2>Perfil e segurança</h2><p>Conta confirmada: <strong>{identity}</strong></p><p>O acesso vale para esta conta e esta loja. A troca de aparelho pode exigir liberação da sessão.</p><button type="button" className="secondary-button" disabled={busy} onClick={onSignOut}>Sair do Fitness</button></section>}<section className="business-card" id="fitness-portal-messages"><h2>Autorizações, avisos e mensagens</h2><FitnessStudentPreferences store={store} userId={userId} token={token} onAuthorizationChange={()=>setRevision(v=>v+1)}/></section></>}
 </div></FitnessPremiumShell>;
}



import { FitnessPremiumHero } from '../../fitness/FitnessPremium';
import { useEffect,useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fitnessPurchasePath } from '../../fitness/uxNavigation';
import { ArrowRight,CalendarDays,ChartNoAxesCombined,ClipboardCheck,Dumbbell,RefreshCw,Salad,ShoppingBag } from 'lucide-react';
import { fitnessApi,type FitnessWorkout } from '../../services/fitnessApi';
import { fitnessOffersApi,type FitnessOfferOrder } from '../../services/fitnessOffersApi';
import { FitnessOrderProgress } from '../../fitness/FitnessOrderProgress';
import { isIntakeFilled, summarizeIntake, type StudentIntakeData } from '../../fitness/fitnessDidacticCatalog';
import { fitnessPartnerComboApi } from '../../services/fitnessPartnerComboApi';
import '../../fitness/fitness-didactic-mobile.css';

export function FitnessStudentToday({store,token,clientId,name,training,nutrition,appointments}:{store:string;token:string;clientId?:string;name:string;training:boolean;nutrition:boolean;appointments:boolean}){
 const location=useLocation();
 const [orders,setOrders]=useState<FitnessOfferOrder[]>([]),[workouts,setWorkouts]=useState<FitnessWorkout[]>([]),[intake,setIntake]=useState<StudentIntakeData|null>(null),[errors,setErrors]=useState<string[]>([]),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{let live=true;setBusy(true);setOrders([]);setWorkouts([]);setIntake(null);setErrors([]);let fetching=false;const refresh=()=>{if(fetching||!live)return;fetching=true;void Promise.allSettled([fitnessOffersApi.mine(store,token),training?fitnessApi.listStudentWorkouts(store,token):Promise.resolve([]),clientId?fitnessPartnerComboApi.getIntake(store,clientId,token):Promise.resolve(null)]).then(results=>{
  fetching=false;if(!live)return;const failed:string[]=[];
  if(results[0].status==='fulfilled'&&Array.isArray(results[0].value))setOrders(results[0].value as FitnessOfferOrder[]);else{setOrders([]);failed.push('Não foi possível conferir suas compras.');}
  if(results[1].status==='fulfilled'&&Array.isArray(results[1].value))setWorkouts(results[1].value as FitnessWorkout[]);else{setWorkouts([]);failed.push('Não foi possível conferir as fichas atribuídas.');}
  if(results[2].status==='fulfilled'&&results[2].value)setIntake(results[2].value.data);
  setErrors(failed);setBusy(false);
 });};void refresh();const tick=()=>{if(document.visibilityState==='visible')refresh()};const timer=window.setInterval(tick,15000);document.addEventListener('visibilitychange',tick);return()=>{live=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',tick)}},[store,token,clientId,training,revision]);
 const pending=orders.filter(o=>o.state==='pending'||o.state==='paid'&&o.fulfillment_state!=='delivered');
 const intakeFilled=isIntakeFilled(intake);
 const intakeSummary=intakeFilled&&intake?summarizeIntake(intake):null;
 return <section id="fitness-portal-home" className="fitness-today"><header className="fitness-commerce-heading"><div><span className="fitness-commerce-eyebrow">SEU DIA</span><h2>Olá, {name}</h2><p>Seu acompanhamento, em um só lugar. Confira sua próxima ação.</p></div><button type="button" className="secondary-button" disabled={busy} onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17} aria-hidden="true"/>Atualizar meu início</button></header>
 {errors.map(error=><p role="alert" key={error}>{error}</p>)}{busy?<p role="status">Conferindo seu acompanhamento…</p>:<>
 {workouts.length>0&&<FitnessPremiumHero eyebrow="PRÓXIMA AÇÃO · FICHA DISPONÍVEL" title="Seu treino está aqui." description={workouts.length===1?workouts[0].title+' · Escolha o dia para começar ou retomar.':workouts.length+' fichas disponíveis · escolha a sua.'}><a className="primary-button" href="#fitness-portal-workouts">Começar ou continuar treino <ArrowRight size={18} aria-hidden="true"/></a></FitnessPremiumHero>}
 {!workouts.length&&pending[0]&&<article className="fitness-today-focus">
  <ShoppingBag aria-hidden="true"/><h3>{pending[0].offer_name}</h3>
  <FitnessOrderProgress order={pending[0]}/>
  <a className="primary-button" href={fitnessPurchasePath(location.search,pending[0].id)}>Acompanhar minha compra <ArrowRight size={18} aria-hidden="true"/></a>
 </article>}
 {!workouts.length&&!pending.length&&training&&!errors.length&&<article className="fitness-today-focus">
  <Dumbbell aria-hidden="true"/><h3>Aguardando ficha de treino</h3>
  <p>As fichas atribuídas pelo personal aparecem aqui após a autorização.</p>
  <a className="primary-button" href="#fitness-portal-authorizations">Conferir minhas autorizações <ArrowRight size={18} aria-hidden="true"/></a>
 </article>}
 <div className="fitness-today-shortcuts">
  {nutrition&&<a href="#fitness-portal-nutrition"><Salad aria-hidden="true"/><strong>Minha alimentação</strong><span>Plano alimentar e fichas da nutricionista</span></a>}
  {appointments&&<a href="#fitness-portal-agenda"><CalendarDays aria-hidden="true"/><strong>Minha agenda</strong><span>Atendimentos e próximos retornos</span></a>}
  <a href="#fitness-portal-evolution"><ChartNoAxesCombined aria-hidden="true"/><strong>Minha evolução</strong><span>Avaliações e atividades registradas</span></a>
 </div>
 {clientId&&<article className="fitness-today-intake-card"><div><strong><ClipboardCheck size={17} aria-hidden="true" style={{verticalAlign:'text-bottom',marginRight:6}}/>Minha Ficha de Cadastro</strong><span>{intakeSummary?intakeSummary.headline:'Toque nos botões para informar seu objetivo, rotina e cuidados.'}</span></div><a className="secondary-button" href="#fitness-portal-intake">{intakeFilled?'Ver ou atualizar ficha':'Preencher em botões (1 min)'}</a></article>}
 {pending.slice(workouts.length?0:1,3).map(order=><article className="fitness-order-card" key={order.id}><header><ShoppingBag aria-hidden="true"/><h3>{order.offer_name}</h3></header><FitnessOrderProgress order={order}/><a href={fitnessPurchasePath(location.search,order.id)}>Abrir esta compra e suas etapas →</a></article>)}
 {!training&&!pending.length&&<a className="primary-button" href="#fitness-portal-purchases">Minhas compras e atendimentos</a>}
 <a href="#fitness-portal-more">Agenda, compras, avisos e autorizações →</a></>}
 </section>;
}



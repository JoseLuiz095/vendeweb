import { useEffect,useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fitnessPurchasePath } from '../../fitness/uxNavigation';
import { ArrowRight,ChartNoAxesCombined,ClipboardCheck,Dumbbell,RefreshCw,Salad,ShoppingBag } from 'lucide-react';
import { fitnessApi,type FitnessWorkout } from '../../services/fitnessApi';
import { fitnessOffersApi,type FitnessOfferOrder } from '../../services/fitnessOffersApi';
import { FitnessOrderProgress } from '../../fitness/FitnessOrderProgress';
import { isIntakeFilled, summarizeIntake, type StudentIntakeData } from '../../fitness/fitnessDidacticCatalog';
import { fitnessPartnerComboApi } from '../../services/fitnessPartnerComboApi';
import '../../fitness/fitness-didactic-mobile.css';

export function FitnessStudentToday({store,token,clientId,name,training,nutrition}:{store:string;token:string;clientId?:string;name:string;training:boolean;nutrition:boolean}){
 const location=useLocation();
 const [orders,setOrders]=useState<FitnessOfferOrder[]>([]),[workouts,setWorkouts]=useState<FitnessWorkout[]>([]),[intake,setIntake]=useState<StudentIntakeData|null>(null),[errors,setErrors]=useState<string[]>([]),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{let live=true;setBusy(true);setOrders([]);setWorkouts([]);setErrors([]);let fetching=false;const refresh=()=>{if(fetching||!live)return;fetching=true;void Promise.allSettled([fitnessOffersApi.mine(store,token),training?fitnessApi.listStudentWorkouts(store,token):Promise.resolve([]),clientId?fitnessPartnerComboApi.getIntake(store,clientId,token):Promise.resolve(null)]).then(results=>{
  fetching=false;if(!live)return;const failed:string[]=[];
  if(results[0].status==='fulfilled'&&Array.isArray(results[0].value))setOrders(results[0].value as FitnessOfferOrder[]);else{setOrders([]);failed.push('Não foi possível conferir suas compras.');}
  if(results[1].status==='fulfilled'&&Array.isArray(results[1].value))setWorkouts(results[1].value as FitnessWorkout[]);else{setWorkouts([]);failed.push('Não foi possível conferir as fichas atribuídas.');}
  if(results[2].status==='fulfilled'&&results[2].value)setIntake(results[2].value.data);
  setErrors(failed);setBusy(false);
 });};void refresh();const tick=()=>{if(document.visibilityState==='visible')refresh()};const timer=window.setInterval(tick,15000);document.addEventListener('visibilitychange',tick);return()=>{live=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',tick)}},[store,token,clientId,training,revision]);
 const pending=orders.filter(o=>o.state==='pending'||o.state==='paid'&&o.fulfillment_state!=='delivered');
 const intakeFilled=isIntakeFilled(intake);
 const intakeSummary=intakeFilled&&intake?summarizeIntake(intake):null;
 return <section id="fitness-portal-home" className="fitness-today"><header className="fitness-commerce-heading"><div><span className="fitness-commerce-eyebrow">SEU DIA</span><h2>Olá, {name}</h2><p>Seu acompanhamento e o próximo passo da compra.</p></div><button type="button" className="secondary-button" disabled={busy} onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17} aria-hidden="true"/>Atualizar meu início</button></header>
 {errors.map(error=><p role="alert" key={error}>{error}</p>)}{busy?<p role="status">Conferindo seu acompanhamento…</p>:<>
 {training&&<article className="fitness-today-focus"><Dumbbell aria-hidden="true"/><span>{workouts.length?'FICHA DISPONÍVEL':'MEU TREINO'}</span><h3>{workouts.length?'Seu treino está aqui.':pending.length?'Sua compra está em acompanhamento.':'Prepare seu próximo atendimento.'}</h3><p>{workouts.length?'Escolha o dia da ficha e continue com as orientações do seu personal.':pending.length?'Você pode acompanhar a conferência e a preparação sem sair da sua área.':'As fichas atribuídas pelo profissional aparecerão aqui.'}</p><a className="primary-button" href={workouts.length?'#fitness-portal-workouts':pending.length?'#fitness-portal-purchases':'#fitness-portal-authorizations'}>{workouts.length?'Começar ou continuar treino':pending.length?'Acompanhar minha compra':'Conferir minhas autorizações'}<ArrowRight size={18} aria-hidden="true"/></a></article>}
 <div className="fitness-today-shortcuts">{nutrition&&<a href="#fitness-portal-nutrition"><Salad aria-hidden="true"/><strong>Minha alimentação</strong><span>Ficha da nutricionista e conteúdo liberado</span></a>}<a href="#fitness-portal-evolution"><ChartNoAxesCombined aria-hidden="true"/><strong>Minha evolução</strong><span>Cargas, repetições e percepção</span></a></div>
 {clientId&&<article className="fitness-today-intake-card"><div><strong><ClipboardCheck size={17} aria-hidden="true" style={{verticalAlign:'text-bottom',marginRight:6}}/>Minha Ficha de Cadastro</strong><span>{intakeSummary?intakeSummary.headline:'Toque nos botões para informar seu objetivo, rotina e cuidados.'}</span></div><a className="secondary-button" href="#fitness-portal-intake">{intakeFilled?'Ver ou atualizar ficha':'Preencher em botões (1 min)'}</a></article>}
 {pending.slice(0,3).map(order=><article className="fitness-order-card" key={order.id}><header><ShoppingBag aria-hidden="true"/><h3>{order.offer_name}</h3></header><FitnessOrderProgress order={order}/><a href={fitnessPurchasePath(location.search,order.id)}>Abrir esta compra e suas etapas →</a></article>)}
 {!training&&!pending.length&&<a className="primary-button" href="#fitness-portal-purchases">Minhas compras e atendimentos</a>}
 <a href="#fitness-portal-more">Agenda, compras, avisos e autorizações →</a></>}
 </section>;
}


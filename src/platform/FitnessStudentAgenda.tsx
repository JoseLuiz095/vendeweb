import {FitnessReviewQueue} from '../fitness/FitnessReviewQueue';
import { useEffect, useState } from 'react';
import { Link,useLocation } from 'react-router-dom';
import { fitnessApi, type FitnessAppointment } from '../services/fitnessApi';
import { fitnessOffersApi,type FitnessOfferOrder } from '../services/fitnessOffersApi';
import { fitnessPurchasePath,fitnessOrderForAppointment } from '../fitness/uxNavigation';

const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});
const labels: Record<string, string> = {
  scheduled: 'Agendado', confirmed: 'Confirmado', completed: 'Concluído',
  cancelled: 'Cancelado', pending: 'Aguardando confirmação',
};

export function FitnessStudentAgenda({ store, token }: { store: string; token: string }) {
  const location=useLocation();
  const [appointments, setAppointments] = useState<FitnessAppointment[]>([]);
  const [orders,setOrders]=useState<FitnessOfferOrder[]>([]),[orderError,setOrderError]=useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setOrderError(''); setAppointments([]);setOrders([]);
    void Promise.allSettled([fitnessApi.myAppointments(store, token),fitnessOffersApi.mine(store,token)]).then(([agenda,purchases])=>{
      if(!active)return;
      if(agenda.status==='fulfilled'&&Array.isArray(agenda.value.appointments))setAppointments(agenda.value.appointments);
      else setError(agenda.status==='rejected'&&agenda.reason instanceof Error?agenda.reason.message:'Resposta inválida da agenda.');
      if(purchases.status==='fulfilled'&&Array.isArray(purchases.value))setOrders(purchases.value);
      else setOrderError('Não foi possível conferir as compras ligadas aos horários. A agenda consultada continua disponível.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [store, token, retry]);
  return <section id="fitness-portal-agenda" className="business-card" aria-labelledby="fitness-portal-agenda-title">
    <h2 id="fitness-portal-agenda-title">Minha agenda</h2><FitnessReviewQueue store={store} token={token}/>
    {orderError&&<p role="status">{orderError} <button type="button" className="secondary-button" onClick={()=>setRetry(value=>value+1)}>Conferir compras novamente</button></p>}
    {loading ? <p role="status">Consultando seus atendimentos…</p>
      : error ? <div role="alert">Não foi possível consultar a agenda: {error} <button type="button" className="secondary-button" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div>
      : appointments.length ? <ul className="fitness-records">{appointments.map(item => {const order=fitnessOrderForAppointment(orders,item.id);return <li key={item.id}>
        <strong>{dateTime.format(new Date(item.starts_at))}</strong>
        <span>{labels[item.status] || item.status} · Horário de Brasília</span>
        {order?<><strong>{order.offer_name}</strong>{order.snapshot?.modality&&<span>{order.snapshot.modality==='online'?'Online':'Presencial'}{order.snapshot.location_label?` · ${order.snapshot.location_label}`:''}</span>}{order.snapshot?.arrival_instructions&&<p>{order.snapshot.arrival_instructions}</p>}<Link className="secondary-button" to={fitnessPurchasePath(location.search,order.id)}>Abrir compra e opções deste horário</Link></>:<><small>{orderError?'Abra suas compras para conferir o atendimento.':'Se este horário foi combinado diretamente, consulte o profissional para alterar a reserva e confirmar local e instruções.'}</small><Link className="secondary-button" to={fitnessPurchasePath(location.search)}>Ver minhas compras e atendimentos</Link></>}
      </li>})}</ul> : <p>Nenhum atendimento aparece para esta conta. Horários de uma oferta paga só serão exibidos após escolha e confirmação no servidor.</p>}
  </section>;
}

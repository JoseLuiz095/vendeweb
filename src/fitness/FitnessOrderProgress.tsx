import type { FitnessOfferOrder } from '../services/fitnessOffersApi';

export function orderNextStep(order:FitnessOfferOrder){
 if(order.state==='cancelled'||order.state==='refunded')return {title:order.state==='refunded'?'Reembolso registrado':'Compra cancelada',description:'Esta compra não libera conteúdo. Outros acessos válidos são preservados.',step:-1};
 if(order.state==='pending')return {title:'Aguardando conferência',description:'A loja precisa identificar o crédito no extrato. O comprovante e o retorno desta tela não confirmam o pagamento.',step:1};
 if(order.fulfillment_state==='delivered')return {title:'Entrega concluída',description:'A entrega desta compra foi disponibilizada. O conteúdo continua sujeito ao vínculo e às suas autorizações.',step:3};
 if(order.fulfillment_state==='booking_pending')return {title:'Escolha seu atendimento',description:'Pagamento confirmado. Confira as condições e os horários disponíveis abaixo.',step:2};
 if(order.fulfillment_state==='scheduled'||order.fulfillment_state==='in_service')return {title:order.fulfillment_state==='scheduled'?'Atendimento agendado':'Em atendimento',description:'Confira o horário e as orientações desta contratação.',step:2};
 return {title:'Conteúdo em preparação',description:'Pagamento confirmado. O profissional ainda precisa preparar, revisar e disponibilizar sua entrega.',step:2};
}
export function FitnessOrderProgress({order}:{order:FitnessOfferOrder}){
 const next=orderNextStep(order);const booking=['assessment','combo','nutrition_consult'].includes(order.snapshot?.kind||'');
 return <div className="fitness-order-progress"><strong>{next.title}</strong>{next.step>=0&&<ol aria-label="Etapas da contratação">{['Pedido registrado','Conferir pagamento',booking?'Atendimento':'Preparar conteúdo','Entrega concluída'].map((label,index)=><li key={label} className={index<next.step?'is-done':index===next.step?'is-current':''} aria-current={index===next.step?'step':undefined}>{label}</li>)}</ol>}<p>{next.description}</p></div>;
}

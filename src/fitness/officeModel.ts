import type { BusinessStatus } from '../platform/api';
import type { FitnessOfferOrder } from '../services/fitnessOffersApi';
import type { FinancialEntry } from '../types';

export type OfficeArea='today'|'people'|'care'|'training'|'nutrition'|'assessment'|'agenda'|'contracts'|'finance'|'store'|'team'|'settings'|'partners';
export const officePaths:Record<OfficeArea,string>={today:'/admin',people:'/admin/fitness/pessoas',care:'/admin/fitness/atendimentos',training:'/admin/fitness/treinos',nutrition:'/admin/fitness/alimentacao',assessment:'/admin/fitness/avaliacoes',agenda:'/admin/fitness/agenda',contracts:'/admin/pedidos',finance:'/admin/financeiro',store:'/admin/fitness/loja',team:'/admin/fitness/equipe',settings:'/admin/fitness/ajustes',partners:'/admin/fitness/parceria'};
export const officeTitles:Record<OfficeArea,string>={today:'Hoje',people:'Alunos e pacientes',care:'Atendimentos',training:'Treinos e modelos',nutrition:'Alimentação',assessment:'Avaliações',agenda:'Agenda individual',contracts:'Contratações',finance:'Financeiro',store:'Minha loja',team:'Equipe e acesso',settings:'Configurações',partners:'Parceria e combos'};
export function isFitnessOffice(business:BusinessStatus|null,role:string|undefined,limited=false){return business?.profile?.primary_segment==='fitness'&&!limited&&['owner','admin','manager'].includes(role||'');}
export function officeArea(path:string,search:string,hash:string):OfficeArea|null{
 const params=new URLSearchParams(search);if(params.get('workspace')==='products'||params.get('legacy')==='1')return null;
 if(path==='/admin/operacao'){const tab=params.get('tab');return tab==='clients'?'people':null;}
 if(path==='/admin/fitness'){return ({'#treinos':'training','#evolucao':'care','#nutricao':'nutrition','#agenda-fitness':'agenda','#configuracoes-agenda':'agenda','#ofertas-fitness':'contracts','#alunos-fitness':'team'} as Record<string,OfficeArea>)[hash]||'today';}
 return (Object.entries(officePaths).find(([,value])=>value===path)?.[0] as OfficeArea)||null;
}
export const fulfillmentLabels:Record<string,string>={awaiting_payment:'Aguardando pagamento',booking_pending:'Horário a combinar',scheduled:'Agendado',in_service:'Em atendimento',review_pending:'Aguardando revisão',delivered:'Entregue',cancelled:'Cancelado',refunded:'Reembolsado'};
export const paymentLabels:Record<string,string>={pending:'A conferir',paid:'Recebido',cancelled:'Cancelado',refunded:'Reembolsado'};
export function deliveryLabel(order:FitnessOfferOrder){return fulfillmentLabels[order.fulfillment_state||'']||(order.state==='pending'?'Aguardando pagamento':'Consultar entrega');}
export function accessLabel(order:FitnessOfferOrder){if(order.state==='pending')return 'Aguardando pagamento';if(order.state==='cancelled'||order.state==='refunded')return 'Sem direito por esta compra';return order.fulfillment_state==='delivered'?'Conteúdo entregue':'Direito contratado · entrega pendente';}
export function fitnessCash(orders:FitnessOfferOrder[],entries:FinancialEntry[]){
 // Fitness orders and the product ledger are separate origins. No copied/manual
 // ledger row is created when presenting an existing Fitness receipt.
 const uniqueOrders=[...new Map(orders.map(o=>[o.id,o])).values()];
 const uniqueEntries=[...new Map(entries.map(e=>[e.id,e])).values()];
 const received=uniqueOrders.filter(o=>o.state==='paid').reduce((n,o)=>n+o.price_cents/100,0)+uniqueEntries.filter(e=>e.direction==='income'&&e.status==='paid').reduce((n,e)=>n+e.amount,0);
 const pending=uniqueOrders.filter(o=>o.state==='pending').reduce((n,o)=>n+o.price_cents/100,0)+uniqueEntries.filter(e=>e.direction==='income'&&e.status==='pending').reduce((n,e)=>n+e.amount,0);
 const expenses=uniqueEntries.filter(e=>e.direction==='expense'&&e.status==='paid').reduce((n,e)=>n+e.amount,0);
 return {received,pending,expenses,result:received-expenses};
}

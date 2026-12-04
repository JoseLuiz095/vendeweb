import type { Order, FinancialEntry } from '../types';
import type { PrintJob } from '../modules/printing3d';
export type PrintingSection = 'overview'|'catalog'|'quotes'|'orders'|'production'|'materials'|'costs'|'finance'|'partnership';
export const printingSections: Record<PrintingSection,{label:string;title:string;description:string;path:string}> = {
 overview:{label:'Mesa de trabalho',title:'Sua oficina, pronta para o dia',description:'Veja o que precisa de resposta, o que vai para a impressora e o que está pronto para entregar.',path:'/admin'},
 quotes:{label:'Orçamentos e projetos',title:'Da ideia ao orçamento aprovado',description:'Revise os arquivos, calcule o custo e combine o valor com o cliente antes de produzir.',path:'/admin/impressao-3d/orcamentos'},
 orders:{label:'Pedidos e entregas',title:'Cada pedido no seu próximo passo',description:'Pagamento, andamento e entrega na mesma visão. Produção e recebimento continuam independentes.',path:'/admin/pedidos'},
 production:{label:'Fila de impressão',title:'Organize a próxima impressão',description:'Prepare o arquivo, acompanhe o lote e confirme o resultado com o consumo real.',path:'/admin/impressao-3d/producao'},
 materials:{label:'Filamentos e materiais',title:'Saiba o que você tem para imprimir',description:'Consulte os saldos, antecipe reposições e registre as compras recebidas.',path:'/admin/estoque'},
 catalog:{label:'Catálogo de peças',title:'Uma vitrine organizada para vender',description:'Separe peças prontas e sob encomenda. Ajuste preço e publicação sem abrir a ficha inteira.',path:'/admin/produtos'},
 costs:{label:'Custos e precificação',title:'Um preço que sustenta seu trabalho',description:'Material, máquina, trabalho e margem em um cálculo por unidade, com os padrões da sua loja.',path:'/admin/impressao-3d/custos'},
 finance:{label:'Caixa e resultado',title:'Entenda o dinheiro da oficina',description:'Recebimentos, despesas e contas pendentes. Resultado de caixa separado da estimativa de produção.',path:'/admin/financeiro'},
 partnership:{label:'Sociedade',title:'Sócios, impressoras e divisão',description:'Cadastre sócios, vincule impressoras e filamentos e acompanhe o acerto.',path:'/admin/impressao-3d/sociedade'},
};
export const orderStageLabels: Record<Order['status'],string>={received:'Novo pedido',confirmed:'Confirmado',preparing:'Em produção',ready:'Pronto para retirada / envio',out_for_delivery:'Saiu para entrega',delivered:'Entregue',picked_up:'Retirado',cancelled:'Cancelado'};
export function orderLane(order:Order) {
 if(['delivered','picked_up','cancelled'].includes(order.status))return 'history';
 if(['ready','out_for_delivery'].includes(order.status))return 'delivery';
 if(order.status==='preparing')return 'production';
 return 'new';
}
export function officeFinance(entries:FinancialEntry[],month:string) {
 const selected=entries.filter(e=>e.occurredOn.slice(0,7)===month&&e.status!=='cancelled');
 const sum=(direction:'income'|'expense',status:'paid'|'pending')=>selected.filter(e=>e.direction===direction&&e.status===status).reduce((n,e)=>n+e.amount,0);
 return {entries:selected,income:sum('income','paid'),expense:sum('expense','paid'),pendingIncome:sum('income','pending'),pendingExpense:sum('expense','pending'),result:sum('income','paid')-sum('expense','paid')};
}
export function plannedJobMargin(jobs:PrintJob[]) {
 const priced=jobs.filter(j=>j.classification!=='private'&&!j.retry_of&&j.agreed_total_cents!=null&&j.quote_snapshot?.base_cents!=null);
 return {count:priced.length,revenue:priced.reduce((n,j)=>n+(j.agreed_total_cents||0),0),cost:priced.reduce((n,j)=>n+(j.quote_snapshot?.base_cents||0)*j.quantity,0)};
}

/** Presentation only. Values sent to the server stay unchanged. */
const stateLabels:Record<string,string>={
  draft:'Em revisão',payment_pending:'Aguardando conferência do pagamento',paid:'Pago',expired:'Reserva expirada',cancelled:'Cancelado',
  active:'Ativo',removed:'Removido',pending:'Pendente',approved:'Aprovado',rejected:'Recusado',completed:'Concluído',
  settled:'Repassado',partially_settled:'Repasse parcial',refunded:'Reembolsado',partial:'Parcial',done:'Concluído',
};
const urgencyLabels:Record<string,string>={none:'Sem urgência',not_required:'Sem urgência',pending:'Aguardando aceite',accepted:'Aceita',approved:'Aceita',rejected:'Recusada'};
export function moduleStateLabel(value:string):string{return stateLabels[value]||'Situação em conferência';}
export function urgencyLabel(value:string):string{return urgencyLabels[value]||'Consultar condições';}
export function moduleOrderNextStep(status:string):string{
  if(status==='draft')return 'Revise os itens e valores. Depois, conclua a revisão para gerar o Pix.';
  if(status==='payment_pending')return 'Confira o valor e a validade do Pix. Após pagar, aguarde a conferência manual da loja.';
  if(status==='paid')return 'Pagamento registrado pela loja. Combine os detalhes do atendimento ou da entrega.';
  if(status==='expired')return 'A reserva expirou. Consulte a loja antes de pagar ou fazer uma nova solicitação.';
  if(status==='cancelled')return 'Pedido cancelado. Se houve pagamento, acompanhe com a loja a situação do reembolso.';
  return 'Consulte a situação atual com a loja antes de tomar a próxima ação.';
}

import type { BusinessSegment } from '../../segments/businessSegments';

export const segmentTasks:Record<BusinessSegment,string>={
  food:'Monte um pedido e confira o total no painel.',
  confectionery:'Simule uma encomenda e revise os itens de produção.',
  printing3d:'Escolha uma peça e confira o valor solicitado na oficina.',
  florist:'Escolha um arranjo e veja os detalhes do pedido.',
  retail:'Monte uma sacola e confira as quantidades.',
  services:'Escolha um serviço e solicite um horário.',
  rentals:'Solicite uma data e confira a pendência na agenda.',
  personal:'Peça uma sessão e confira o horário do aluno.',
  nutrition:'Solicite uma consulta e abra a agenda do profissional.',
  fitness:'Simule o primeiro atendimento de um aluno.',
  beauty:'Escolha um procedimento e confira a solicitação na agenda.',
  creator:'Escolha uma oferta e explore as tarefas da campanha no painel.',
};

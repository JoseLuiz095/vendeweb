import type { BusinessSegment } from './businessSegments';

export type PlaybookDockIconKey = 'overview' | 'orders' | 'catalog' | 'finance' | 'schedule' | 'production' | 'clients';

export type SegmentQuickAction = {
  label: string;
  to: string;
  hint: string;
};

export type SegmentMobileShortcut = {
  label: string;
  to: string;
  iconKey: PlaybookDockIconKey;
};

export type SegmentPlaybook = {
  dailyFocusTitle: string;
  quickActions: [SegmentQuickAction, SegmentQuickAction, SegmentQuickAction];
  dailyChecklist: [string, string, string];
  aiSuggestions: [string, string, string];
  mobileDock: [SegmentMobileShortcut, SegmentMobileShortcut, SegmentMobileShortcut, SegmentMobileShortcut];
};

export const SEGMENT_PLAYBOOKS: Record<BusinessSegment, SegmentPlaybook> = {
  food: {
    dailyFocusTitle: 'Cozinha, pedidos e estoque do dia',
    quickActions: [
      { label: 'Painel de preparo', to: '/admin/pedidos', hint: 'Acompanhe pedidos novos e etapas da cozinha' },
      { label: 'Cobrar no balcão', to: '/admin/vendas-presenciais', hint: 'Registre vendas de balcão em segundos' },
      { label: 'Ingredientes e estoque', to: '/admin/estoque', hint: 'Confira itens críticos antes do pico' },
    ],
    dailyChecklist: [
      'Conferir cardápio ativo e horários de entrega/retirada.',
      'Revisar ingredientes e itens com estoque baixo antes do pico.',
      'Validar pedidos em preparo e comprovantes pendentes.',
    ],
    aiSuggestions: [
      'Quais pedidos aguardam preparo ou conferência de pagamento agora?',
      'Quais itens do cardápio estão com estoque baixo hoje?',
      'Como organizar horários de entrega e retirada para evitar atrasos?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Pedidos', to: '/admin/pedidos', iconKey: 'orders' },
      { label: 'Cardápio', to: '/admin/produtos', iconKey: 'catalog' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  confectionery: {
    dailyFocusTitle: 'Encomendas, produção e entregas por data',
    quickActions: [
      { label: 'Agenda de encomendas', to: '/admin/pedidos?queue=scheduled', hint: 'Priorize entregas e retiradas de hoje' },
      { label: 'Catálogo de doces', to: '/admin/produtos', hint: 'Ajuste pesos, tamanhos e embalagens' },
      { label: 'Insumos e estoque', to: '/admin/estoque', hint: 'Garanta matéria-prima para as receitas do dia' },
    ],
    dailyChecklist: [
      'Revisar encomendas agendadas e ordem de produção por entrega.',
      'Conferir disponibilidade de insumos e embalagens personalizadas.',
      'Confirmar sinais/comprovantes de pedidos antecipados.',
    ],
    aiSuggestions: [
      'Quais encomendas estão agendadas para entrega ou retirada hoje?',
      'Quais pedidos antecipados ainda aguardam confirmação de pagamento?',
      'Como estruturar variações de peso, tamanho e embalagem no catálogo?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Encomendas', to: '/admin/pedidos', iconKey: 'orders' },
      { label: 'Doces', to: '/admin/produtos', iconKey: 'catalog' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  retail: {
    dailyFocusTitle: 'Vendas, variações e giro de estoque',
    quickActions: [
      { label: 'Vendas e pedidos', to: '/admin/pedidos', hint: 'Separe pedidos e confira entregas' },
      { label: 'Catálogo e variações', to: '/admin/produtos', hint: 'Gerencie tamanhos, cores e códigos' },
      { label: 'Inventário e reposição', to: '/admin/estoque', hint: 'Acompanhe unidades e itens parados' },
    ],
    dailyChecklist: [
      'Separar pedidos confirmados e atualizar status de envio.',
      'Checar produtos com poucas unidades para reposição.',
      'Revisar itens parados para ações promocionais.',
    ],
    aiSuggestions: [
      'Quais produtos estão com estoque baixo e precisam de reposição?',
      'Quais pedidos aguardam separação ou confirmação de pagamento?',
      'Como destacar produtos com menor giro no catálogo?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Vendas', to: '/admin/pedidos', iconKey: 'orders' },
      { label: 'Produtos', to: '/admin/produtos', iconKey: 'catalog' },
      { label: 'Estoque', to: '/admin/estoque', iconKey: 'finance' },
    ],
  },
  printing3d: {
    dailyFocusTitle: 'Fila de impressão, filamentos e projetos',
    quickActions: [
      { label: 'Fila de impressão', to: '/admin/impressao-3d/producao', hint: 'Acompanhe impressoras e lotes ativos' },
      { label: 'Orçamentos e projetos', to: '/admin/impressao-3d/orcamentos', hint: 'Revise solicitações com arquivos e prazos' },
      { label: 'Filamentos e custos', to: '/admin/estoque', hint: 'Monitore carretéis e desperdícios' },
    ],
    dailyChecklist: [
      'Conferir fila ativa por impressora e prazos de entrega.',
      'Validar saldo de filamentos por carretel antes de iniciar lotes.',
      'Responder orçamentos sob medida e revisar margem de custo.',
    ],
    aiSuggestions: [
      'Quais pedidos e projetos 3D estão aguardando produção ou orçamento?',
      'Quais filamentos ou materiais estão perto do mínimo?',
      'Como revisar custos reais e margem antes de aprovar um orçamento?',
    ],
    mobileDock: [
      { label: 'Oficina', to: '/admin', iconKey: 'overview' },
      { label: 'Fila 3D', to: '/admin/impressao-3d/producao', iconKey: 'production' },
      { label: 'Pedidos', to: '/admin/pedidos', iconKey: 'orders' },
      { label: 'Materiais', to: '/admin/estoque', iconKey: 'catalog' },
    ],
  },
  rentals: {
    dailyFocusTitle: 'Agenda de locações, retiradas e devoluções',
    quickActions: [
      { label: 'Reservas e equipamentos', to: '/admin/modulos?tab=rentals', hint: 'Evite conflitos de data e controle cauções' },
      { label: 'Pedidos e contratos', to: '/admin/pedidos', hint: 'Acompanhe aprovações e pagamentos' },
      { label: 'Catálogo de locação', to: '/admin/produtos', hint: 'Bloqueie itens em manutenção' },
    ],
    dailyChecklist: [
      'Conferir retiradas e devoluções programadas para hoje.',
      'Registrar checklist e fotos na entrega e retorno dos itens.',
      'Verificar itens em manutenção para evitar reservas conflitantes.',
    ],
    aiSuggestions: [
      'Quais reservas ou entregas acontecem hoje e precisam de conferência?',
      'Quais pagamentos ou cauções ainda estão pendentes?',
      'Como organizar bloqueios de manutenção no catálogo de locações?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Reservas', to: '/admin/modulos?tab=rentals', iconKey: 'schedule' },
      { label: 'Pedidos', to: '/admin/pedidos', iconKey: 'orders' },
      { label: 'Itens', to: '/admin/produtos', iconKey: 'catalog' },
    ],
  },
  services: {
    dailyFocusTitle: 'Agenda técnica, ordens e atendimentos',
    quickActions: [
      { label: 'Agenda de atendimentos', to: '/admin/operacao?tab=appointments', hint: 'Organize horários por profissional' },
      { label: 'Contratações e serviços', to: '/admin/pedidos', hint: 'Acompanhe aprovações e execução' },
      { label: 'Atendimento ao cliente', to: '/admin/atendimento', hint: 'Converse com clientes e confira solicitações' },
    ],
    dailyChecklist: [
      'Confirmar horários agendados e responsáveis de hoje.',
      'Atualizar materiais utilizados e aprovações de orçamento.',
      'Conferir recebimentos e garantias de serviços concluídos.',
    ],
    aiSuggestions: [
      'Quais atendimentos e contratações precisam de atenção hoje?',
      'Quais recebimentos ainda aguardam confirmação?',
      'Como agilizar orçamentos e retorno pós-serviço com os clientes?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Agenda', to: '/admin/operacao?tab=appointments', iconKey: 'schedule' },
      { label: 'Clientes', to: '/admin/operacao?tab=clients', iconKey: 'clients' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  florist: {
    dailyFocusTitle: 'Arranjos, entregas surpresa e perecíveis',
    quickActions: [
      { label: 'Encomendas e entregas', to: '/admin/pedidos', hint: 'Confira mensagens de cartão e destinatários' },
      { label: 'Flores e arranjos', to: '/admin/produtos', hint: 'Ajuste disponibilidade do dia e sazonais' },
      { label: 'Estoque de flores', to: '/admin/estoque', hint: 'Controle giro rápido de perecíveis' },
    ],
    dailyChecklist: [
      'Verificar encomendas com entrega surpresa e dados do destinatário.',
      'Conferir cartões e mensagens personalizadas antes da saída.',
      'Revisar flores perecíveis disponíveis para arranjos de hoje.',
    ],
    aiSuggestions: [
      'Quais entregas de arranjos estão programadas para hoje?',
      'Quais flores ou complementos estão com estoque baixo?',
      'Como preparar campanhas sazonais sem perder flores perecíveis?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Encomendas', to: '/admin/pedidos', iconKey: 'orders' },
      { label: 'Arranjos', to: '/admin/produtos', iconKey: 'catalog' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  personal: {
    dailyFocusTitle: 'Alunos, treinos e renovações de consultoria',
    quickActions: [
      { label: 'Alunos ativos', to: '/admin/operacao?tab=clients', hint: 'Acompanhe evolução e fichas de treino' },
      { label: 'Agenda do dia', to: '/admin/operacao?tab=appointments', hint: 'Consulte avaliações e horários presenciais' },
      { label: 'Automações e lembretes', to: '/admin/automacoes', hint: 'Envie check-ins e lembretes de renovação' },
    ],
    dailyChecklist: [
      'Revisar agenda de avaliações e sessões presenciais do dia.',
      'Acompanhar alunos com fichas próximas da revisão.',
      'Enviar lembretes de acompanhamento e renovação de pacotes.',
    ],
    aiSuggestions: [
      'Quais módulos e fluxos administrativos estão ativos para meus alunos?',
      'Quais contratações aguardam confirmação de pagamento?',
      'Como estruturar pacotes de consultoria e acompanhamento recorrente?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Alunos', to: '/admin/operacao?tab=clients', iconKey: 'clients' },
      { label: 'Agenda', to: '/admin/operacao?tab=appointments', iconKey: 'schedule' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  fitness: {
    dailyFocusTitle: 'Frequência, turmas, matrículas e avaliações',
    quickActions: [
      { label: 'Operação Fitness', to: '/admin/fitness', hint: 'Gerencie horários, turmas e presença' },
      { label: 'Alunos e treinos', to: '/admin/operacao?tab=clients', hint: 'Acompanhe evolução e área do aluno' },
      { label: 'Financeiro da academia', to: '/admin/financeiro', hint: 'Confira mensalidades e recebimentos' },
    ],
    dailyChecklist: [
      'Conferir capacidade das aulas coletivas e presença do dia.',
      'Acompanhar matrículas novas e mensalidades a vencer.',
      'Revisar avaliações físicas agendadas com os instrutores.',
    ],
    aiSuggestions: [
      'Quais recebimentos ou renovações da academia merecem atenção hoje?',
      'Quais horários e módulos Fitness estão habilitados na loja?',
      'Como reduzir faltas e inadimplência nas aulas e mensalidades?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Academia', to: '/admin/fitness', iconKey: 'schedule' },
      { label: 'Alunos', to: '/admin/operacao?tab=clients', iconKey: 'clients' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  nutrition: {
    dailyFocusTitle: 'Consultas, retornos e área do paciente',
    quickActions: [
      { label: 'Agenda de consultas', to: '/admin/operacao?tab=appointments', hint: 'Veja primeiras consultas e retornos' },
      { label: 'Pacientes', to: '/admin/operacao?tab=clients', hint: 'Organize cadastros e acompanhamentos' },
      { label: 'Pacotes e financeiro', to: '/admin/financeiro', hint: 'Confira pagamentos de consultas e planos' },
    ],
    dailyChecklist: [
      'Confirmar consultas e retornos agendados para hoje.',
      'Verificar questionários de acompanhamento sem envio de dados sensíveis à IA.',
      'Checar pacientes próximos da janela de retorno.',
    ],
    aiSuggestions: [
      'Quais pacotes ou consultas aguardam confirmação de pagamento?',
      'Quais módulos administrativos estão ativos para meu consultório?',
      'Como organizar retornos e lembretes de consulta sem expor dados sensíveis?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Agenda', to: '/admin/operacao?tab=appointments', iconKey: 'schedule' },
      { label: 'Pacientes', to: '/admin/operacao?tab=clients', iconKey: 'clients' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
  beauty: {
    dailyFocusTitle: 'Horários, sinais e atendimentos do salão',
    quickActions: [
      {label:'Agenda de hoje',to:'/admin/beleza?tab=agenda',hint:'Confira os horários e encaixes'},
      {label:'Serviços e preços',to:'/admin/beleza?tab=servicos',hint:'Edite preços por tamanho e duração'},
      {label:'Recebimentos',to:'/admin/beleza?tab=caixa',hint:'Confira sinais, saldos e repasses'},
    ],
    dailyChecklist:['Conferir reservas e pagamentos de sinal.','Preparar materiais e agenda dos profissionais.','Concluir comandas e conciliar os recebimentos.'],
    aiSuggestions:['Como organizar os atendimentos do dia?','Como divulgar horários disponíveis?','Como configurar pacotes de serviços sem perder margem?'],
    mobileDock:[{label:'Hoje',to:'/admin',iconKey:'overview'},{label:'Agenda',to:'/admin/beleza?tab=agenda',iconKey:'schedule'},{label:'Clientes',to:'/admin/beleza?tab=clientes',iconKey:'clients'},{label:'Caixa',to:'/admin/beleza?tab=caixa',iconKey:'finance'}],
  },
  creator: {
    dailyFocusTitle: 'Campanhas, links, parcerias e ofertas digitais',
    quickActions: [
      { label: 'Campanhas e links', to: '/admin/operacao?tab=campaigns', hint: 'Gerencie links ativos e parcerias' },
      { label: 'Produtos digitais', to: '/admin/produtos', hint: 'Atualize ofertas, mentorias e mídia kit' },
      { label: 'Conversões e análises', to: '/admin/analytics', hint: 'Acompanhe cliques e vendas por canal' },
    ],
    dailyChecklist: [
      'Revisar links ativos da página e campanhas em veiculação.',
      'Acompanhar entregas e prazos de parcerias comerciais.',
      'Conferir vendas de produtos digitais e conversões recentes.',
    ],
    aiSuggestions: [
      'Quais pedidos ou contratações de parcerias estão pendentes hoje?',
      'Quais módulos de campanhas e links estão ativos na minha conta?',
      'Como organizar ofertas digitais e links rastreáveis para campanhas?',
    ],
    mobileDock: [
      { label: 'Hoje', to: '/admin', iconKey: 'overview' },
      { label: 'Campanhas', to: '/admin/operacao?tab=campaigns', iconKey: 'schedule' },
      { label: 'Ofertas', to: '/admin/produtos', iconKey: 'catalog' },
      { label: 'Caixa', to: '/admin/financeiro', iconKey: 'finance' },
    ],
  },
};

export function getSegmentPlaybook(segment: BusinessSegment): SegmentPlaybook {
  return SEGMENT_PLAYBOOKS[segment] || SEGMENT_PLAYBOOKS.food;
}

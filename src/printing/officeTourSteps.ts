import type { WorkspaceTourStep } from '../workbench/WorkspaceTour';
import type { PrintingSection } from './officeModel';

export const printingTourSteps: Record<PrintingSection, WorkspaceTourStep[]> = {
  overview: [
    {
      target: '[data-tour="office-nav"]',
      title: 'Menu rápido da oficina 3D',
      description: 'Navegue entre Mesa de trabalho, Calculadora, Catálogo, Orçamentos, Fila 3D, Filamentos, Pedidos e Caixa sem procurar no menu lateral.',
    },
    {
      target: '[data-tour="overview-flow"]',
      title: 'Fluxo do dia em 4 etapas',
      description: 'Clique em qualquer etapa para calcular um produto novo, responder um orçamento, acompanhar a impressora ou entregar um pedido.',
    },
    {
      target: '[data-tour="overview-metrics"]',
      title: 'Pendências imediatas',
      description: 'Veja quantos projetos aguardam resposta, lotes na fila da impressora, o caixa recebido hoje e pedidos prontos para entrega.',
    },
    {
      target: '[data-tour="overview-shortcuts"]',
      title: 'Atalhos diretos da oficina',
      description: 'Acesse rapidamente seu estoque de filamentos, o catálogo protegido contra copyright, a calculadora ou o resultado financeiro.',
    },
  ],
  costs: [
    {
      target: '[data-tour="office-nav"]',
      title: 'Troque de área quando quiser',
      description: 'Depois de calcular e gerar o produto, abra o Catálogo ou a Fila de impressão com um clique.',
    },
    {
      target: '[data-tour="calc-panel"]',
      title: 'Calculadora intuitiva com presets',
      description: 'Importe seu arquivo .3mf/.gcode ou escolha impressora, material e canal de venda. Veja o lucro por peça e o retorno por hora.',
    },
    {
      target: '[data-tour="calc-builder"]',
      title: 'Gere o produto com preço declarado',
      description: 'Ao calcular, crie o produto próprio direto no catálogo com o valor calculado — ou envie para o Escudo Anti-Copyright do MakerWorld.',
    },
  ],
  catalog: [
    {
      target: '[data-tour="catalog-toolbar"]',
      title: 'Três formas de adicionar peças',
      description: 'Cadastre manualmente, calcule o preço antes de criar ou traga projetos do MakerWorld com proteção jurídica de licença e fotos próprias.',
    },
    {
      target: '[data-tour="catalog-filters"]',
      title: 'Filtre prontas, encomendas e licenças',
      description: 'Acompanhe rapidamente peças prontas, sob encomenda, ocultas e modelos importados que ainda exigem revisão de licença.',
    },
    {
      target: '[data-tour="catalog-grid"]',
      title: 'Ajuste rápido de preço e origem',
      description: 'Atualize preço e publicação direto no card ou revise o Escudo Anti-Copyright de modelos externos.',
    },
  ],
  quotes: [
    {
      target: '[data-tour="office-nav"]',
      title: 'Orçamentos ligados à produção',
      description: 'Ao aprovar um orçamento personalizado, a oficina cria o lote correspondente na Fila de impressão.',
    },
    {
      target: '[data-tour="quotes-workspace"]',
      title: 'Projetos e arquivos dos clientes',
      description: 'Importe arquivos fatiados, aplique a calculadora no orçamento, baixe os anexos do cliente e converse no WhatsApp.',
    },
  ],
  production: [
    {
      target: '[data-tour="production-capacity"]',
      title: 'Capacidade diária da impressora',
      description: 'Defina quantas horas de máquina tem no dia e encaixe os lotes sem sobrecarregar sua bancada.',
    },
    {
      target: '[data-tour="production-workspace"]',
      title: 'Do preparo ao consumo real',
      description: 'Associe o filamento, inicie a impressão e registre o consumo real no fim — inclusive se uma impressão falhar.',
    },
  ],
  materials: [
    {
      target: '[data-tour="materials-toolbar"]',
      title: 'Carretéis e compras planejadas',
      description: 'Cadastre filamentos em gramas ou quilos e registre o recebimento das compras para atualizar saldo e custo médio.',
    },
    {
      target: '[data-tour="materials-grid"]',
      title: 'Saldo, fila e uso na calculadora',
      description: 'Confira a barra de nível de cada carretel, quanto já está previsto na fila e leve o custo médio direto para a calculadora.',
    },
  ],
  orders: [
    {
      target: '[data-tour="orders-toolbar"]',
      title: 'Pedidos do catálogo e balcão',
      description: 'Busque por número, cliente ou peça e registre novos pedidos diretamente para peças já precificadas.',
    },
    {
      target: '[data-tour="orders-board"]',
      title: 'Etapas independentes do pagamento',
      description: 'Avance o pedido de novo até entregue e confira o recebimento em uma conferência separada e segura.',
    },
  ],
  finance: [
    {
      target: '[data-tour="finance-toolbar"]',
      title: 'Controle mensal do caixa',
      description: 'Selecione o mês, registre despesas da oficina e consulte documentos na visão avançada.',
    },
    {
      target: '[data-tour="finance-metrics"]',
      title: 'Produção estimada não é caixa',
      description: 'Acompanhe entradas realizadas, saídas e contas a pagar separados da margem estimada dos lotes.',
    },
  ],
  partnership: [],
};

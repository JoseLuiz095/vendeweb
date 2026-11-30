# Cliente e próximos passos de venda
Classificação: shared_future. Escopo: impressão 3D, varejo, serviços e locações. Alimentação, confeitaria, Fitness e o preset Doce Lua preservam a apresentação atual.

Cliente: produtos salvos por loja no navegador, filtro de salvos e ordenação por preço/nome. Os valores e disponibilidade usam os dados existentes; a preferência não altera carrinho ou cria pedido. Recursos aplicados a produtos, não a reservas ou agendamentos. Animações leves dos cartões e feedback de botões respeitam prefers-reduced-motion.

Lojista: área Próximos passos das vendas apresenta recebimento, preparação e entrega com contagem dos pedidos carregados e links às filas existentes. Não apresenta a amostra carregada como total histórico. Serviços, locações e impressão têm acessos às áreas próprias quando o módulo está ativo. Falha de consulta não vira zero confirmado.

Impressão 3D: atalho de recebimentos aplica filtro pending na tela de pedidos. A calculadora inicia com gramas, custo do filamento por grama, tempo e margem. Detalhar custos revela a composição atual. Alternar modos não apaga nem desconsidera valores detalhados. Uma observação informa que os padrões atuais continuam no cálculo e que o resultado não comprova lucro real. Padrões de loja são salvos somente no modo detalhado.

Reaproveitamento: ProductCard, Home, PrintCalculator, contextos e serviços VendeWeb; ícones Lucide já instalados; CSS e APIs nativas do navegador. Sem nova biblioteca, framework, alteração de preço no servidor, schema, RLS ou pagamento. A mudança implementa recursos de descoberta e condução de tarefas; não é uma remodelação integral de checkout nem dos módulos internos.

Validação proposta: CI de tipos e Playwright com dados fictícios em quatro larguras, persistência de produtos salvos, modo de movimento reduzido, preservação do alimentício e alternância da calculadora. Conferir os resultados da revisão antes de publicar.

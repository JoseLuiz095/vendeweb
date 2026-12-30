# Cobertura estrutural do VendeWeb

Base 2de1bf88 · 30/12/2026. A tabela registra 69 entradas de App.tsx e a entrada Pix independente em main.tsx. As colunas de testes indicam referências literais em arquivos de teste, sem comprovar execução ou cobertura. Confira os resultados por cenário no diagnóstico.

## Rotas e destinos

| Entrada | Destino e variações | Controle inicial | Specs com o caminho |
|---|---|---|---:|
| `/fitness/:storeId/treinos` | [FitnessStudentPortal](../src/pages/fitness/FitnessStudentPortal.tsx) | Portal do aluno | 11 |
| `/fitness/:storeId` | [FitnessAccess](../src/pages/fitness/FitnessAccess.tsx) → Navigate | Somente DEV | 11 |
| `/profissional` | [ProfessionalPortal](../src/platform/ProfessionalPortal.tsx) | Portal profissional | 2 |
| `/modulos/eventos/:sellerId` | [EventsPage](../src/modules/EventsPage.tsx) | Fora da guarda admin² | 4 |
| `/modulos/eventos/pedido/:eventOrderId` | [EventsPage](../src/modules/EventsPage.tsx) | Fora da guarda admin² | 0 |
| `/` | [Home](../src/pages/store/Home.tsx) | Fora da guarda admin² | — |
| `/produto/:slug` | [ProductDetail](../src/pages/store/ProductDetail.tsx) | Fora da guarda admin² | 28 |
| `/carrinho` | [Cart](../src/pages/store/Cart.tsx) | Fora da guarda admin² | 9 |
| `/finalizar` | [Checkout](../src/pages/store/Checkout.tsx) | Fora da guarda admin² | 13 |
| `/:storeSlug` | [Home](../src/pages/store/Home.tsx) | Fora da guarda admin² | — |
| `/:storeSlug/produto/:slug` | [ProductDetail](../src/pages/store/ProductDetail.tsx) | Fora da guarda admin² | 28 |
| `/:storeSlug/carrinho` | [Cart](../src/pages/store/Cart.tsx) | Fora da guarda admin² | 9 |
| `/:storeSlug/finalizar` | [Checkout](../src/pages/store/Checkout.tsx) | Fora da guarda admin² | 13 |
| `/conversa/pedido` | [CustomerConversation](../src/pages/conversation/CustomerConversation.tsx) | Fora da guarda admin² | 3 |
| `/pedido/:orderId` | [OrderSuccess](../src/pages/store/OrderSuccess.tsx) | Fora da guarda admin² | 37 |
| `/:storeSlug/pedido/:orderId` | [OrderSuccess](../src/pages/store/OrderSuccess.tsx) | Fora da guarda admin² | 37 |
| `/cadastro` | [SelfSignup](../src/pages/store/SelfSignup.tsx) | Fora da guarda admin² | 9 |
| `/cadastro/confirmar` | [SignupComplete](../src/pages/store/SignupComplete.tsx) | Fora da guarda admin² | 2 |
| `/admin/login` | [AdminLogin](../src/pages/admin/Login.tsx) | Acesso à conta | 4 |
| `/admin/esqueci-senha` | [ForgotPassword](../src/pages/admin/ForgotPassword.tsx) | Acesso à conta | 3 |
| `/admin/redefinir-senha` | [ResetPassword](../src/pages/admin/ResetPassword.tsx) | Acesso à conta | 4 |
| `/admin/primeiro-acesso` | [FirstAccessPassword](../src/pages/admin/FirstAccessPassword.tsx) | Vínculo ativo¹ | 0 |
| `/admin` | [BeautyHomeRoute](../src/beauty/BeautyHomeRoute.tsx) → [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (overview) → [Dashboard](../src/pages/admin/Dashboard.tsx) | Vínculo ativo¹ | 82 |
| `/admin/primeiros-passos` | [Onboarding](../src/pages/admin/Onboarding.tsx) | Vínculo ativo¹ | 3 |
| `/admin/analytics` | [Analytics](../src/pages/admin/Analytics.tsx) | Vínculo ativo¹ | 5 |
| `/admin/financeiro` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (finance) → [Finance](../src/pages/admin/Finance.tsx) | Vínculo ativo¹ | 8 |
| `/admin/produtos` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (catalog) → [ProductsAdmin](../src/pages/admin/Products.tsx) | Vínculo ativo¹ | 20 |
| `/admin/estoque` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (materials) → [InventoryWorkspace](../src/pages/admin/InventoryWorkspace.tsx) | Vínculo ativo¹ | 11 |
| `/admin/estoque-locais` | [LegacyStockLocations](../src/pages/admin/InventoryWorkspace.tsx) | Vínculo ativo¹ | 5 |
| `/admin/produtos/novo` | [ProductForm](../src/pages/admin/ProductForm.tsx) | Vínculo ativo¹ | 3 |
| `/admin/produtos/:id` | [ProductForm](../src/pages/admin/ProductForm.tsx) | Vínculo ativo¹ | 20 |
| `/admin/categorias` | [CategoriesAdmin](../src/pages/admin/Categories.tsx) | Vínculo ativo¹ | 4 |
| `/admin/pedidos` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (orders) → [OrdersAdmin](../src/pages/admin/Orders.tsx) | Vínculo ativo¹ | 31 |
| `/admin/entregas` | [DeliveryZonesAdmin](../src/pages/admin/DeliveryZones.tsx) | Vínculo ativo¹ | 4 |
| `/admin/configuracoes` | [SettingsAdmin](../src/pages/admin/Settings.tsx) | Vínculo ativo¹ | 15 |
| `/admin/vendas-presenciais` | [CounterSales](../src/pages/admin/CounterSales.tsx) | Vínculo ativo¹ | 1 |
| `/admin/plano` | [AdminPlan](../src/pages/admin/Plan.tsx) | Vínculo ativo¹ | 3 |
| `/admin/impressao-3d/orcamentos` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (quotes) | Vínculo ativo¹ | 3 |
| `/admin/impressao-3d/producao` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (production) | Vínculo ativo¹ | 2 |
| `/admin/impressao-3d/custos` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (costs) | Vínculo ativo¹ | 4 |
| `/admin/impressao-3d/sociedade` | [PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) (partnership) | Vínculo ativo¹ | 0 |
| `/admin/modulos` | [ModulesPage](../src/modules/ModulesPage.tsx) | Vínculo ativo¹ | 7 |
| `/admin/negocio` | [BusinessModules](../src/platform/BusinessModules.tsx) | Vínculo ativo¹ | 3 |
| `/admin/operacao` | [BeautyHomeRoute](../src/beauty/BeautyHomeRoute.tsx) → [BusinessOperations](../src/platform/OperationsPage.tsx) | Vínculo ativo¹ | 7 |
| `/admin/beleza` | [BeautyAdmin](../src/beauty/BeautyAdmin.tsx) | Vínculo ativo¹ | 2 |
| `/admin/fitness` | [FitnessAdmin](../src/platform/FitnessAdminPage.tsx) | Vínculo ativo¹ | 4 |
| `/admin/fitness/:officeArea` | Navigate | Vínculo ativo¹ | 4 |
| `/admin/ia` | [StoreAI](../src/pages/admin/StoreAI.tsx) | Vínculo ativo¹ | 2 |
| `/admin/automacoes` | [AutomationsAdmin](../src/pages/admin/Automations.tsx) | Vínculo ativo¹ | 0 |
| `/admin/atendimento` | [SupportInbox](../src/support/SupportInbox.tsx) | Vínculo ativo¹ | 1 |
| `/admin/mesas` | [TablesAndWaiter](../src/pages/admin/TablesAndWaiter.tsx) | Vínculo ativo¹ | 0 |
| `/admin/gestao-comercial` | [CommercialSuite](../src/pages/admin/CommercialSuite.tsx) | Vínculo ativo¹ | 2 |
| `/admin-master/login` | [MasterLogin](../src/pages/master/Login.tsx) | Login Master | 2 |
| `/admin-master/mfa` | [MasterMfa](../src/pages/master/Mfa.tsx) | Admin da plataforma | 1 |
| `/admin-master` | [MasterDashboard](../src/pages/master/Dashboard.tsx) | Master + AAL2 | 19 |
| `/admin-master/operacao` | [MasterOperationsCenter](../src/pages/master/OperationsCenter.tsx) | Master + AAL2 | 0 |
| `/admin-master/lojas` | [MasterStores](../src/pages/master/Stores.tsx) | Master + AAL2 | 7 |
| `/admin-master/indicadores` | [MasterStoreIndicators](../src/pages/master/StoreIndicators.tsx) | Master + AAL2 | 1 |
| `/admin-master/solicitacoes` | [MasterSignupRequests](../src/pages/master/SignupRequests.tsx) | Master + AAL2 | 4 |
| `/admin-master/planos` | [MasterPlans](../src/pages/master/Plans.tsx) | Master + AAL2 | 2 |
| `/admin-master/pagamentos` | [MasterPayments](../src/pages/master/Payments.tsx) | Master + AAL2 | 2 |
| `/admin-master/demonstracao` | [DemoProvisioning](../src/pages/master/DemoProvisioning.tsx) | Master + AAL2 | 0 |
| `/admin-master/expansao` | [MasterCommercialExpansion](../src/pages/master/CommercialExpansion.tsx) | Master + AAL2 | 1 |
| `/admin-master/diagnostico` | [MasterDiagnostics](../src/pages/master/Diagnostics.tsx) | Master + AAL2 | 5 |
| `/admin-master/ia` | [MasterAIHistory](../src/pages/master/AIHistorySettings.tsx) | Master + AAL2 | 1 |
| `/admin-master/modulos` | [ModulesPage](../src/modules/ModulesPage.tsx) | Master + AAL2 | 2 |
| `/admin-master/segmentos` | [BusinessModules](../src/platform/BusinessModules.tsx) | Master + AAL2 | 1 |
| `/404` | [NotFound](../src/pages/NotFound.tsx) | Fora da guarda admin² | 1 |
| Demais caminhos | [NotFound](../src/pages/NotFound.tsx) | Fora da guarda admin² | — |

¹ Primeiro acesso exige troca de senha. Acesso limitado permite preparação da loja, cadastro, categorias, estoque, entregas, configuração e negócio. As permissões do módulo e do banco continuam necessárias. A oficina usa owner, admin ou manager no segmento 3D. A rota antiga de área fitness redireciona ao painel.

² Vitrine e home comercial compartilham Home conforme domínio. A entrada pública não concede leitura de um pedido, conversa ou arquivo. Verificar token, vínculo e loja no serviço correspondente.

O link de pagamento manual tem montagem própria em [main.tsx](../src/main.tsx). A rota `/pagamento/pix` abre [OrderPayment](../src/pages/store/OrderPayment.tsx) sem os provedores da vitrine. Verificar validade do link, Pix e recuperação sem incluir o token na telemetria.

## Checklist funcional das 70 entradas

A varredura exploratória do build abriu os 69 caminhos do roteador e a entrada Pix, além de painel e vitrine por ramo. Foram 94 visitas com dados sintéticos. Em cada visita a janela foi ajustada a 390, 320, 768 e 1366 px. A medição não encontrou rolagem horizontal na raiz. Redirecionamento, falta de autorização, dados incompletos e estados ainda carregando podem impedir a observação do conteúdo final. Não há certificação de acessibilidade ou homologação de todas as tarefas.

**Como ler** — Cada sequência descreve etapas de negócio para revisão. O nome na última coluna identifica uma bateria com verificação funcional parcial da superfície. “Rota” indica apenas inventário e tentativa de abertura. Em todos os casos ainda falta concluir a jornada com uma loja autorizada e dados persistidos. Os pontos de revisão são hipóteses ou critérios de aceitação, sem estimar cliques, adoção ou receita.

| Caminho | Jornada de referência | Ponto a conferir | Evidência parcial |
|---|---|---|---|
| `/fitness/:storeId/treinos` | Abrir ficha → registrar série → descansar → retomar | Preservar a fila por aluno e loja após perda de rede | Portal |
| `/fitness/:storeId` | Entrar no acesso de desenvolvimento | Confirmar redirecionamento em produção e ausência de atalhos pelo código | Rota |
| `/profissional` | Identificar profissional → selecionar vínculo → atender | Evitar nova busca de aluno sem mudar a autoria | Rota |
| `/modulos/eventos/:sellerId` | Selecionar oferta → escolher período → solicitar | Informar capacidade antes do sinal e não prometer disponibilidade desconhecida | Rota |
| `/modulos/eventos/pedido/:eventOrderId` | Abrir link → consultar reserva → atualizar situação | Pedir o link completo, rejeitar retorno incompleto e repetir apenas leitura | Reserva |
| `/` | Conhecer ramo → experimentar → iniciar cadastro | Distinguir locação de serviços e preservar segmento no CTA | Comercial |
| `/produto/:slug` | Ver item → escolher opções → adicionar | Exibir opção obrigatória perto da ação e preservar o ponto | Rota |
| `/carrinho` | Revisar itens → ajustar quantidade → finalizar | Validar o saldo do local sem somar outros pontos | Compra |
| `/finalizar` | Identificar → conferir → enviar | Conservar rascunho na falha e impedir confirmação duplicada | Compra |
| `/:storeSlug` | Escolher ponto → buscar → comprar | Usar busca do ramo e recalcular disponibilidade ao trocar o ponto | Compra |
| `/:storeSlug/produto/:slug` | Abrir produto → personalizar → confirmar | Preservar personalização e origem da loja ao voltar | Rota |
| `/:storeSlug/carrinho` | Conferir saldo → ajustar quantidade → continuar | Não deixar outra vitrine sobrescrever o carrinho | Compra |
| `/:storeSlug/finalizar` | Revisar entrega → escolher pagamento → enviar | Não afirmar sucesso se o pedido falhar | Compra |
| `/conversa/pedido` | Abrir conversa → anexar → enviar | Preservar o texto se o anexo falhar e avisar sobre expiração | Rota |
| `/pedido/:orderId` | Abrir pedido → verificar estado | Explicar link vencido sem expor o pedido de outro cliente | Rota |
| `/:storeSlug/pedido/:orderId` | Abrir confirmação → acompanhar etapa | Manter loja e pedido corretos ao atualizar | Rota |
| `/cadastro` | Escolher ramo → preparar catálogo → revisar plano | Focar campo pendente. Manter categorias manuais ao editar descrição | Cadastro |
| `/cadastro/confirmar` | Confirmar cadastro → abrir acesso | Mostrar quando a conta já existe e o próximo passo autorizado | Rota |
| `/admin/login` | Identificar conta → escolher modo → entrar | Conservar destino permitido após autenticação | Rota |
| `/admin/esqueci-senha` | Informar e-mail → solicitar recuperação | Dar retorno neutro, sem revelar contas cadastradas | Rota |
| `/admin/redefinir-senha` | Abrir link → trocar senha → voltar | Dar nova saída para link expirado, sem propagar tokens | Rota |
| `/admin/primeiro-acesso` | Definir senha → concluir primeiro acesso | Respeitar troca obrigatória e retornar ao painel da loja | Rota |
| `/admin` | Selecionar loja → conferir pendências → agir | Separar indicador indisponível de zero e repetir apenas a consulta afetada | Diagnóstico |
| `/admin/primeiros-passos` | Conferir preparação → executar próxima tarefa | Distinguir PDV de um pedido realmente originado na vitrine | Início |
| `/admin/analytics` | Definir período → comparar → detalhar | Levar filtros para a origem dos números, sem misturar pontos | Rota |
| `/admin/financeiro` | Conferir entradas → revisar pendências → conciliar | Preservar competência e distinguir pagamento de entrega | Rota |
| `/admin/produtos` | Buscar → abrir ações → editar | Escape recolhe opções e devolve foco. Testar desativados, lote e paginação | Catálogo |
| `/admin/estoque` | Selecionar ponto → movimentar → conferir saldo | Preservar filtros após transferência e tratar reserva sem saldo negativo | Rota |
| `/admin/estoque-locais` | Abrir endereço antigo → redirecionar | Verificar destino equivalente em estoque e retorno do navegador | Rota |
| `/admin/produtos/novo` | Cadastrar item → informar categoria → salvar | Manter rascunho em falha de carregamento de arquivo | Diagnóstico |
| `/admin/produtos/:id` | Abrir ficha → revisar custos → salvar | Recuperar consulta de custo sem descartar edição do nome | Diagnóstico |
| `/admin/categorias` | Criar categoria → ordenar → publicar | Inspecionar duplicatas e categorias inativas ao voltar do produto | Rota |
| `/admin/pedidos` | Filtrar → conferir pagamento → avançar etapa | Confirmar lote parcialmente falho sem repetir ações concluídas | Rota |
| `/admin/entregas` | Escolher zona → ajustar taxa → conferir | Evitar perda de faixa ao validar sobreposição | Rota |
| `/admin/configuracoes` | Pesquisar → expandir → editar | Levar ao campo exato e manter alterações de outras seções | Rota |
| `/admin/vendas-presenciais` | Escolher ponto → registrar itens → cobrar | Validar chave de fechamento e baixa no local selecionado | Rota |
| `/admin/plano` | Conferir plano → pedir mudança → acompanhar | Explicitar próxima renovação e valor do maior ramo elegível | Rota |
| `/admin/impressao-3d/orcamentos` | Importar ou informar dados → calcular → gerar orçamento | Reaproveitar tempo, energia, material e adicionais ao abrir catálogo | Rota |
| `/admin/impressao-3d/producao` | Consultar dia → distribuir horas → reservar tempo | Separar horas livres e comprometidas. Evitar gravação com data ou resposta inválida | Oficina |
| `/admin/impressao-3d/custos` | Revisar insumos → calcular → conferir margem | Conferir unidade, potência por material e rateio antes de sugerir preço | Rota |
| `/admin/impressao-3d/sociedade` | Selecionar período → reconciliar divisão → conferir | Preservar percentuais vigentes e histórico por pedido | Rota |
| `/admin/modulos` | Escolher recurso → operar → conferir resultado | Na locação validar equipamento, saída, devolução e manutenção | Locação |
| `/admin/negocio` | Conferir perfil → consultar módulos | Explicar limitações do perfil sem sugerir ativação não autorizada | Rota |
| `/admin/operacao` | Selecionar profissional → atender → registrar resultado | Retornar ao cliente correto mantendo filtro e horário | Rota |
| `/admin/beleza` | Conferir agenda → escolher horário → reservar | Bloquear agenda incompleta e permitir nova leitura. Ainda testar concorrência de encaixes | Agenda |
| `/admin/fitness` | Localizar aluno → preparar atendimento → atribuir | Conferir autorização e pagamento da ficha. Manter autoria de nutrição | Rota |
| `/admin/fitness/:officeArea` | Abrir endereço antigo → redirecionar | Medir perda de contexto ao voltar ao painel principal | Rota |
| `/admin/ia` | Descrever dúvida → conferir destino → abrir ferramenta | Restringir sugestões ao perfil e às ações reais da loja | Rota |
| `/admin/automacoes` | Escolher regra → revisar alcance → ativar | Apresentar prévia e evitar mensagens duplicadas em nova tentativa | Rota |
| `/admin/atendimento` | Localizar pedido → responder → acompanhar | Manter rascunho se a conversa expirar e diferenciar envio de leitura | Rota |
| `/admin/mesas` | Selecionar mesa → lançar itens → fechar | Conferir papel do atendente, mesa e comanda antes do fechamento | Rota |
| `/admin/gestao-comercial` | Selecionar cliente → revisar transação → confirmar | Conferir crédito e recebimento sem duplicar lançamento | Rota |
| `/admin-master/login` | Autenticar administrador → ir ao segundo fator | Recuperação de interface deve devolver ao login do Master | Diagnóstico |
| `/admin-master/mfa` | Validar fator → acessar painel | Não abrir dados administrativos antes de AAL2 | Rota |
| `/admin-master` | Ver resumo → localizar loja → detalhar | Separar demonstrações e operações reais na leitura de indicadores | Rota |
| `/admin-master/operacao` | Filtrar pendência → abrir caso → resolver | Manter o contexto do filtro ao retornar da loja | Rota |
| `/admin-master/lojas` | Buscar loja → conferir ramo → editar | Não trocar segmento pelo simples salvamento de credenciais | Rota |
| `/admin-master/indicadores` | Escolher loja → definir período → conferir | Explicitar período e dados atrasados ou ausentes | Rota |
| `/admin-master/solicitacoes` | Abrir solicitação → validar → decidir | Prevenir dupla aprovação e destacar dados pendentes | Rota |
| `/admin-master/planos` | Escolher plano → revisar vigência → confirmar | Conferir preço apresentado na home e no cadastro | Rota |
| `/admin-master/pagamentos` | Abrir comprovante → conferir → registrar | Distinguir cobrança vencida, recebida e vinculada a outra loja | Rota |
| `/admin-master/demonstracao` | Escolher ramo → preparar demonstração → conferir | Não anunciar recurso piloto em ambiente sem permissão | Rota |
| `/admin-master/expansao` | Selecionar modelo → revisar conteúdo → usar | Preencher contexto do ramo sem divulgar condição não disponível | Rota |
| `/admin-master/diagnostico` | Filtrar falhas → agrupar → investigar | Separar arquivo, exibição e conexão. Manter dados livres fora do resumo | Diagnóstico |
| `/admin-master/ia` | Definir retenção → conferir impacto → confirmar | Validar escopo por loja e tratar redução irreversível com cautela | Rota |
| `/admin-master/modulos` | Selecionar loja → conferir módulo → autorizar | Diferenciar concessão de ativação efetiva | Rota |
| `/admin-master/segmentos` | Escolher ramo → revisar efeito → confirmar | Conferir o vínculo e preservar histórico de preços e vigência | Rota |
| `/404` | Abrir endereço inválido → voltar | Mostrar destino seguro no contexto da loja | Rota |
| `*` | Tratar caminho desconhecido → recuperar navegação | Evitar ciclo de redirecionamento | Rota |
| `/pagamento/pix` | Validar link → copiar Pix → acompanhar confirmação | Cobrir expiração, indisponibilidade e confirmação manual sem registrar fragmento de URL | Rota |

### Escopo das baterias

- **Portal** — Retomada de série, fila offline, troca de loja, revogação e desconexão em fitness-student-portal. O portal foi testado com dados sintéticos e o isolamento também foi exercitado em PGlite.
- **Compra e Início** — quick-purchase e onboarding-readiness cobrem a compra rápida, saldo por ponto, falha de envio e a diferença entre pedido da vitrine e do balcão.
- **Comercial e Cadastro** — segments cobre seleção da demonstração, chegada ao cadastro, passagem ao plano e preservação de categorias. Não se criou assinatura real.
- **Diagnóstico** — diagnostics-regression cobre erro de arquivo, rascunho, recuperação da consulta, telemetria e destino de login do Master.
- **Oficina** — printing3d e printing-capacity-by-printer cobrem a consulta diária, operação em versões diferentes, níveis de permissão e planejamento por máquina em banco local.
- **Locação** — rental-operations cobre edição, entrega, recolhimento, equipamento e disponibilidade. O cenário de 390 px passou ao repetir após a espera inicial exceder o limite.
- **Reserva, Agenda e Catálogo** — recovery-verticals cobre link incompleto, resposta inválida, nova consulta e retorno de foco. A varredura inicial chegou à recuperação geral em três visitas sob respostas incompletas, duas do salão e uma da reserva. Foram repetidos esses casos específicos após o ajuste. Os dados simulados não identificam a causa de falhas anteriores de produção.

## Telas secundárias e componentes

Lista de 280 arquivos TSX. Cada marcador aponta um trecho para revisão. A contagem é textual por arquivo, sem expandir componentes filhos. Um zero pode indicar que o estado é delegado. “Conf.” inclui confirmações explícitas, sem inferir se o usuário concluiu a ação.

| Arquivo | Formulários | Diálogos | Conf. | Carga | Erro | Vazio |
|---|---:|---:|---:|---:|---:|---:|
| [App](../src/App.tsx) | 0 | 0 | 0 | 3 | 0 | 1 |
| [beauty/BeautyAdmin](../src/beauty/BeautyAdmin.tsx) | 1 | 0 | 0 | 4 | 5 | 9 |
| [beauty/BeautyBooking](../src/beauty/BeautyBooking.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [beauty/BeautyHomeRoute](../src/beauty/BeautyHomeRoute.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [beauty/BeautyLeadForm](../src/beauty/BeautyLeadForm.tsx) | 1 | 0 | 0 | 1 | 1 | 0 |
| [beauty/BookingForm](../src/beauty/BookingForm.tsx) | 1 | 0 | 0 | 3 | 2 | 2 |
| [beauty/WaitlistOffers](../src/beauty/WaitlistOffers.tsx) | 0 | 0 | 0 | 0 | 1 | 1 |
| [beauty/WeeklyAgenda](../src/beauty/WeeklyAgenda.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [components/Badge](../src/components/Badge.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/CartOptionSummary](../src/components/CartOptionSummary.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/CopyableText](../src/components/CopyableText.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/PixCopyButton](../src/components/PixCopyButton.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/PlatformHelpButton](../src/components/PlatformHelpButton.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/ProductCard](../src/components/ProductCard.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/ProductMedia](../src/components/ProductMedia.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/ProtectedContactButton](../src/components/ProtectedContactButton.tsx) | 0 | 1 | 0 | 0 | 0 | 0 |
| [components/PwaAccessCard](../src/components/PwaAccessCard.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/QuantityControl](../src/components/QuantityControl.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/ReceiptDestination](../src/components/ReceiptDestination.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [components/StoreHeader](../src/components/StoreHeader.tsx) | 0 | 2 | 0 | 1 | 1 | 0 |
| [components/StorePlatformFooter](../src/components/StorePlatformFooter.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/admin/AdminContextualHelp](../src/components/admin/AdminContextualHelp.tsx) | 0 | 1 | 0 | 0 | 0 | 0 |
| [components/admin/AdminNotifications](../src/components/admin/AdminNotifications.tsx) | 0 | 1 | 0 | 1 | 1 | 0 |
| [components/admin/AdminRoutineActions](../src/components/admin/AdminRoutineActions.tsx) | 0 | 0 | 0 | 1 | 0 | 1 |
| [components/admin/AdminStoreShare](../src/components/admin/AdminStoreShare.tsx) | 0 | 1 | 0 | 2 | 1 | 0 |
| [components/admin/BatchProductQuickCreate](../src/components/admin/BatchProductQuickCreate.tsx) | 1 | 0 | 0 | 0 | 2 | 0 |
| [components/admin/CashRegisterTab](../src/components/admin/CashRegisterTab.tsx) | 3 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/CatalogPhotoPreview](../src/components/admin/CatalogPhotoPreview.tsx) | 0 | 1 | 0 | 1 | 0 | 0 |
| [components/admin/CatalogSheet](../src/components/admin/CatalogSheet.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/CodeLookup](../src/components/admin/CodeLookup.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [components/admin/CodeLookupButton](../src/components/admin/CodeLookupButton.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/CommercialPendingActions](../src/components/admin/CommercialPendingActions.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/admin/CompactActions](../src/components/admin/CompactActions.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/admin/CounterPosterCanvas](../src/components/admin/CounterPosterCanvas.tsx) | 0 | 0 | 0 | 0 | 1 | 0 |
| [components/admin/CounterQuickCharge](../src/components/admin/CounterQuickCharge.tsx) | 0 | 0 | 0 | 1 | 2 | 1 |
| [components/admin/CounterSalePoster](../src/components/admin/CounterSalePoster.tsx) | 0 | 0 | 0 | 3 | 1 | 0 |
| [components/admin/CounterSalesSettings](../src/components/admin/CounterSalesSettings.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [components/admin/CounterSalesWorkspace](../src/components/admin/CounterSalesWorkspace.tsx) | 4 | 0 | 0 | 5 | 3 | 3 |
| [components/admin/DeliveryRoute](../src/components/admin/DeliveryRoute.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/ExchangeVoucherTab](../src/components/admin/ExchangeVoucherTab.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/FitnessDashboard](../src/components/admin/FitnessDashboard.tsx) | 0 | 0 | 0 | 1 | 1 | 1 |
| [components/admin/FloatingSaveBar](../src/components/admin/FloatingSaveBar.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/FloristDispatch](../src/components/admin/FloristDispatch.tsx) | 1 | 0 | 1 | 0 | 1 | 2 |
| [components/admin/KitchenItems](../src/components/admin/KitchenItems.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/NavFolder](../src/components/admin/NavFolder.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/admin/OrderDetailsModal](../src/components/admin/OrderDetailsModal.tsx) | 0 | 1 | 1 | 0 | 2 | 0 |
| [components/admin/PartyPreparationPanel](../src/components/admin/PartyPreparationPanel.tsx) | 1 | 0 | 0 | 0 | 1 | 2 |
| [components/admin/PasswordChangeCard](../src/components/admin/PasswordChangeCard.tsx) | 0 | 0 | 0 | 0 | 1 | 0 |
| [components/admin/PickupPointOrderSummary](../src/components/admin/PickupPointOrderSummary.tsx) | 0 | 0 | 0 | 3 | 3 | 3 |
| [components/admin/PickupPoster](../src/components/admin/PickupPoster.tsx) | 0 | 0 | 0 | 3 | 2 | 1 |
| [components/admin/PointContactsEditor](../src/components/admin/PointContactsEditor.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [components/admin/PointDetailsEditor](../src/components/admin/PointDetailsEditor.tsx) | 0 | 0 | 1 | 1 | 1 | 0 |
| [components/admin/QuickCategorySelect](../src/components/admin/QuickCategorySelect.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/admin/QuickCreateFields](../src/components/admin/QuickCreateFields.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [components/admin/QuickInventoryCreate](../src/components/admin/QuickInventoryCreate.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/ReceiptContactsSettings](../src/components/admin/ReceiptContactsSettings.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [components/admin/SegmentDailyFocus](../src/components/admin/SegmentDailyFocus.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/StoreAppearanceEditor](../src/components/admin/StoreAppearanceEditor.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/StoreNameField](../src/components/admin/StoreNameField.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [components/admin/WhatsAppOrderImportPanel](../src/components/admin/WhatsAppOrderImportPanel.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [components/admin/commercial/CommercialCustomerLookup](../src/components/admin/commercial/CommercialCustomerLookup.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/admin/commercial/CreditAndCarneTab](../src/components/admin/commercial/CreditAndCarneTab.tsx) | 1 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/commercial/QuotesAndSimulatorsTab](../src/components/admin/commercial/QuotesAndSimulatorsTab.tsx) | 2 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/commercial/ServiceOrdersTab](../src/components/admin/commercial/ServiceOrdersTab.tsx) | 1 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/commercial/TeamCrmAndImportTab](../src/components/admin/commercial/TeamCrmAndImportTab.tsx) | 4 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/commercial/WorkAgendaTab](../src/components/admin/commercial/WorkAgendaTab.tsx) | 1 | 0 | 0 | 0 | 0 | 1 |
| [components/admin/commercial/XmlLabelsAndStockTab](../src/components/admin/commercial/XmlLabelsAndStockTab.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [components/conversation/ConversationThread](../src/components/conversation/ConversationThread.tsx) | 1 | 0 | 0 | 1 | 1 | 1 |
| [components/conversation/StaffConversation](../src/components/conversation/StaffConversation.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [components/marketing/BusinessJourneyPreview](../src/components/marketing/BusinessJourneyPreview.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [components/marketing/CommercialOperationSuite](../src/components/marketing/CommercialOperationSuite.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/marketing/CommercialSegments](../src/components/marketing/CommercialSegments.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/marketing/ExistingValueSection](../src/components/marketing/ExistingValueSection.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/marketing/InteractiveShowcase](../src/components/marketing/InteractiveShowcase.tsx) | 1 | 1 | 0 | 0 | 0 | 1 |
| [components/marketing/SegmentShowcase](../src/components/marketing/SegmentShowcase.tsx) | 3 | 0 | 0 | 1 | 0 | 6 |
| [components/ui/AsyncState](../src/components/ui/AsyncState.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [components/ui/ImageWithFallback](../src/components/ui/ImageWithFallback.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/ui/InfoHint](../src/components/ui/InfoHint.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/ui/InterfaceRecovery](../src/components/ui/InterfaceRecovery.tsx) | 0 | 0 | 1 | 0 | 1 | 0 |
| [components/ui/MotionPrimitives](../src/components/ui/MotionPrimitives.tsx) | 0 | 7 | 0 | 0 | 0 | 0 |
| [components/ui/TurnstileWidget](../src/components/ui/TurnstileWidget.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [components/ui/UserProfileMenu](../src/components/ui/UserProfileMenu.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [contexts/AuthContext](../src/contexts/AuthContext.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [contexts/CartContext](../src/contexts/CartContext.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [contexts/StoreContext](../src/contexts/StoreContext.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [contexts/ToastContext](../src/contexts/ToastContext.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [discovery/SavedProductButton](../src/discovery/SavedProductButton.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [fitness/FitnessAssessmentMap](../src/fitness/FitnessAssessmentMap.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [fitness/FitnessAssistedSale](../src/fitness/FitnessAssistedSale.tsx) | 1 | 0 | 0 | 2 | 0 | 1 |
| [fitness/FitnessAttention](../src/fitness/FitnessAttention.tsx) | 0 | 0 | 0 | 1 | 1 | 3 |
| [fitness/FitnessContentStudio](../src/fitness/FitnessContentStudio.tsx) | 0 | 0 | 0 | 1 | 1 | 1 |
| [fitness/FitnessExpressStorefront](../src/fitness/FitnessExpressStorefront.tsx) | 1 | 0 | 0 | 1 | 1 | 0 |
| [fitness/FitnessFirstWorkout](../src/fitness/FitnessFirstWorkout.tsx) | 0 | 0 | 0 | 2 | 0 | 1 |
| [fitness/FitnessInsights](../src/fitness/FitnessInsights.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [fitness/FitnessIntakeCard](../src/fitness/FitnessIntakeCard.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [fitness/FitnessJointTasks](../src/fitness/FitnessJointTasks.tsx) | 1 | 0 | 0 | 2 | 1 | 1 |
| [fitness/FitnessNutritionDocuments](../src/fitness/FitnessNutritionDocuments.tsx) | 1 | 0 | 3 | 2 | 0 | 1 |
| [fitness/FitnessNutritionPdfButton](../src/fitness/FitnessNutritionPdfButton.tsx) | 0 | 0 | 0 | 0 | 1 | 0 |
| [fitness/FitnessOffice](../src/fitness/FitnessOffice.tsx) | 0 | 1 | 0 | 3 | 0 | 3 |
| [fitness/FitnessOfficeContracts](../src/fitness/FitnessOfficeContracts.tsx) | 0 | 0 | 5 | 1 | 0 | 3 |
| [fitness/FitnessOfficeFinance](../src/fitness/FitnessOfficeFinance.tsx) | 1 | 0 | 1 | 2 | 0 | 2 |
| [fitness/FitnessOfficeGate](../src/fitness/FitnessOfficeGate.tsx) | 0 | 0 | 0 | 2 | 0 | 0 |
| [fitness/FitnessOfficePeople](../src/fitness/FitnessOfficePeople.tsx) | 1 | 0 | 3 | 3 | 1 | 2 |
| [fitness/FitnessOrderProgress](../src/fitness/FitnessOrderProgress.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [fitness/FitnessOriginalPreview](../src/fitness/FitnessOriginalPreview.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [fitness/FitnessPartnerHub](../src/fitness/FitnessPartnerHub.tsx) | 1 | 0 | 1 | 2 | 0 | 2 |
| [fitness/FitnessPremium](../src/fitness/FitnessPremium.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [fitness/FitnessProfessionalDeliveries](../src/fitness/FitnessProfessionalDeliveries.tsx) | 0 | 0 | 1 | 2 | 0 | 1 |
| [fitness/FitnessQuickCommand](../src/fitness/FitnessQuickCommand.tsx) | 0 | 1 | 0 | 1 | 0 | 1 |
| [fitness/FitnessQuickSaleModal](../src/fitness/FitnessQuickSaleModal.tsx) | 0 | 1 | 0 | 1 | 0 | 0 |
| [fitness/FitnessReviewQueue](../src/fitness/FitnessReviewQueue.tsx) | 1 | 0 | 0 | 2 | 2 | 1 |
| [fitness/FitnessSecondFactor](../src/fitness/FitnessSecondFactor.tsx) | 1 | 0 | 0 | 1 | 1 | 0 |
| [fitness/FitnessWorkoutPdfButton](../src/fitness/FitnessWorkoutPdfButton.tsx) | 0 | 0 | 0 | 0 | 1 | 0 |
| [fitness/OfficePrimitives](../src/fitness/OfficePrimitives.tsx) | 0 | 0 | 0 | 0 | 1 | 0 |
| [fitness/nutritionPdf](../src/fitness/nutritionPdf.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [fitness/workoutPdf](../src/fitness/workoutPdf.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [layouts/AdminLayout](../src/layouts/AdminLayout.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [layouts/MasterLayout](../src/layouts/MasterLayout.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [layouts/StoreLayout](../src/layouts/StoreLayout.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [layouts/StorefrontStyles](../src/layouts/StorefrontStyles.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [main](../src/main.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [marketing/CampaignVisitsPanel](../src/marketing/CampaignVisitsPanel.tsx) | 0 | 0 | 0 | 1 | 1 | 1 |
| [marketing/OfferMarketingStudio](../src/marketing/OfferMarketingStudio.tsx) | 0 | 1 | 0 | 4 | 1 | 1 |
| [marketing/PartnershipReport](../src/marketing/PartnershipReport.tsx) | 0 | 0 | 0 | 0 | 2 | 0 |
| [modules/EventsPage](../src/modules/EventsPage.tsx) | 1 | 0 | 0 | 5 | 3 | 1 |
| [modules/ModulesPage](../src/modules/ModulesPage.tsx) | 0 | 0 | 0 | 3 | 2 | 0 |
| [modules/components/CatalogFulfillment](../src/modules/components/CatalogFulfillment.tsx) | 1 | 0 | 0 | 0 | 1 | 0 |
| [modules/components/CombosPanel](../src/modules/components/CombosPanel.tsx) | 1 | 0 | 0 | 1 | 0 | 2 |
| [modules/components/CustomPanel](../src/modules/components/CustomPanel.tsx) | 1 | 1 | 1 | 0 | 0 | 3 |
| [modules/components/ModuleOrdersPanel](../src/modules/components/ModuleOrdersPanel.tsx) | 3 | 0 | 0 | 1 | 0 | 0 |
| [modules/components/ModuleSettingsForm](../src/modules/components/ModuleSettingsForm.tsx) | 1 | 0 | 0 | 0 | 0 | 0 |
| [modules/components/OffersPanel](../src/modules/components/OffersPanel.tsx) | 1 | 0 | 0 | 0 | 0 | 0 |
| [modules/components/OwnCombosPanel](../src/modules/components/OwnCombosPanel.tsx) | 2 | 0 | 0 | 0 | 2 | 1 |
| [modules/components/PrintCalculator](../src/modules/components/PrintCalculator.tsx) | 0 | 0 | 0 | 10 | 4 | 1 |
| [modules/components/PrintCustomRequest](../src/modules/components/PrintCustomRequest.tsx) | 1 | 0 | 0 | 3 | 2 | 0 |
| [modules/components/PrintImportPanel](../src/modules/components/PrintImportPanel.tsx) | 0 | 0 | 0 | 5 | 1 | 0 |
| [modules/components/PrintMaterialPlanning](../src/modules/components/PrintMaterialPlanning.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [modules/components/PrintPlanFields](../src/modules/components/PrintPlanFields.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [modules/components/PrintingWorkspace](../src/modules/components/PrintingWorkspace.tsx) | 4 | 3 | 1 | 7 | 3 | 2 |
| [modules/components/RentalCalendar](../src/modules/components/RentalCalendar.tsx) | 0 | 0 | 0 | 1 | 1 | 1 |
| [modules/components/RentalEventLogistics](../src/modules/components/RentalEventLogistics.tsx) | 1 | 0 | 0 | 1 | 1 | 0 |
| [modules/components/RentalsPanel](../src/modules/components/RentalsPanel.tsx) | 5 | 0 | 0 | 6 | 4 | 4 |
| [pages/NotFound](../src/pages/NotFound.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [pages/admin/Analytics](../src/pages/admin/Analytics.tsx) | 0 | 0 | 0 | 2 | 1 | 1 |
| [pages/admin/AnalyticsFinanceSummary](../src/pages/admin/AnalyticsFinanceSummary.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/admin/AnalyticsOrderFlow](../src/pages/admin/AnalyticsOrderFlow.tsx) | 0 | 0 | 0 | 0 | 1 | 1 |
| [pages/admin/Automations](../src/pages/admin/Automations.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [pages/admin/Categories](../src/pages/admin/Categories.tsx) | 1 | 0 | 1 | 1 | 1 | 1 |
| [pages/admin/CommercialSuite](../src/pages/admin/CommercialSuite.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [pages/admin/CounterSales](../src/pages/admin/CounterSales.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/admin/Dashboard](../src/pages/admin/Dashboard.tsx) | 0 | 0 | 0 | 3 | 2 | 0 |
| [pages/admin/DeliveryZones](../src/pages/admin/DeliveryZones.tsx) | 1 | 0 | 1 | 1 | 1 | 1 |
| [pages/admin/Finance](../src/pages/admin/Finance.tsx) | 4 | 0 | 0 | 5 | 1 | 4 |
| [pages/admin/FirstAccessPassword](../src/pages/admin/FirstAccessPassword.tsx) | 1 | 0 | 0 | 0 | 1 | 0 |
| [pages/admin/ForgotPassword](../src/pages/admin/ForgotPassword.tsx) | 1 | 0 | 0 | 0 | 2 | 0 |
| [pages/admin/Inventory](../src/pages/admin/Inventory.tsx) | 4 | 0 | 4 | 7 | 2 | 5 |
| [pages/admin/InventoryWorkspace](../src/pages/admin/InventoryWorkspace.tsx) | 0 | 0 | 0 | 3 | 0 | 0 |
| [pages/admin/Login](../src/pages/admin/Login.tsx) | 1 | 0 | 0 | 0 | 0 | 0 |
| [pages/admin/Onboarding](../src/pages/admin/Onboarding.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/admin/Orders](../src/pages/admin/Orders.tsx) | 1 | 5 | 3 | 6 | 6 | 8 |
| [pages/admin/Plan](../src/pages/admin/Plan.tsx) | 0 | 0 | 0 | 2 | 1 | 2 |
| [pages/admin/ProductForm](../src/pages/admin/ProductForm.tsx) | 1 | 2 | 1 | 5 | 1 | 0 |
| [pages/admin/Products](../src/pages/admin/Products.tsx) | 1 | 0 | 1 | 2 | 2 | 1 |
| [pages/admin/ResetPassword](../src/pages/admin/ResetPassword.tsx) | 2 | 0 | 0 | 0 | 0 | 1 |
| [pages/admin/SegmentPricingPreview](../src/pages/admin/SegmentPricingPreview.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [pages/admin/Settings](../src/pages/admin/Settings.tsx) | 1 | 0 | 2 | 3 | 2 | 1 |
| [pages/admin/StockLocations](../src/pages/admin/StockLocations.tsx) | 4 | 0 | 4 | 4 | 6 | 8 |
| [pages/admin/StoreAI](../src/pages/admin/StoreAI.tsx) | 1 | 0 | 2 | 1 | 2 | 1 |
| [pages/admin/TablesAndWaiter](../src/pages/admin/TablesAndWaiter.tsx) | 0 | 0 | 0 | 0 | 0 | 1 |
| [pages/conversation/CustomerConversation](../src/pages/conversation/CustomerConversation.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/fitness/FitnessAccess](../src/pages/fitness/FitnessAccess.tsx) | 3 | 0 | 0 | 4 | 2 | 0 |
| [pages/fitness/FitnessStudentPortal](../src/pages/fitness/FitnessStudentPortal.tsx) | 5 | 0 | 0 | 8 | 5 | 1 |
| [pages/fitness/FitnessStudentToday](../src/pages/fitness/FitnessStudentToday.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/fitness/FitnessStudentWorkspace](../src/pages/fitness/FitnessStudentWorkspace.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/master/AIHistorySettings](../src/pages/master/AIHistorySettings.tsx) | 0 | 0 | 1 | 2 | 1 | 0 |
| [pages/master/CommercialExpansion](../src/pages/master/CommercialExpansion.tsx) | 0 | 0 | 0 | 2 | 2 | 1 |
| [pages/master/Dashboard](../src/pages/master/Dashboard.tsx) | 0 | 0 | 0 | 4 | 3 | 3 |
| [pages/master/DemoProvisioning](../src/pages/master/DemoProvisioning.tsx) | 0 | 0 | 0 | 1 | 2 | 0 |
| [pages/master/Diagnostics](../src/pages/master/Diagnostics.tsx) | 0 | 0 | 0 | 1 | 2 | 4 |
| [pages/master/IncidentCenter](../src/pages/master/IncidentCenter.tsx) | 0 | 0 | 0 | 2 | 1 | 4 |
| [pages/master/Login](../src/pages/master/Login.tsx) | 1 | 0 | 0 | 0 | 0 | 0 |
| [pages/master/MasterStoreTools](../src/pages/master/MasterStoreTools.tsx) | 0 | 0 | 1 | 2 | 3 | 0 |
| [pages/master/Mfa](../src/pages/master/Mfa.tsx) | 1 | 0 | 0 | 0 | 0 | 0 |
| [pages/master/OperationsCenter](../src/pages/master/OperationsCenter.tsx) | 0 | 0 | 0 | 2 | 2 | 1 |
| [pages/master/Payments](../src/pages/master/Payments.tsx) | 0 | 0 | 2 | 2 | 2 | 2 |
| [pages/master/Plans](../src/pages/master/Plans.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [pages/master/SegmentPriceEditor](../src/pages/master/SegmentPriceEditor.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [pages/master/SignupRequests](../src/pages/master/SignupRequests.tsx) | 1 | 0 | 1 | 2 | 2 | 2 |
| [pages/master/StoreIndicators](../src/pages/master/StoreIndicators.tsx) | 0 | 0 | 0 | 0 | 2 | 2 |
| [pages/master/Stores](../src/pages/master/Stores.tsx) | 1 | 1 | 2 | 2 | 2 | 4 |
| [pages/store/Cart](../src/pages/store/Cart.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [pages/store/Checkout](../src/pages/store/Checkout.tsx) | 1 | 0 | 0 | 6 | 1 | 1 |
| [pages/store/EventBudgetPage](../src/pages/store/EventBudgetPage.tsx) | 0 | 0 | 0 | 1 | 0 | 2 |
| [pages/store/Home](../src/pages/store/Home.tsx) | 0 | 0 | 0 | 9 | 1 | 3 |
| [pages/store/Landing](../src/pages/store/Landing.tsx) | 0 | 0 | 0 | 3 | 1 | 1 |
| [pages/store/OrderPayment](../src/pages/store/OrderPayment.tsx) | 0 | 0 | 0 | 3 | 1 | 0 |
| [pages/store/OrderSuccess](../src/pages/store/OrderSuccess.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [pages/store/PickupPointSelector](../src/pages/store/PickupPointSelector.tsx) | 0 | 0 | 0 | 3 | 2 | 0 |
| [pages/store/ProductDetail](../src/pages/store/ProductDetail.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [pages/store/SelfSignup](../src/pages/store/SelfSignup.tsx) | 1 | 0 | 0 | 1 | 1 | 0 |
| [pages/store/SignupComplete](../src/pages/store/SignupComplete.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [platform/BusinessModules](../src/platform/BusinessModules.tsx) | 2 | 0 | 0 | 2 | 1 | 1 |
| [platform/FitnessAdminPage](../src/platform/FitnessAdminPage.tsx) | 3 | 0 | 3 | 2 | 3 | 6 |
| [platform/FitnessBookingOffers](../src/platform/FitnessBookingOffers.tsx) | 2 | 0 | 1 | 6 | 4 | 7 |
| [platform/FitnessCatalog](../src/platform/FitnessCatalog.tsx) | 0 | 0 | 0 | 6 | 2 | 2 |
| [platform/FitnessExerciseFields](../src/platform/FitnessExerciseFields.tsx) | 0 | 0 | 0 | 0 | 0 | 2 |
| [platform/FitnessFollowup](../src/platform/FitnessFollowup.tsx) | 2 | 0 | 4 | 7 | 3 | 4 |
| [platform/FitnessMealView](../src/platform/FitnessMealView.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [platform/FitnessMovement](../src/platform/FitnessMovement.tsx) | 0 | 0 | 0 | 5 | 1 | 0 |
| [platform/FitnessMuscles](../src/platform/FitnessMuscles.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [platform/FitnessNutrition](../src/platform/FitnessNutrition.tsx) | 1 | 0 | 2 | 2 | 1 | 3 |
| [platform/FitnessNutritionExample](../src/platform/FitnessNutritionExample.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [platform/FitnessOfferCheckout](../src/platform/FitnessOfferCheckout.tsx) | 0 | 0 | 0 | 4 | 1 | 2 |
| [platform/FitnessOffersAdmin](../src/platform/FitnessOffersAdmin.tsx) | 1 | 0 | 4 | 2 | 1 | 6 |
| [platform/FitnessPaidBooking](../src/platform/FitnessPaidBooking.tsx) | 0 | 0 | 1 | 1 | 1 | 1 |
| [platform/FitnessPilotExamples](../src/platform/FitnessPilotExamples.tsx) | 0 | 0 | 0 | 1 | 0 | 1 |
| [platform/FitnessProfessionalWorkspace](../src/platform/FitnessProfessionalWorkspace.tsx) | 1 | 0 | 0 | 3 | 4 | 2 |
| [platform/FitnessSessionTimers](../src/platform/FitnessSessionTimers.tsx) | 0 | 0 | 0 | 3 | 0 | 0 |
| [platform/FitnessStudentAgenda](../src/platform/FitnessStudentAgenda.tsx) | 0 | 0 | 0 | 2 | 1 | 1 |
| [platform/FitnessStudentPreferences](../src/platform/FitnessStudentPreferences.tsx) | 1 | 0 | 0 | 6 | 1 | 3 |
| [platform/FitnessThreeViewer](../src/platform/FitnessThreeViewer.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [platform/FitnessWorkoutEditor](../src/platform/FitnessWorkoutEditor.tsx) | 1 | 0 | 1 | 4 | 1 | 1 |
| [platform/FitnessWorkoutSession](../src/platform/FitnessWorkoutSession.tsx) | 0 | 0 | 1 | 9 | 1 | 0 |
| [platform/FitnessWorkouts](../src/platform/FitnessWorkouts.tsx) | 1 | 0 | 2 | 4 | 3 | 7 |
| [platform/OperationsPage](../src/platform/OperationsPage.tsx) | 2 | 0 | 0 | 5 | 2 | 3 |
| [platform/ProfessionalPortal](../src/platform/ProfessionalPortal.tsx) | 4 | 0 | 3 | 7 | 1 | 6 |
| [platform/PublicBusinessOffers](../src/platform/PublicBusinessOffers.tsx) | 0 | 0 | 0 | 4 | 1 | 4 |
| [printing/CalculatorProductBuilder](../src/printing/CalculatorProductBuilder.tsx) | 0 | 0 | 0 | 5 | 3 | 0 |
| [printing/CatalogCostReview](../src/printing/CatalogCostReview.tsx) | 0 | 1 | 0 | 1 | 0 | 0 |
| [printing/EnergyTariffPicker](../src/printing/EnergyTariffPicker.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [printing/ExperimentalSlicer](../src/printing/ExperimentalSlicer.tsx) | 0 | 0 | 0 | 2 | 2 | 0 |
| [printing/ExternalModelDialog](../src/printing/ExternalModelDialog.tsx) | 0 | 1 | 0 | 5 | 2 | 3 |
| [printing/MakerWorldExplorer](../src/printing/MakerWorldExplorer.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [printing/PartnershipDrePanel](../src/printing/PartnershipDrePanel.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [printing/PrintBatchComparison](../src/printing/PrintBatchComparison.tsx) | 0 | 0 | 0 | 3 | 1 | 1 |
| [printing/PrintLiveSummary](../src/printing/PrintLiveSummary.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [printing/PrintModelPreview](../src/printing/PrintModelPreview.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [printing/PrintProfileTotals](../src/printing/PrintProfileTotals.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [printing/PrintSettingsDock](../src/printing/PrintSettingsDock.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [printing/PrintingAdminRoute](../src/printing/PrintingAdminRoute.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [printing/PrintingCapacity](../src/printing/PrintingCapacity.tsx) | 3 | 0 | 0 | 1 | 1 | 0 |
| [printing/PrintingCatalog](../src/printing/PrintingCatalog.tsx) | 1 | 3 | 0 | 5 | 2 | 1 |
| [printing/PrintingDialog](../src/printing/PrintingDialog.tsx) | 0 | 1 | 0 | 0 | 0 | 0 |
| [printing/PrintingEventKits](../src/printing/PrintingEventKits.tsx) | 0 | 0 | 0 | 0 | 1 | 1 |
| [printing/PrintingFinance](../src/printing/PrintingFinance.tsx) | 1 | 2 | 0 | 2 | 3 | 1 |
| [printing/PrintingMaterials](../src/printing/PrintingMaterials.tsx) | 1 | 2 | 0 | 1 | 2 | 1 |
| [printing/PrintingOffice](../src/printing/PrintingOffice.tsx) | 0 | 1 | 0 | 5 | 4 | 2 |
| [printing/PrintingOrders](../src/printing/PrintingOrders.tsx) | 1 | 4 | 1 | 6 | 4 | 1 |
| [printing/PrintingPartnership](../src/printing/PrintingPartnership.tsx) | 0 | 0 | 0 | 2 | 2 | 0 |
| [printing/PrintingProductOverview](../src/printing/PrintingProductOverview.tsx) | 1 | 1 | 0 | 2 | 2 | 1 |
| [printing/PrintingProductionBoard](../src/printing/PrintingProductionBoard.tsx) | 0 | 0 | 0 | 1 | 0 | 1 |
| [printing/PrintingQueuePlanner](../src/printing/PrintingQueuePlanner.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [printing/PrintingQuoteForm](../src/printing/PrintingQuoteForm.tsx) | 1 | 0 | 0 | 0 | 1 | 0 |
| [printing/ProductCalculation](../src/printing/ProductCalculation.tsx) | 0 | 0 | 0 | 1 | 1 | 1 |
| [printing/ProductProjectDialog](../src/printing/ProductProjectDialog.tsx) | 0 | 1 | 0 | 3 | 1 | 3 |
| [printing/QueueEstimate](../src/printing/QueueEstimate.tsx) | 0 | 0 | 0 | 2 | 0 | 0 |
| [printing/ReliefPanel](../src/printing/ReliefPanel.tsx) | 0 | 1 | 0 | 3 | 0 | 0 |
| [printing/STLPreview](../src/printing/STLPreview.tsx) | 0 | 0 | 0 | 2 | 1 | 0 |
| [printing/STLViewport](../src/printing/STLViewport.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [printing/StlEstimatorPanel](../src/printing/StlEstimatorPanel.tsx) | 0 | 0 | 0 | 7 | 1 | 0 |
| [printing/UnifiedPrintFile](../src/printing/UnifiedPrintFile.tsx) | 0 | 0 | 0 | 3 | 1 | 0 |
| [segments/BusinessSegmentPicker](../src/segments/BusinessSegmentPicker.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [segments/CatalogSetupFields](../src/segments/CatalogSetupFields.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [support/CustomerSupport](../src/support/CustomerSupport.tsx) | 1 | 7 | 0 | 2 | 2 | 0 |
| [support/SupportCatalog](../src/support/SupportCatalog.tsx) | 0 | 0 | 0 | 1 | 0 | 1 |
| [support/SupportGuide](../src/support/SupportGuide.tsx) | 0 | 0 | 0 | 2 | 0 | 0 |
| [support/SupportInbox](../src/support/SupportInbox.tsx) | 1 | 0 | 0 | 2 | 2 | 1 |
| [support/SupportKnowledgePanel](../src/support/SupportKnowledgePanel.tsx) | 1 | 0 | 0 | 2 | 1 | 1 |
| [support/SupportLauncher](../src/support/SupportLauncher.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |
| [support/SupportMessages](../src/support/SupportMessages.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [support/SupportOrders](../src/support/SupportOrders.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [utils/commercialDocumentPdf](../src/utils/commercialDocumentPdf.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [workbench/FoodProductionPlanner](../src/workbench/FoodProductionPlanner.tsx) | 0 | 0 | 0 | 2 | 2 | 3 |
| [workbench/ProductionPurchases](../src/workbench/ProductionPurchases.tsx) | 0 | 0 | 1 | 1 | 4 | 2 |
| [workbench/RoutineWorkspace](../src/workbench/RoutineWorkspace.tsx) | 0 | 0 | 0 | 2 | 0 | 1 |
| [workbench/SalesNextSteps](../src/workbench/SalesNextSteps.tsx) | 0 | 0 | 0 | 1 | 1 | 0 |
| [workbench/WorkbenchDialog](../src/workbench/WorkbenchDialog.tsx) | 0 | 5 | 0 | 0 | 1 | 0 |
| [workbench/WorkspaceChart](../src/workbench/WorkspaceChart.tsx) | 0 | 0 | 0 | 0 | 0 | 0 |
| [workbench/WorkspaceList](../src/workbench/WorkspaceList.tsx) | 0 | 0 | 0 | 2 | 0 | 1 |
| [workbench/WorkspaceTour](../src/workbench/WorkspaceTour.tsx) | 0 | 0 | 0 | 1 | 0 | 0 |

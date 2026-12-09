# VendeWeb — auditoria de simplicidade e primeira implementação (09/12/2026)

## Base e escopo
Fonte: main remota no commit `add8ac1c3fbc05b9d0bb60ecc8df98f9ba803308` (PR #339, incluindo o fluxo de locações recentemente integrado). Comparação com o inventário de 02/12 e código atualizado; o inventário abaixo foi reconstruído a partir da árvore atual, sem reaplicar as soluções anteriores.

Foram recuperados os 202 arquivos TSX de interface do lojista, áreas profissionais, módulos, jornadas públicas e componentes compartilhados, incluindo as 31 declarações de rota administrativa do App e os caminhos especializados das oficinas. A contagem é de arquivos, **não de 202 telas independentes**. Os 20 arquivos TSX não incluídos são Admin Master (14 páginas e layout), providers de contexto (4) e inicialização (1); o objetivo desta rodada é a experiência do lojista, não o Master. Cada arquivo listado foi recuperado; títulos, componentes, rotas e ações serviram para mapear fluxos. Isso não substitui uma visita visual a cada estado/modal em uma sessão autenticada.

Princípios: termos cotidianos; ação principal clara; instruções sob demanda; recursos opcionais quando pertinentes; não duplicar cadastros e movimentações; acessos, planos e autorizações preservados. Não alteramos Supabase, RPC, RLS, autenticação, preços ou checkout.

## Interpretação por ramo e próximos incrementos
| Ramo | Fluxos e recursos encontrados | Implementação desta rodada | Próxima melhoria específica a validar com dados reais |
| --- | --- | --- | --- |
| Alimentação | Cardápio, pedidos/cozinha, estoque, insumos, ficha técnica, PDV e entrega | Ajuda para preparo, pedidos, cadastro e estoque; atalho de venda avulsa e balcão quando disponível; indicadores sem falso zero | Testar preparo em lote e conferência pós-pico com pedidos reais de teste |
| Doces e confeitaria | Catálogo, encomendas, agenda, produção e insumos | Guia por data e venda externa; resumo de pedidos e estoque; localização das ações existentes | Congregar próximos compromissos de produção por data sem criar estoque paralelo |
| Produtos e varejo | Catálogo, variações, ajuste rápido, estoque, venda presencial | Guia de cadastro/ajuste; filtros de atalhos; venda por outro canal com acesso direto a Pedidos | Revisar edição de variação e reposição por local no celular |
| Impressão 3D | Mesa de trabalho, fila, orçamentos, calculadora, filamentos, importação, parceiros | Guias específicos para escritório, peças, pedidos, orçamento, fila, custos e materiais; linguagem da forma de venda | Verificar sequência arquivo → cálculo → aprovação → fila → consumo real com arquivos de teste |
| Aluguel e eventos | Vitrine com data, reserva, equipamentos, sinal, logística, devoluções, combos | Ajuda de locações; estado ativo da aba sincronizado; atalhos dependentes do módulo | Revisar operação do prestador por dia, contrato e devolução sem reimplementar a reserva guiada |
| Serviços | Serviços/pacotes, agenda, clientes, acompanhamento, contratações | Guias de cadastro e agenda, abas sincronizadas e atalhos orientados por tarefa | Conferir fluxo cliente → serviço com responsável → horário → recebimento |
| Floricultura | Arranjos, destinatário, cartão, agenda, estoque, entrega | Guia contextual de rotina, encomendas; filtros de atalhos e cadastro simplificado | Revisar visibilidade de destinatário, mensagem e horário no preparo e entrega |
| Personal trainer | Alunos, consultorias, serviços, agenda, retornos | Guia do aluno e agenda; atalhos condicionados aos módulos, termos próximos do profissional | Distinguir retorno administrativo de ficha/entrega profissional; não conceder acesso clínico novo |
| Fitness/Academia | Office Hoje/Pessoas/Atendimentos/Treinos/Alimentação/Avaliações/Agenda/Contratações/Financeiro/Loja/Equipe/Configurações/Parcerias, venda assistida, área aluno | Ajuda específica para as áreas e contratações; dock não indica Financeiro sem plano; preservação dos fluxos especializados | Testar matrícula, ficha, avaliação, autorização e acesso do aluno de ponta a ponta |
| Nutricionista | Pacientes, consultas, pacotes, agenda, retorno administrativo | Vocabulário Pacientes e Paciente; ajuda de consultas, autorização e retorno; dock sem módulo indisponível | Validar agenda e comercial sem expor dados clínicos à IA |
| Influenciador digital | Campanhas, links, parcerias, ofertas, análises | Ajuda por campanha; filtros conforme módulo/plano; aba selecionada consistente | Verificar cadastro de campanha → link → visitas/conversões e responsabilidades |

## Achados transversais e correções
1. `SegmentDailyFocus` e dock tinham links incondicionais: poderiam levar a agenda, locação, IA, PDV ou financeiro indisponíveis. Centralizamos o filtro de **apresentação** de atalhos; não é fronteira de segurança, que permanece no servidor e nos guardas existentes.
2. O foco diário transformava métricas desconhecidas em zero e afirmava estoque sob controle mesmo sem controle físico. Agora distingue carregamento, indisponibilidade, zero confirmado e estoque aplicável.
3. O atalho de ajuda anterior encaminhava diretamente à IA, inclusive quando o perfil não podia utilizá-la. Substituído por ajuda contextual que usa a mesma posição na interface, sem retirar a IA para perfis autorizados. Orientação estática e revisável, sem custo de IA. Acesso restrito preserva suporte configurado quando disponível.
4. A barra de navegação comparava apenas o pathname; agenda e clientes compartilhavam a mesma rota. A comparação considera parâmetros e hash; abas de Operação e Módulos sincronizam URL/painel sem persistir dados nem criar nova venda.
5. O cadastro técnico de peça usava 'Regra de negócio: Estoque vs. Sob encomenda'. Linguagem passou a 'Como esta peça será vendida?', preservando as opções e campos. A seção inicial deixa claro o que preencher primeiro. Nutrição usa Pacientes/​Paciente em vez de Clientes.
6. Pedidos já suporta venda rápida anônima, agendar encomenda e cobrança Pix; PDV Express já registra pagamento e estoque. Acesso orientado pelo nome da tarefa, aproveitando o que existe. O registro por interpretação automática de mensagens não foi criado nesta rodada (contrato e confirmação próprios necessários).

## Critérios de verificação
- Onze playbooks: menu e atalhos somente para recursos habilitados; teste com módulo ausente e disponível, papel restrito, acesso de preparação e plano sem recurso.
- Guia existente para rotas administrativas, caminhos especializados, blocos financeiros e estados de acesso.
- Comprovante, pagamento e entrega separados em microcopy; sem escrita de dados pela ajuda.
- Dialog nativo com fechar, Escape, devolução de foco ao botão e conteúdo responsivo; Playwright previsto em 320, 390 e 1366 px.
- Teste de aba Agenda/Clientes com URL e aria-current, e módulo inativo no menu móvel.
- Validar CI (typecheck, testes existentes e novos) antes de merge. Não equiparar inspeção da fonte ou testes simulados à validação em todas as lojas reais.
- Pendente: inspeção e prova visual autenticada dos estados específicos em cada ramo (dados vazios, erro, bloqueios, registros representativos, tablet e mobile). A tarefa ampla deve progredir por fluxo operacional; preservar o trabalho recente e não esconder funcionalidades.

## Evidência da primeira execução da PR #340
- Typecheck e build integral aprovados no job Catálogo; a falha daquele job ocorreu exclusivamente na instalação de Chromium em `ubuntu-latest` (imagem Ubuntu 26.04 não suportada pelo Playwright instalado). A correção fixa apenas a imagem deste workflow em Ubuntu 24.04, igual à suíte de UX.
- As cinco verificações novas de navegador passaram na CI: ajuda para 320, 390 e 1366 px, atalhos sem módulos e URL/aba Agenda/Clientes. A suíte de Navegação por ramo também passou. Localmente, o componente de ajuda foi compilado em um harness sem backend e executou abertura, Escape e devolução de foco nas mesmas três larguras; não é uma página completa autenticada.
- A verificação estática de suporte flutuante precisava reconhecer o novo componente sem deixar de testar que o portal público não o contém; foi atualizada na correção.
- A PR anterior #339 já apresentava as mesmas falhas em `admin-routine.spec.ts` (indicador da oficina 3D), `offer-marketing.spec.ts` (rótulo Legenda) e `ux-shared-clarity.spec.ts` (Observação, Descrição opcional e comparação de plano). Evidências: runs 47922452916, 47922452818 e 47922453126. Não remover testes nem declarar essas suítes aprovadas. A PR #340 também teve falha em caso de calculadora Discovery; não foi alterado o módulo da calculadora nesta rodada. A correção dos fluxos específicos exige análise própria de comportamento e critério atual.
- Novos checks seguem o commit de correção; até a execução final, não declarar todos os checks verdes ou autorizar produção.

## Inventário de arquivos de interface recuperados
Os títulos abaixo são sinais extraídos da marcação. Linhas sem título explícito geralmente são diálogos com títulos dinâmicos, componentes auxiliares, provedores de interface ou composição de páginas. A lista é evidência de cobertura da fonte, não uma declaração de teste funcional de cada arquivo.

- `src/App.tsx` — Acesso indisponível; Acesso restrito
- `src/components/Badge.tsx` — composição/controle/título dinâmico
- `src/components/CopyableText.tsx` — composição/controle/título dinâmico
- `src/components/MpSandboxCheckout.tsx` — Ambiente de teste
- `src/components/PixCopyButton.tsx` — composição/controle/título dinâmico
- `src/components/PlatformHelpButton.tsx` — composição/controle/título dinâmico
- `src/components/ProductCard.tsx` — composição/controle/título dinâmico
- `src/components/ProductMedia.tsx` — composição/controle/título dinâmico
- `src/components/ProtectedContactButton.tsx` — Confirme que você é uma pessoa
- `src/components/PwaAccessCard.tsx` — composição/controle/título dinâmico
- `src/components/QuantityControl.tsx` — composição/controle/título dinâmico
- `src/components/ReceiptDestination.tsx` — Envie o comprovante à loja
- `src/components/StoreHeader.tsx` — composição/controle/título dinâmico
- `src/components/StorePlatformFooter.tsx` — composição/controle/título dinâmico
- `src/components/admin/AdminNotifications.tsx` — composição/controle/título dinâmico
- `src/components/admin/AdminRoutineActions.tsx` — O que você precisa fazer?
- `src/components/admin/AdminStoreShare.tsx` — composição/controle/título dinâmico
- `src/components/admin/CounterPosterCanvas.tsx` — composição/controle/título dinâmico
- `src/components/admin/CounterQuickCharge.tsx` — Cobrar na hora com registro automático
- `src/components/admin/CounterSalePoster.tsx` — Material para o ponto
- `src/components/admin/CounterSalesSettings.tsx` — Venda presencial sem pedido
- `src/components/admin/CounterSalesWorkspace.tsx` — Vendas presenciais; Vendas presenciais; Ative quando quiser usar; 1. Separe os produtos
- `src/components/admin/DeliveryRoute.tsx` — composição/controle/título dinâmico
- `src/components/admin/FitnessDashboard.tsx` — Acessos rápidos
- `src/components/admin/FloatingSaveBar.tsx` — composição/controle/título dinâmico
- `src/components/admin/MercadoPagoIsolatedCardPilot.tsx` — composição/controle/título dinâmico
- `src/components/admin/MercadoPagoIsolatedPixPilot.tsx` — composição/controle/título dinâmico
- `src/components/admin/MercadoPagoTestConnection.tsx` — composição/controle/título dinâmico
- `src/components/admin/NavFolder.tsx` — composição/controle/título dinâmico
- `src/components/admin/OrderDetailsModal.tsx` — Observações para atender este pedido; Editar dados operacionais
- `src/components/admin/PartyPreparationPanel.tsx` — composição/controle/título dinâmico
- `src/components/admin/PasswordChangeCard.tsx` — Alterar minha senha
- `src/components/admin/PickupPointOrderSummary.tsx` — Pedidos
- `src/components/admin/PickupPoster.tsx` — Plaquinha deste ponto
- `src/components/admin/PointContactsEditor.tsx` — composição/controle/título dinâmico
- `src/components/admin/PointDetailsEditor.tsx` — composição/controle/título dinâmico
- `src/components/admin/ReceiptContactsSettings.tsx` — Destinos dos comprovantes
- `src/components/admin/SegmentDailyFocus.tsx` — composição/controle/título dinâmico
- `src/components/admin/StoreAppearanceEditor.tsx` — Uma paleta para sua loja
- `src/components/admin/StoreNameField.tsx` — composição/controle/título dinâmico
- `src/components/conversation/ConversationThread.tsx` — composição/controle/título dinâmico
- `src/components/conversation/StaffConversation.tsx` — Conversa com cliente
- `src/components/marketing/BusinessJourneyPreview.tsx` — Você sabe o que vem a seguir.
- `src/components/marketing/CommercialSegments.tsx` — Seu negócio não cabe numa caixa.; Um negócio único merece
- `src/components/marketing/ExistingValueSection.tsx` — composição/controle/título dinâmico
- `src/components/marketing/InteractiveShowcase.tsx` — Monte um pedido e acompanhe o mesmo pedido no painel da loja.; Sacola; Dados do pedido
- `src/components/marketing/SegmentShowcase.tsx` — Veja como o VendeWeb funciona
- `src/components/ui/AsyncState.tsx` — composição/controle/título dinâmico
- `src/components/ui/ImageWithFallback.tsx` — composição/controle/título dinâmico
- `src/components/ui/InfoHint.tsx` — composição/controle/título dinâmico
- `src/components/ui/TurnstileWidget.tsx` — composição/controle/título dinâmico
- `src/components/ui/UserProfileMenu.tsx` — composição/controle/título dinâmico
- `src/discovery/SavedProductButton.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessAssistedSale.tsx` — Registrar venda presencial ou de outro canal; Vendas aguardando entrada ou autorização
- `src/fitness/FitnessExpressStorefront.tsx` — Escolha e peça sem precisar criar senha antes
- `src/fitness/FitnessInsights.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessIntakeCard.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessJointTasks.tsx` — Entregas de treinamento e Nutrição
- `src/fitness/FitnessNutritionDocuments.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessNutritionPdfButton.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessOffice.tsx` — Resolva a próxima contratação; Próximos atendimentos; Continue de onde parou; Gestão e atendimento na sua conta
- `src/fitness/FitnessOfficeContracts.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessOfficeFinance.tsx` — Despesa do atendimento; Movimentações e origem
- `src/fitness/FitnessOfficeGate.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessOfficePeople.tsx` — Continue o atendimento; Conta e acompanhamento; Cadastro de aluno
- `src/fitness/FitnessOneClickHub.tsx` — Central Rápida · 1 Clique; Matricular + Liberar Treino + Link no Zap
- `src/fitness/FitnessOrderProgress.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessOriginalPreview.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessPartnerHub.tsx` — Combos e pedidos rápidos
- `src/fitness/FitnessProfessionalDeliveries.tsx` — Fichas para entregar
- `src/fitness/FitnessQuickCommand.tsx` — Atalhos do dia; Alunos; Fichas de treino
- `src/fitness/FitnessQuickSaleModal.tsx` — 1. Quem comprou?; 2. Qual pacote ou combo?; 3. Pagamento
- `src/fitness/FitnessQuickSheetPreview.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessReviewQueue.tsx` — composição/controle/título dinâmico
- `src/fitness/FitnessSecondFactor.tsx` — Confirmação de segurança da conta
- `src/fitness/FitnessWorkoutPdfButton.tsx` — composição/controle/título dinâmico
- `src/fitness/OfficePrimitives.tsx` — composição/controle/título dinâmico
- `src/fitness/nutritionPdf.tsx` — composição/controle/título dinâmico
- `src/fitness/workoutPdf.tsx` — composição/controle/título dinâmico
- `src/layouts/AdminLayout.tsx` — composição/controle/título dinâmico
- `src/layouts/StoreLayout.tsx` — composição/controle/título dinâmico
- `src/marketing/CampaignVisitsPanel.tsx` — Visitas identificadas por campanha
- `src/marketing/OfferMarketingStudio.tsx` — composição/controle/título dinâmico
- `src/modules/EventsPage.tsx` — Dados e agendamento; Equipamentos e reserva da data; Confirmação de pagamento pelo WhatsApp
- `src/modules/ModulesPage.tsx` — Eventos e módulos; Quando a data fica garantida?
- `src/modules/components/CatalogFulfillment.tsx` — Peças do catálogo e evento físico
- `src/modules/components/CombosPanel.tsx` — Combos com parceiros; Aprovações desta loja
- `src/modules/components/CustomPanel.tsx` — Orçamentos e personalizados; Projetos e propostas; Seus orçamentos
- `src/modules/components/ModuleOrdersPanel.tsx` — Pedidos dos módulos; A receber entre lojas; Reembolsos
- `src/modules/components/ModuleSettingsForm.tsx` — Módulos opcionais
- `src/modules/components/OffersPanel.tsx` — Ofertas para eventos
- `src/modules/components/OwnCombosPanel.tsx` — Aproveitar um produto da loja; Combo da própria loja
- `src/modules/components/PrintCalculator.tsx` — Calculadora de impressão 3D; Diagnóstico e preço da peça
- `src/modules/components/PrintCustomRequest.tsx` — Tem uma ideia para imprimir?; Projeto enviado para revisão; Resumo para a loja
- `src/modules/components/PrintImportPanel.tsx` — Importar do Bambu Studio / slicer
- `src/modules/components/PrintMaterialPlanning.tsx` — Filamento para os próximos trabalhos
- `src/modules/components/PrintPlanFields.tsx` — composição/controle/título dinâmico
- `src/modules/components/PrintingWorkspace.tsx` — Da ideia à peça pronta; Produção 3D; Compras e recebimento
- `src/modules/components/RentalEventLogistics.tsx` — composição/controle/título dinâmico
- `src/modules/components/RentalsPanel.tsx` — Histórico do equipamento; Decisão do lojista sobre a reserva; Acompanhar pendência; Operação de aluguel
- `src/pages/NotFound.tsx` — Página não encontrada
- `src/pages/admin/Analytics.tsx` — Pedidos por dia da semana; Análises comerciais; Desempenho comercial; Jornada de compra
- `src/pages/admin/AnalyticsFinanceSummary.tsx` — composição/controle/título dinâmico
- `src/pages/admin/AnalyticsOrderFlow.tsx` — composição/controle/título dinâmico
- `src/pages/admin/Automations.tsx` — Automações e lembretes
- `src/pages/admin/Categories.tsx` — Categorias; Confira as categorias do seu negócio; Suas categorias
- `src/pages/admin/CounterSales.tsx` — Vendas presenciais
- `src/pages/admin/Dashboard.tsx` — O que importa hoje; Uso do catálogo; Sua loja
- `src/pages/admin/DeliveryZones.tsx` — Áreas e taxas de entrega; Adicionar bairro ou cidade
- `src/pages/admin/Finance.tsx` — Financeiro disponível no Profissional; Financeiro; Compra recebida; Entradas × saídas
- `src/pages/admin/FirstAccessPassword.tsx` — Crie sua senha definitiva
- `src/pages/admin/ForgotPassword.tsx` — Confira seu e-mail; Esqueceu sua senha?
- `src/pages/admin/Inventory.tsx` — Estoque; Produção e insumos; O sistema encontrou uma diferença recorrente; Quanto será gasto nesta produção?
- `src/pages/admin/InventoryWorkspace.tsx` — composição/controle/título dinâmico
- `src/pages/admin/Login.tsx` — Sua vitrine, seus pedidos e sua operação.; Acessar administração
- `src/pages/admin/Onboarding.tsx` — O essencial para começar; Configuração obrigatória; Teste um pedido real; Divulgue sua loja
- `src/pages/admin/Orders.tsx` — Pedidos; Recebimentos a conferir; Recebidos · hoje e em andamento; Confirmar recebimento
- `src/pages/admin/Plan.tsx` — Meu plano e mensalidade; Mensalidade isenta; Pagamento simples por PIX; Últimas cobranças
- `src/pages/admin/ProductForm.tsx` — Produto não encontrado; Produto para duplicar não encontrado; Dados principais; Grupos de opções
- `src/pages/admin/Products.tsx` — Catálogo; Ajuste rápido
- `src/pages/admin/ResetPassword.tsx` — Senha atualizada; Validando seu acesso; Confirme o segundo fator; Não foi possível validar o acesso
- `src/pages/admin/SegmentPricingPreview.tsx` — composição/controle/título dinâmico
- `src/pages/admin/Settings.tsx` — Configurações; Estoque; Telefones para contato e comprovantes; Dados do estabelecimento
- `src/pages/admin/StockLocations.tsx` — Múltiplos locais; Precisa separar estoques?; Estoque e locais; Estoque por local
- `src/pages/admin/StoreAI.tsx` — Central de IA; Central de IA; Como posso ajudar seu negócio?
- `src/pages/conversation/CustomerConversation.tsx` — Conversa com a loja
- `src/pages/fitness/FitnessAccess.tsx` — Compra em ambiente de teste
- `src/pages/fitness/FitnessStudentPortal.tsx` — Meu espaço Fitness
- `src/pages/fitness/FitnessStudentToday.tsx` — composição/controle/título dinâmico
- `src/pages/fitness/FitnessStudentWorkspace.tsx` — Meu espaço; Minha alimentação; Perfil e segurança; Autorizações, avisos e mensagens
- `src/pages/store/Cart.tsx` — Seu carrinho está vazio; Revise os itens; Que tal levar também?
- `src/pages/store/Checkout.tsx` — Seu carrinho está vazio
- `src/pages/store/Home.tsx` — Escolha seu favorito; Prefere conversar com a loja?; Nenhum produto publicado; Nenhum item encontrado
- `src/pages/store/Landing.tsx` — Venda online com uma operação organizada; Uma vitrine para diferentes negócios; Conheça os planos da VendeWeb; Cada loja, uma história. Cada marca, seu espaço.
- `src/pages/store/OrderPayment.tsx` — Pagamento Pix
- `src/pages/store/OrderSuccess.tsx` — Pedido não disponível nesta sessão; Pedido recebido
- `src/pages/store/PickupPointSelector.tsx` — composição/controle/título dinâmico
- `src/pages/store/ProductDetail.tsx` — Produto não encontrado
- `src/pages/store/SelfSignup.tsx` — Seu negócio, com um jeito próprio de vender.
- `src/pages/store/SignupComplete.tsx` — composição/controle/título dinâmico
- `src/platform/BusinessModules.tsx` — Segmento e módulos; Impressão 3D e personalizados; Ferramentas deste negócio; Autorizar módulo complementar
- `src/platform/FitnessAdminPage.tsx` — Agenda Fitness/Academia; Fitness da loja; Sua rotina, por próximo passo; Agenda
- `src/platform/FitnessBookingOffers.tsx` — Acompanhamento com horário reservado; Regras antes da reserva; Serviços; Conteúdos
- `src/platform/FitnessCatalog.tsx` — Seu treino, sua alimentação e o próximo passo.; Treinos, serviços e produtos; Escolha seu acompanhamento; Produtos físicos
- `src/platform/FitnessExerciseFields.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessFollowup.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessMealView.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessMovement.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessMuscles.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessNutrition.tsx` — Planos alimentares
- `src/platform/FitnessNutritionExample.tsx` — Como seria a leitura de um plano alimentar
- `src/platform/FitnessOfferCheckout.tsx` — Suas compras e próximos passos; Confira antes de continuar; Pagamento direto à loja
- `src/platform/FitnessOffersAdmin.tsx` — Revise antes de publicar; Ofertas da loja; Pagamentos a conferir
- `src/platform/FitnessPaidBooking.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessPilotExamples.tsx` — Exemplos de treinos e atendimentos; Agachamento; Também previstos para a loja
- `src/platform/FitnessProfessionalWorkspace.tsx` — Confirme seu segundo fator; Atendimento individual; Minha agenda
- `src/platform/FitnessSessionTimers.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessStudentAgenda.tsx` — Minha agenda
- `src/platform/FitnessStudentPreferences.tsx` — Autorizações e minha rotina; Autorizações profissionais; Meus lembretes; Avisos recentes
- `src/platform/FitnessThreeViewer.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessWorkoutEditor.tsx` — Biblioteca de exercícios
- `src/platform/FitnessWorkoutSession.tsx` — composição/controle/título dinâmico
- `src/platform/FitnessWorkouts.tsx` — Fichas de treino; Acesso dos alunos; Minhas fichas de treino
- `src/platform/OperationsPage.tsx` — Alunos; Prepare os módulos do negócio; Como começar; Prestadores da loja
- `src/platform/ProfessionalPortal.tsx` — Minhas atribuições; Serviços atribuídos; Assistente profissional; Publicação ou envio
- `src/platform/PublicBusinessOffers.tsx` — Serviços e links indisponíveis; Conteúdos e links; Novidades da equipe
- `src/printing/CalculatorProductBuilder.tsx` — Gerar produto ou orçamento; Produto salvo no catálogo
- `src/printing/ExperimentalSlicer.tsx` — Estimar um STL no navegador
- `src/printing/ExternalModelDialog.tsx` — Rascunho criado e oculto; Trocar imagem: fotos reais tiradas na sua oficina
- `src/printing/MakerWorldExplorer.tsx` — composição/controle/título dinâmico
- `src/printing/PartnershipDrePanel.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingAdminRoute.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingCapacity.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingCatalog.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingDialog.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingEventKits.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingFinance.tsx` — Financeiro indisponível neste plano; Não confunda preço com lucro; Movimentações da oficina
- `src/printing/PrintingMaterials.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingOffice.tsx` — Habilite a operação de impressão 3D; Qual é o próximo passo da sua oficina?; Projetos aguardando sua atenção; Próximas impressões
- `src/printing/PrintingOrders.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingPartnership.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingProductionBoard.tsx` — composição/controle/título dinâmico
- `src/printing/PrintingQuoteForm.tsx` — composição/controle/título dinâmico
- `src/printing/STLPreview.tsx` — Confira a forma antes de preparar
- `src/printing/STLViewport.tsx` — composição/controle/título dinâmico
- `src/printing/StlEstimatorPanel.tsx` — composição/controle/título dinâmico
- `src/segments/BusinessSegmentPicker.tsx` — composição/controle/título dinâmico
- `src/segments/CatalogSetupFields.tsx` — composição/controle/título dinâmico
- `src/support/CustomerSupport.tsx` — Seu pedido em preparação
- `src/support/SupportCatalog.tsx` — Produtos da loja
- `src/support/SupportGuide.tsx` — Guia do atendimento; Links para mensagens e bots
- `src/support/SupportInbox.tsx` — Atendimento; Acesso restrito; Atendimento; Conversas recentes
- `src/support/SupportKnowledgePanel.tsx` — Conhecimento da loja; Orientações cadastradas
- `src/support/SupportLauncher.tsx` — composição/controle/título dinâmico
- `src/support/SupportMessages.tsx` — composição/controle/título dinâmico
- `src/support/SupportOrders.tsx` — Pedidos relacionados
- `src/workbench/RoutineWorkspace.tsx` — composição/controle/título dinâmico
- `src/workbench/SalesNextSteps.tsx` — Recebeu uma venda? Comece por aqui.
- `src/workbench/WorkbenchDialog.tsx` — composição/controle/título dinâmico
- `src/workbench/WorkspaceChart.tsx` — composição/controle/título dinâmico
- `src/workbench/WorkspaceList.tsx` — composição/controle/título dinâmico
- `src/workbench/WorkspaceTour.tsx` — composição/controle/título dinâmico

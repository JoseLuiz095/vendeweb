# Fitness e Nutrição — remodelação integral da experiência

## Estado e decisão do usuário

**Nova modelação integral aprovada pelo usuário**, com autorização para implementação e produção. No piloto a mesma conta reúne lojista e personal. Vendas de produtos conservam fluxo próprio. Atendimento individual primeiro; aluno registra carga, repetições e percepção.

**Decisão confirmada de nutrição:** o lojista anexa a ficha final fornecida pela nutricionista, preservando autoria e conteúdo. Isso é entrega administrativa individual de arquivo imutável, não edição de prescrição nem autorização clínica do lojista. Autora/CRN informados a partir do original, sem validação automática do registro. A edição clínica nativa continua restrita a nutricionista vinculada, módulo habilitado e consentimento por finalidade.

Implementação: branch `codex/fitness-office-integral-20261129`. Base atualizada com main `5e8f72b` e PR 285 da Oficina 3D; conflitos de navegação resolvidos preservando ambas as áreas. A prévia visual anterior foi aprovada. Não é necessário pedir a mesma aprovação novamente.

## Diagnóstico confirmado no código

- `src/layouts/AdminLayout.tsx`: a navegação geral ainda organiza Operação, Pedidos, Catálogo e entregas e Loja e conta. O grupo Academia é acrescentado a essa estrutura, sem substituir a experiência geral.
- `src/pages/admin/Finance.tsx`: o financeiro é compartilhado e destaca compra recebida/insumos. Não foi criada uma experiência de recebimentos e despesas centrada no atendimento Fitness/Nutrição.
- `src/pages/admin/Orders.tsx`: permanece a tela geral de pedidos. As ofertas e pagamentos Fitness também têm sua área própria em `FitnessOffersAdmin.tsx`.
- `src/components/admin/FitnessDashboard.tsx`: o painel é sobretudo um conjunto de resumos e links. O fluxo ainda depende de navegar entre áreas independentes.
- Já existem APIs, editores, biblioteca, cronômetros, sessões, avaliações, consentimentos, agenda, pedidos e financeiro reaproveitáveis. Existência de código não comprova integração de todos esses contratos em produção.

## Escopo da nova proposta

| Perfil | Menu e rotina propostos |
| --- | --- |
| Lojista | Hoje; Alunos e pacientes; Agenda; Atendimentos; Contratações; Financeiro. Secundários: Minha loja, Equipe e acesso, Configurações. |
| Personal | Minha rotina; Meus alunos; Minha agenda; Treinos e modelos; Avaliações; Mensagens; Meu perfil e ajustes. |
| Nutricionista | Minha rotina; Meus pacientes; Minha agenda; Planos alimentares; Avaliações; Mensagens; Meu perfil e ajustes. |
| Aluno | Hoje; Treino; Alimentação; Evolução; Mais, com agenda, mensagens, contratações, autorizações e perfil. Apenas módulos disponíveis. |

1. **Hoje** mostra ações operacionais ou profissionais acionáveis: pagamento a conferir, entrega em revisão, vínculo pendente, próximo atendimento e rascunho para continuar. Contadores reais exigem consulta e autorização próprias; exemplos da prévia não são dados da loja.
2. **Espaço da pessoa** reúne resumo, conteúdo autorizado, avaliações, evolução e mensagens; na visão administrativa reúne contratação e vínculo. O papel de administrador não libera dados clínicos.
3. **Treinos** usam editor por aluno, dias A–G, ordem de exercícios, campos rápidos e biblioteca próxima. Orientações avançadas ficam no detalhe. Modelo abre rascunho; revisão/aprovação e atribuição seguem etapas distintas. Letras A–G não viram dias da semana.
4. **Nutrição** usa um paciente e uma refeição por vez, com prévia do paciente, quantidades/unidades prescritas, rascunho e liberação de nova versão. Sem estimar metas ou substituições automaticamente.
5. **Avaliações/evolução** apresentam medidas e registros de carga, repetições e percepção com interpretação profissional. Sem classificação clínica automática de bom/ruim ou protocolo inventado.
6. **Contratações** reorganizam a apresentação dos pedidos Fitness por pagamento, entrega do serviço e acesso. Comprovante não confirma crédito; pagamento não substitui revisão nem confirmação de horário. Preservar MFA, estados e condições já existentes.
7. **Financeiro** prioriza recebido, a receber, despesas e origem da contratação. Registrar despesa com campos mínimos e detalhes sob demanda. Assinatura VendeWeb fica separada das cobranças aos alunos. A ligação entre recebimentos Fitness e financeiro geral ainda precisa ser comprovada nos contratos do servidor, evitando duplicações antes de consolidar receitas.
8. **Agenda** reúne próximos atendimentos, solicitações, disponibilidade e bloqueios. Individual primeiro; não incluir turmas, vagas ou presença nesta versão.
9. **Loja/configurações** agrupam ofertas, profissionais, página pública, recebimentos, equipe e ajustes por objetivo. Produtos/estoque continuam disponíveis se a loja usa esses recursos, fora do caminho principal de atendimento.
10. **Celular** usa navegação curta por perfil, ações visíveis e edição por etapa. A prévia reorganiza o espaço inteiro; não se limita a trocar cores ou adicionar abas na página Fitness.

## Reuso e limites

Reaproveitar componentes/APIs existentes e o sistema visual React/CSS/Lucide. A nova organização não justifica por si só novas dependências, gateways, cobrança recorrente, inteligência clínica ou outro backend. MFIT e Nutrium foram consultados como referências de organização funcional, sem copiar código ou mídia comercial. A demonstração de exercício na prévia reutiliza mídia já presente no repositório.

Abrangência futura: verificar explicitamente `fitness`, `personal` e `nutrition` conforme ramo, módulos e vínculos reais. Não habilitar módulos ao reorganizar menus, nem aplicar regras de Fitness a alimentação, locação ou outros ramos. O projeto Academia permanece preservado; não reativar nem presumir incorporação concluída.

## Aprovação e validação futura

Aprovação obtida; mapear cada nova jornada aos contratos existentes, resolver lacunas relevantes e implementar o conjunto aprovado em branch própria. Preservar dados, versões, permissões, loja selecionada, sessão do aluno e trabalho concorrente. A divergência histórica de migrations já documentada não autoriza db push ou reaplicação indiscriminada.

A prévia passou por 49 verificações locais de DOM/interação: navegação, separação de perfis, rascunhos por dia/refeição, revisão/atribuição, simulação financeira e execução do aluno. Isso não é teste de navegador real, integração ou produção. A implementação exigirá testes reais de contratos, isolamento e erros; celular/computador; integração do financeiro sem dupla receita; e homologação na loja piloto com identidades e condições adequadas.

## Checkpoint da implementação

- Nova navegação, painel Hoje, pessoa com áreas contextuais, contratações e financeiro consolidados por origem, loja/equipe/configurações por objetivo. Produtos preservados por `workspace=products`; ferramentas detalhadas por `legacy=1`.
- Profissional com menu próprio; editores e avaliações reaproveitados, sem conceder acesso financeiro ou administrativo. Mesma conta do proprietário usa apenas seu perfil autorizado de treinamento.
- Fichas externas: PDF/PNG/JPEG até 10 MB, inspeção local da assinatura de arquivo e hash, upload privado sem sobrescrita; servidor verifica proprietário, sessão, vínculo, tamanho/MIME do objeto; destinatário confirma o recebimento antes de abrir. Revogação impede novas consultas do original, sem apagar histórico. O hash é calculado no cliente autenticado, não é certificação independente de autoria. Arquivos já baixados não podem ser revogados fora do sistema.
- Schema `food_fitness_private`, RLS e RPC específicas; nenhum acesso novo às prescrições clínicas existentes. Não habilitar o módulo nativo de nutrição do piloto para esta entrega de arquivos.
- Testes de banco PGlite passaram incluindo regressões de nove segmentos, permissões, sessões, conteúdo, compra, reembolso e entrega externa. Quatro testes do modelo de navegação/financeiro passaram. Typecheck/build locais concluídos antes da reconciliação com PR285; repetir no head final.
- Chromium local indisponível; testes de navegador serão executados no CI, sem confundi-los com validação em produção. Migração `20261130014557_food_fitness_external_nutrition_documents` aplicada e verificada em produção: bucket privado, 10 MB, MIME limitado, somente INSERT/SELECT, tabelas sem SELECT direto e RPC sem acesso anônimo. PR #287 aberto; CI em execução. Sessão administrativa da loja piloto confirmada no navegador, ainda no artefato anterior.

- Primeiro CI: 58/59 cenários Fitness passaram, incluindo navegação integral em quatro larguras, rascunho financeiro, erro de despesa, personal/nutricionista e regressões do aluno. O cenário de acesso direto revelou fallback prematuro antes de carregar o ramo; corrigido com estado de espera no Gate. Os três testes antigos de painel Fitness foram atualizados à nova experiência, mantendo os dez outros ramos. Regressão de banco/estoque, impressão 3D, IA e editor passaram neste head inicial. A rodada final será executada após a correção.

- Cadastros administrativos agora paginam a tabela existente com a política RLS `read_module(store_id,'clients')`, conferida no banco, em vez do limite de 200 da RPC genérica. A busca também alcança pessoas mais antigas; teste específico cobre a segunda página. Ofertas/serviços conservam suas APIs e regras.
- Instalação do aplicativo/notificações disponível nas novas Configurações; ferramentas de IA e análises continuam acessíveis por links próprios.
- Advisors revisados: novos avisos de tabelas privadas com RLS sem política e RPC autenticada SECURITY DEFINER são intencionais neste modelo (acesso direto revogado; funções com guards e search_path vazio). Não remover as proteções para silenciar o linter. Referências: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy e https://supabase.com/docs/guides/database/functions#security-definer-vs-invoker.

- Reconciliado também com PR286 / main `c59d6a4`, sem sobrescrever a nova infraestrutura de rotinas e STL. As Configurações Fitness reutilizam o `RoutineWorkspace` recém-integrado para busca, categorias e atalhos fixados, com destinos próprios do ramo e plano. Interface integral do atendimento permanece no painel Fitness.

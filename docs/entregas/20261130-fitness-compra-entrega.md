# Fitness — compra e entrega guiada (30/11/2026)

## Decisões e abrangência

Prévia `fitness-cliente-compra-pos-venda` aprovada explicitamente pelo usuário. Implementação específica de Fitness, reutilizando a biblioteca, o editor por dias A–G, player, timers, evolução, agenda, preferências e entrega externa de nutrição. Sem nova dependência, integração de pagamento ou mudança no checkout/estoque dos demais ramos.

Branch: `codex/fitness-compra-entrega-guiada-20261130`, inicialmente em `origin/main` `3b17505`. PR #290 em andamento foi consultado: declara excluir Fitness; seu trabalho não foi incorporado nem alterado nesta entrega.

## O que mudou

- Loja pública separa a escolha de acompanhamento do acesso de quem já é aluno. Explica ficha pronta/personalizada e mantém produtos no fluxo próprio.
- Aluno entra em Hoje, com ficha efetivamente atribuída, compra aguardando conferência ou conteúdo em preparação. Uma compra pendente não esconde treinos anteriores válidos. Resumo se atualiza em primeiro plano, a cada 15 segundos e ao retornar à aba; há atualização manual.
- Navegação curta: Hoje, Treino, Nutrição, Evolução e Mais, conforme disponibilidade. Mais reúne agenda, compras e perfil/avisos. Destinos antigos por hash permanecem válidos.
- A tela autenticada deixa de repetir as instruções de login. Ajuda da conta fica recolhida. Foram preservados autenticação, MFA, captcha, vínculo e sessão independente da conta administrativa.
- Compras mostram etapas, referência, valor, origem e Pix manual; pagamento confirmado não significa que a ficha personalizada já foi entregue. Consultas/combos conservam as etapas de agendamento.
- Hoje do lojista abre a contratação certa na próxima ação. Contratações permite registrar venda presencial/outro canal, conferir crédito e preparar uma ficha personalizada mantendo pessoa e pedido selecionados.
- O editor existente pode ser usado dentro da contratação: rascunho, aprovação e disponibilização são ações distintas. A entrega confirma versão, profissional contratado, autorização, destinatário e pagamento no servidor, e registra atribuição/aviso/auditoria na mesma transação.
- Profissional com conta separada encontra **Minha rotina → Fichas para entregar**, prepara a versão e conclui a mesma entrega. A consulta filtra contratações pagas atribuídas ao próprio perfil e com autorização ativa, sem valores, snapshot financeiro ou acesso à administração. A seleção/editor permanecem ao mudar de área.
- Venda assistida tem RPC administrativa própria, MFA e idempotência. Sem conta confirmada ou consentimento, mantém rascunho privado. Não usa token do aluno, não cria senha nem concede autorização em seu nome. A retomada confere novamente as condições e mantém a chave do rascunho.
- A área do aluno consulta uma projeção explícita de fichas atribuídas. Mesmo quando a identidade também for profissional, a biblioteca própria não vira acesso de aluno. Notas privadas não entram nessa projeção.
- Confirmação financeira preserva a distinção entre recebimento e consentimento. A entrega personalizada exige autorização ativa. Reembolso considera a versão realmente entregue, preservando outras compras pagas e uma atribuição manual explícita.
- Ao registrar uma série, o cronômetro de execução pausa e o descanso começa. Alerta visual discreto, preferências de vibração e movimento reduzido foram preservados.
- Corrigida a atribuição manual quando a pessoa vinha pré-selecionada pelo contexto, sem alterar a seleção explícita do profissional.

## Banco — aplicado e verificado

Projeto compartilhado `elttryavkeartoxgdgse`, somente namespace Food/Fitness. Migrações `20261130114308_food_fitness_guided_sales_delivery.sql` e `20261130115747_food_fitness_professional_deliveries.sql`, ambas aplicadas em produção com seus nomes correspondentes.

O arquivo foi criado pelo Supabase CLI em `20261130112501` e alinhado à versão **real `20261130114308`** retornada pelo histórico do servidor após a aplicação. A complementação de entregas profissionais foi criada pelo CLI em `20261130115233` e alinhada ao registro remoto `20261130115747`. Isso evita introduzir uma nova divergência de versão. Não reaplicar nem executar `db push`; as divergências históricas anteriores permanecem documentadas.

Antes da substituição de confirmação/atribuição, os corpos reais foram comparados com as definições locais, normalizando CRLF. A migração aborta se os contratos de origem mudaram. Adições: origem e metadados de entrega no pedido, FK de versão por loja, índice de consulta e tabela privada de rascunhos com RLS; cinco RPCs novas com guards, permissões restritas e `search_path` vazio.

Verificação remota pós-aplicação: cinco RPCs existentes, sem EXECUTE anônimo, execução autenticada permitida mediante guards; RLS ativo em `food_fitness_private.assisted_sales`, sem SELECT/INSERT direto para authenticated. Nenhuma venda, pagamento, identidade, autorização, ficha ou arquivo real foi criado/alterado para homologar esta entrega.

Advisors: saúde sem lints; grupos de alertas de segurança já existentes preservados. RLS sem política na tabela privada é intencional, com acesso direto revogado e RPCs guardadas. Aviso de RPC SECURITY DEFINER autenticada exige a revisão dos guards, não a abertura de políticas. Referências: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy e https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable.

## Verificação local

- Typecheck e build concluídos. Aviso de tamanho de bundle já existente; nenhuma dependência adicionada.
- Reconciliação/banco Fitness em PGlite: passou, incluindo os novos cenários de venda assistida, MFA, repetição, vínculo, consentimento, pagamento sem consentimento inventado, rascunho, revisão, entrega, acesso, reembolso, outras origens e isolamento. Regressões de agenda, documentos privados, e-mail e treino passaram.
- Modelo do escritório: 4 testes passaram. Segmentos: dez perfis e sete áreas iniciais passaram.
- Chromium: 72 cenários Fitness passaram na rodada completa; após o último refinamento visual e atualização automática do início, os 10 cenários novos passaram novamente, incluindo as quatro larguras 320/390/768/1366, entrada pendente e recusa do servidor. Mais 5 cenários do editor passaram.
- Após revisão do PR, mais 18 cenários de compra/entrega/profissional passaram, incluindo quatro larguras para o personal separado. O banco verifica recusa da administração no lugar do personal contratado, projeção sem valores, retirada de consentimento e entrega pela conta profissional. Typecheck/build passaram novamente.
- Imagens reais dos testes foram inspecionadas em celular e computador; texto de recuperação recolhido e navegação ajustada ao número de áreas disponíveis.
- Os testes de navegador usam APIs simuladas; os testes SQL verificam contratos no banco local. Não equivalem a uma venda real com crédito bancário nem à homologação ponta a ponta com uma conta de aluno em produção.

## Publicação e continuidade

PR #292 aberto. CI do primeiro head `624a001` passou em Fitness, editor e Vendas/estoque (regressão e UX). A revisão apontou a falta de entrada para o personal separado; corrigida com consulta própria e testes. O head complementar e o artefato de produção ainda estão em conferência neste checkpoint. A migração de banco já está aplicada e é compatível com a interface anterior. Próximo passo: publicar a branch, concluir checks, integrar e comprovar o artefato servido, sem misturar com o PR #290.

Primeiro acesso/recuperação continuam assistidos segundo a configuração real do projeto. O fluxo não cria convite ou login Google que o backend atual não oferece. Sem vínculo/autorização, não há liberação de conteúdo. Originais da nutricionista permanecem privados, imutáveis e sujeitos ao aceite individual. O projeto Academia permanece preservado.

# VendeWeb — instruções para agentes/Codex

## Produto e continuidade

VendeWeb é uma plataforma multissetorial; Food é uma de suas áreas. O nome histórico do repositório e os identificadores técnicos `food_*`, `food-*` e `foodweb` não limitam o produto ao segmento de alimentação. Não renomeie namespaces, buckets, funções ou infraestrutura por causa da marca.

Antes de continuar, consulte [o inventário de continuidade](docs/CONTINUIDADE_20261026.md). Compare o estado remoto atual antes de republicar commits ou reaplicar migrations. Renomear o nome visível do projeto Supabase não autoriza alteração de schema, RLS, dados, URLs ou project ref.

## Supabase compartilhado

Este produto usa o projeto Supabase `elttryavkeartoxgdgse`, compartilhado com o FloriWeb, porém apenas `auth.users` é compartilhado intencionalmente. Todo dado e permissão do Food Service deve usar namespace `food_*`; Edge Functions usam `food-*`; Storage usa buckets `food-*`.

Nunca grave dados Food em `stores`, `store_users`, `products`, `orders`, `plans`, `store_subscriptions` ou outras tabelas operacionais do FloriWeb.

## Regra de produção

Não aplique migration, altere RLS ou publique Edge Function sem revisar o diff. `202608280400_foodservice_shared_database.sql` é a base histórica; há migrations posteriores em `supabase/migrations/`. Compare o histórico local com o ambiente alvo antes de executar qualquer alteração. Testes PostgreSQL locais não comprovam quais migrations estão aplicadas remotamente.

## Arquitetura

Classifique nova funcionalidade como `core`, `food` ou `shared_future`. Regra específica de pizza, hamburgueria, floricultura ou outra vertical não entra no núcleo.

## Segurança

- Browser usa apenas publishable/anon key.
- Service role, JWTs, secrets e cookies não entram no frontend/log/commit.
- `food_create_public_order` é executada somente via `food-public-checkout`.
- Preço, opções, taxa, horário e disponibilidade são revalidados no PostgreSQL.
- RLS e FKs preservam isolamento por `store_id` nas tabelas `food_*`.
- Admin Master Food usa `food_platform_admins` e MFA/AAL2.

## Multiempresa

Um usuário de `auth.users` pode possuir várias associações em `food_store_users`. Todas as operações do Admin usam a loja selecionada no `AuthContext`.

## Analytics

Apenas telemetria comercial anônima. Não registrar nome, telefone, e-mail, endereço, observação ou mensagem do cliente em `food_analytics_events`.

## Impeccable

Impeccable é exclusivo para refinamento visual/UX. Pode alterar TSX/CSS/responsividade/acessibilidade/microcopy/assets. Não pode alterar `supabase/**`, `src/services/**`, Auth/MFA, payloads, preços, planos, analytics de coleta, Turnstile, variáveis ou infraestrutura.

## Padrão obrigatório de entrega: produto, comercial e Admin Master

Toda alteração funcional ou visual deve avaliar as três superfícies, independentemente do ramo:
1. **Operação da loja**: fluxos reais, responsividade, acessibilidade, permissões e dados preservados.
2. **Página comercial (/) e cadastro (/cadastro)**: benefícios e demonstrações interativas atualizados para recursos publicamente disponíveis; preços, disponibilidade, limites e período gratuito devem refletir a configuração real. Não anunciar recursos pilotos ou dependentes de liberação como universais. CTA prioritário “Comece grátis” quando Demo estiver ativa; campanha padrão de 30 dias, com prazo e condições visíveis. Se não houver impacto comercial, justificar na PR.
3. **Admin Master**: visibilidade administrativa por loja/ramo, métricas confiáveis, estado de ativação, permissões, falhas e atalhos de suporte apropriados. Nunca expor segredos, dados privados de clientes ou métricas inventadas. Se não houver impacto administrativo, justificar na PR.

Cada PR deve listar impactos nas três superfícies, testes de regressão funcionais, rotas/redirects, acessibilidade, captura visual desktop/mobile (incluindo 320px e movimento reduzido), segurança/isolamento quando aplicável e evidência de resultado. A revisão do usuário só é solicitada como aprovada após os checks relevantes passarem; se não for possível executar, manter o PR em rascunho e declarar o impedimento. Não substituir revisão do diff por atualização automática de snapshots. Não confundir merge, deploy e teste de produção.


## Cadastro relacionado sem sair do fluxo (core)

Nos formulários de criação/edição, avalie cada seletor de entidade cadastrável do lojista (categoria, insumo, cliente, serviço, fornecedor e outros). Quando permitido, disponibilize **Novo/Nova** no próprio contexto com campos mínimos, cancelamento independente e seleção automática após confirmação da gravação. Preserve rascunho, arquivos, cálculo, etapa e rota. Reutilize serviços e componentes; não aninhe formulários HTML e não envie o formulário principal por engano. Valide duplicidade, registros inativos, falhas, operações concorrentes, isolamento por loja e permissões. Cadastros complexos ou que exigem confirmação de estoque/pagamento não devem ser simplificados de forma insegura. Cubra o fluxo com testes responsivos e funcionais.

## Revisão de falhas e continuidade visual

Ao investigar erros ou revisar melhorias, consulte o Admin Master → Diagnóstico → Central de incidentes ou os mesmos registros autorizados em `food_platform_event_log`. Compare a main e PRs pertinentes; use recorrência, rota, recurso e loja para priorizar. Ausência de log não comprova ausência de falha: confira também consultas tratadas pela interface e a cobertura de telemetria. Não registre payloads, filtros, credenciais ou dados privados de clientes. Preserve a composição visual e o resumo das telas existentes; prefira incrementos pequenos e compare antes/depois. Mudanças amplas de organização precisam de validação do usuário.

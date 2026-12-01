# Consolidação da auditoria — 01/12/2026

## Ordem autorizada
Financeiro e IA → testes e dependências → jornadas por ramo/3D → Mercado Pago por último.

## Em execução
- RPC transacional de lançamento manual com chave/payload por loja, revisão de acesso e retorno da operação anterior.
- Retenção de histórico IA: reaproveitar migration revisada, com RLS privada por usuário/loja e cron.
- Assistente profissional: reaproveitar Gemini já usado pelo produto e manter alternativa OpenAI.
- Conversa de pedidos: implantação da estrutura e Edge existente, controle explícito por flag para desativar.
- Substituir teste histórico que bloqueava evolução por contratos de comportamento já existentes; consolidar comando de release.
- Atualizar React Router e Wrangler para correções apontadas no audit.

## Critérios
Reenvio após commit sem duplicação, chave divergente recusada, isolamento entre lojas e usuários, histórico recarregável e retenção agendada; regressão de regras e navegação; disponibilidade no Admin Master distinguindo banco e serviço externo.

## Limites que exigem evidência externa
A calibração do fatiador depende de perfil e impressões reais da A1. Nenhuma amostra física ou medida é inventada. Mercado Pago fica no fim, sem alterar credenciais durante as outras correções. Registrar testes executados, implantações e pendências ao concluir.

## Implantado no banco ativo (01/12/2026)
- `20261201170651 food_ai_history_retention`: estrutura histórica local `20261119185508`; tabelas e RPC confirmadas, cron ativo.
- `20261201170704 food_order_conversations`: estrutura histórica local `20261110160940`; RPC de cliente sem execute direto para authenticated.
- `20261201170718 food_manual_finance_idempotency`: nova RPC com chave e payload; arquivo novo alinhado à versão remota retornada.
- `20261201170738 food_feature_readiness`: diagnóstico Master somente de dependências de banco; arquivo alinhado à versão remota.
As versões históricas já divergiam entre repositório e ambiente. Não usar db push para reconciliar tudo automaticamente nem reaplicar as duas estruturas históricas.

## Serviços publicados
- `food-professional-assistant` versão 1: autentica sessão e vínculo profissional, reaproveita Gemini quando configurado; mantém alternativa OpenAI e só devolve rascunho.
- `food-order-conversation` versão 1: sessão/MFA do lojista ou capacidade temporária do pedido. Conversa habilitada por padrão; flags explícitos false continuam desativando. Origem padrão restrita aos domínios VendeWeb.
- POST sem autenticação retornou 401 em ambos; não foi consumida geração nem enviado conteúdo de cliente.

## Verificado
- `npm run validate`: aprovado (inclui TypeScript/build, pedidos, estoque, isolamento e concessões).
- `npm run test:consolidation`: aprovado (histórico IA, financeiro manual, conversas, assistente e módulos).
- 25 testes Playwright: rotinas dos ramos, menus e repetição de despesa após perda de resposta.
- PostgreSQL real 17.12 descartável, somente loopback: locações com concorrência, produção 3D com consumo/recebimento concorrentes, e financeiro manual com duas sessões devolvendo o mesmo lançamento. Runners ajustados para não abrir socket Unix.
- `npm audit`: zero avisos após React Router 7.18.7 e Wrangler 4.170.0.
- Segurança remota: RLS nas tabelas novas; chamadas anônimas de histórico/financeiro bloqueadas; conversa acessível por RPC apenas ao serviço; retenção agendada. Avisos gerais de SECURITY DEFINER não foram tratados como autorização para abrir políticas.

## Pendente ou dependente de dados externos
- Frontend e atualizações de dependências estão na PR, aguardando integração/publicação. O backend aditivo já foi implantado.
- A calibração física da A1 exige peso/tempo previstos e medidos de uma amostra. Solicitação enviada ao usuário. O fatiador permanece experimental e desabilitado por padrão no build; nenhum preço automático foi liberado sem essa prova.
- Mercado Pago é a etapa final, separada das correções acima; confirmar vínculo das contas/credenciais no piloto e resultado do provedor. Nenhuma conexão foi sobrescrita nesta rodada.
- Não foram implementadas políticas novas de trocas, devoluções comerciais, reagendamento ou caução: a auditoria recomendou definir/validar esses fluxos, e não especificou taxas ou regras comerciais. As suítes existentes verificam cancelamento, reserva, devolução e isolamento; isso não certifica toda jornada real.
- Proteção contra senhas vazadas é configuração Auth compartilhada com FloriWeb; não foi alterada como efeito colateral desta atualização.

## Concorrência adicional concluída
O runner de financeiro manual também passou em PostgreSQL real 17.12: a segunda sessão aguardou o lock da primeira e recebeu o mesmo ID de lançamento. A verificação não depende de apenas bloquear o botão no browser.

## Execução dos testes PostgreSQL reais
Preparar um runtime isolado com `embedded-postgres@17.12.0-beta.19` e `pg`, incluindo o script de hidratação de symlinks do pacote. Definir FOOD_DB_TEST_RUNTIME para esse diretório; os runners recusam root, não aceitam uma URL de banco remoto e só abrem TCP no loopback.
- node scripts/manual-finance-postgres-test.mjs
- node scripts/rental-postgres-test.mjs
- node scripts/printing3d-postgres-test.mjs

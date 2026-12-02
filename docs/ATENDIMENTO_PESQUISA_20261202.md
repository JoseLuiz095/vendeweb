# Atendimento VendeWeb — pesquisa e limites verificados

Data: 02/12/2026. Classificação: `core`. Pesquisa feita por leitura de código local e fontes primárias. Não comprova funcionamento de credenciais ou fluxos em produção.

## O que já existe e pode ser reaproveitado

| Recurso | Evidência | Limite para a nova entrega |
| --- | --- | --- |
| Conversa privada de pedido | `src/services/orderConversationApi.ts`, `supabase/functions/food-order-conversation`, migration `20261110160940_food_order_conversations.sql` | Vinculada a pedido já criado; não constitui caixa de entrada ou venda antes do pedido. |
| Credencial de conversa | `_shared/orderConversationToken.ts` | 32 bytes aleatórios, base64url de 43 caracteres, hash SHA-256; não identifica uma pessoa por si só. Não publicar em URL, logs ou analytics. |
| Checkout padrão | `src/pages/store/Checkout.tsx` | Exporta `Checkout({embedded})`; reutiliza carrinho, validações, Turnstile e chave de repetição. Se usado no chat, preservar essas verificações e a confirmação explícita. |
| Confirmação de pedido | `src/pages/store/OrderSuccess.tsx` | Usa estado da navegação ou confirmação armazenada no navegador; número de pedido ou telefone isolado não autoriza consultar histórico. |
| Link de pagamento | `src/services/orderPaymentApi.ts` | Capability privada no fragmento. Declaração de pagamento não equivale a recebimento confirmado. |
| Gemini para lojista | `supabase/functions/food-store-ai/index.ts` | Requer conta e associação owner/admin. Ferramentas consultam indicadores e orientações; não é agente público de vendas. |
| Diagnóstico Gemini | `supabase/functions/food-gemini-diagnostic/index.ts` | Requer Admin Master e AAL2. Presença de código ou função publicada não comprova sucesso de chamada atual. |

## Gemini: contrato encontrado

O código usa a API `v1beta/interactions`, `Api-Revision: 2026-05-20`, `GEMINI_API_KEY` apenas no servidor e modelo por `GEMINI_MODEL` (fallback encontrado: `gemini-3.5-flash-lite`). A chamada do assistente do lojista usa `store:false`, máximo de 700 tokens de saída, timeout de 20 segundos e uma repetição apenas para HTTP 503.

O histórico recebido do frontend é limitado a seis mensagens de até 1.200 caracteres. Esse histórico orienta o assistente, mas não é autorização ou fonte de preços. As consultas usam ferramentas permitidas; sem ferramenta, o endpoint antigo também aceita texto livre do modelo. Essa última possibilidade não deve ser copiada como resposta comercial confiável do cliente.

Na nova entrega, o modelo pode selecionar intenção e identificadores permitidos. O servidor deve validar toda seleção e montar valores/respostas a partir de dados oficiais. Não executar criação de pedido, alteração de pagamento, desconto, reserva ou agendamento por instrução livre do modelo.

Custos reais, cobrança habilitada, quota por modelo e saldo da chave não são descobertos pela leitura do código. O limite da aplicação não prova a quota do Google. Não contratar plano, ativar grounding pago ou instalar serviço externo para esta etapa. Referências oficiais consultadas: [function calling](https://ai.google.dev/gemini-api/docs/function-calling) e [preços](https://ai.google.dev/gemini-api/docs/pricing).

## Diferenças que impedem prometer cobertura universal

| Família de fluxo | Caminho existente | Cuidados na conversa |
| --- | --- | --- |
| Produtos físicos e alimentos | Carrinho + Checkout + `food-public-checkout` | Opções obrigatórias, variantes, pesos, disponibilidade por ponto, mínimo, entrega e horário exigem validação canônica. Não criar carrinho paralelo com preço do modelo. |
| Fitness e nutrição | `FitnessCatalog`, `fitnessOffersApi`, portal `/fitness/:store/treinos` | Ofertas publicadas não se resumem a `food_products`. `StoreLayout` redireciona carrinho/finalizar no segmento fitness. Não oferecer checkout padrão como contratação de treino ou consulta. |
| Eventos, combos e locações | `EventsPage`, catálogo de módulos, `food-modules-public` | Escolha, quantidade, datas e capability próprias. Não usar pedido padrão como reserva confirmada. |
| Impressão 3D sob encomenda | Solicitações/projetos e orçamento | Arquivo, material, dimensões, prazo e revisão são parte do orçamento. Produto de catálogo e projeto particular não são equivalentes. |
| Serviços com agenda | Módulo appointments, conforme habilitação | Não afirmar horário reservado sem o fluxo autoritativo de agenda. |

A primeira etapa pode oferecer suporte e transferência humana a todas as lojas, mas precisa declarar quais catálogos e contratações automáticas estão de fato conectados. Ausência de um item no catálogo consultado não significa que a loja não oferece o serviço em outro módulo.

## Comparação de soluções existentes

| Projeto | Compatibilidade e licença | Operação/custo/complexidade | Decisão técnica |
| --- | --- | --- | --- |
| [Chatwoot](https://github.com/chatwoot/chatwoot) | Backend Rails e frontend Vue; código fora de enterprise sob MIT, enterprise com licença separada | Adoção completa introduz serviço, banco e operação adicionais; licença aberta não torna hospedagem gratuita | Estudar estado, atribuição e não lidas; não transplantar backend Rails para Supabase/React. |
| [assistant-ui](https://github.com/assistant-ui/assistant-ui) | TypeScript/React, MIT | Runtime oferece histórico, ramificações, regeneração e adaptadores. Persistência e autorização continuam sendo responsabilidade do backend; cloud é opcional | Avaliar quando streaming e ferramentas interativas justificarem runtime adicional. Para esta etapa, estado servidor com handoff e mensagens existentes dispensa essa dependência. |
| [Radix Dialog](https://github.com/radix-ui/primitives/tree/main/packages/react/dialog) | React, MIT; `@radix-ui/react-dialog` 1.3.1 já consta no projeto | Sem serviço externo; foco, dismiss e restauração de foco implementados pela biblioteca | Reutilizar dependência existente para painel acessível; adaptar layout e microcopy. |
| Componentes internos de conversa | React/Supabase já adotados | Sem nova plataforma; recursos simples de envio, histórico e erro | Reaproveitar sem retirar isolamento, identificação do remetente ou chave de repetição. |

Fontes de implementação efetivamente estudadas:

- [Chatwoot conversation.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/models/conversation.rb): estados open/resolved/pending/snoozed, `bot_handoff!`, separação de assignee humano/IA, leituras por agente e restrição por account_id. O handoff do projeto é descrito como best effort; a nova implementação deve manter sua própria serialização transacional, sem assumir garantia de concorrência herdada.
- [assistant-ui LocalRuntime](https://github.com/assistant-ui/assistant-ui/blob/main/apps/docs/content/docs/runtimes/custom/local-runtime.mdx): adaptador de API, cancelamento por AbortSignal, persistência por adaptadores e separação entre estado externo e runtime. Não é mecanismo de autorização de pedidos.
- [Radix dialog.tsx](https://github.com/radix-ui/primitives/blob/main/packages/react/dialog/src/dialog.tsx): FocusScope, DismissableLayer e onCloseAutoFocus. Preferir importar a biblioteca já instalada, evitando copiar implementação.
- Licenças: [Chatwoot](https://github.com/chatwoot/chatwoot/blob/develop/LICENSE), [assistant-ui](https://github.com/assistant-ui/assistant-ui/blob/main/LICENSE), [Radix](https://github.com/radix-ui/primitives/blob/main/LICENSE).

Estudo de padrões não é cópia de código. Esta pesquisa não importou trechos de Chatwoot ou assistant-ui nem instalou pacotes. O registro final deve informar somente o componente que a implementação realmente usou.

## Revisão independente do SQL inicial

Leitura: `supabase/patches/customer_support_v1.sql` e `scripts/support-db-test.mjs`, antes da conclusão da implementação.

Pontos positivos observados: tabelas com RLS e sem grants públicos; RPC apenas service_role; associação de funcionário conferida por loja; sessão localizada por loja+hash ou loja+ID; bloqueio de linha antes de gravar; atribuição humana exclusiva; revisão da sessão invalida resposta automática atrasada; chaves de repetição rejeitam texto alterado; leituras não lidas separadas por funcionário; edição de orientação volta a rascunho.

Pontos a resolver ou verificar antes de publicar:

1. `publish_knowledge` precisa de versão esperada (`updated_at` ou revisão). Sem isso, uma pessoa pode publicar texto alterado por outra após sua leitura. O backend deve retornar conflito e pedir nova revisão.
2. Publicação e consumo da orientação também precisam ser coordenados: ao montar a resposta, não apresentar texto tornado interno ou rascunho durante a chamada do modelo. Revalidar status/visibilidade/versão imediatamente antes da saída ou publicar snapshot imutável.
3. A ação interna `assistant` recebe sessionId sem token. Ela só é aceitável se nunca estiver na allowlist da API pública e for chamada pelo backend após resolver a sessão autenticada.
4. `start` com token expirado encontra conflito e depois falha na leitura. A UI deve tratar expiração e iniciar outra credencial de forma clara; não entrar em repetição permanente com sessionStorage antigo.
5. Retenção de 30 dias é expiração de acesso, não exclusão dos dados. Definir processo de retenção em etapa posterior; não declarar descarte automático enquanto não existir.
6. `reviewed_by on delete set null` conflita com o check que exige revisor em orientação publicada. Rever estratégia para exclusão de contas, sem perder trilha de revisão.
7. Resumo extrativo de seis falas de até 200 caracteres é econômico e auditável, mas perde informações antigas. Rotular como trechos recentes, não como resumo completo ou memória durável de todas as necessidades.
8. Mensagens limitadas às últimas 100: o histórico está armazenado, porém a UI não exibe automaticamente a conversa inteira; paginação continua pendente se não implementada.
9. Esta versão não vincula sessão a pedido ou identidade de cliente verificada. Não mostrar pedidos por coincidência de telefone/nome, nem afirmar continuidade entre dispositivos.
10. Teste de callback tardio no estado human já existe; ampliar com sequência take→resume→callback antigo, expiração, credencial trocada, funcionário inativo e alteração concorrente de conhecimento.

Esses achados são revisão de código, não resultados de testes executados pelo revisor. O responsável pela implementação deve registrar os testes e as correções efetivamente concluídos.

## Segunda revisão do backend e validação executada

Após a primeira revisão, foram relidos `food-customer-support/handler.ts`, `index.ts`, `grounding.ts` e a versão ampliada do SQL.

Correções observadas no código: publicação exige a versão lida pelo lojista; resposta de conhecimento confere versão, estado publicado e visibilidade pública na mesma transação em que grava a mensagem, com bloqueio compartilhado; autoria de revisão deixou de ter o conflito de FK com exclusão de usuário. A ação interna `assistant` não faz parte da allowlist pública.

O acompanhamento agora aceita uma capability de conversa de pedido já existente, resolve seu hash, confere loja, validade e revogação e vincula apenas o pedido autorizado. Não consulta pedidos por nome/telefone. A listagem retorna status e pagamento do banco, sem transformar mensagem do cliente em confirmação financeira. Isso cobre o tipo de pedido que possui esse link privado, não todos os tipos de contratação do VendeWeb.

Introspecção remota somente leitura confirmou a assinatura efetiva `food_get_public_storefront_v1(p_slug text, p_hostname text) returns jsonb`, compatível com a projeção pública usada pelo backend. Confirmou também que `food_modules_rate_limit` aplica 40 chamadas por minuto por chave. O código inicial usa a mesma chave IP+loja para operações de leitura e escrita: vários usuários no mesmo endereço compartilham esse limite; sem IP encaminhado todos ficam na chave `unknown`. Esse ponto deve ser tratado como limite operacional, e não como quota mensal ou garantia de custo do Gemini.

Foram executados `node --test scripts/support-handler-test.mjs scripts/support-db-test.mjs`: **7 testes aprovados, 0 falhas**, incluindo isolamento, repetição, handoff, publicação e vínculo de pedido no banco descartável PGlite. Isso não equivale a teste funcional de produção, de navegador ou concorrência entre sessões PostgreSQL reais.

Foi preparado `scripts/support-postgres-test.mjs`, seguindo o runner isolado já existente no repositório. O arquivo passou em `node --check`. Requer `FOOD_DB_TEST_RUNTIME` com `embedded-postgres` e `pg`, cria PostgreSQL 17 temporário restrito ao loopback e nunca aceita URL de banco remoto. Os cenários incluem duas conexões disputando atribuição, callback automático atrasado, repetição de mensagem simultânea, revisão alterada durante publicação e orientação tornada interna durante a resposta. **Não foi executado localmente por ausência desse runtime configurado.** A execução em CI deverá ser registrada separadamente.

Risco material reportado nesta segunda revisão: na falha do provedor, um callback antigo não deve mudar para fila humana uma sessão que o lojista já retomou ou encerrou enquanto a chamada estava em andamento. A transição de fallback precisa conferir a revisão da sessão, assim como a resposta automática. Também é útil testar duas requisições simultâneas com o mesmo UUID antes de concluir a primeira chamada ao modelo; mensagens não duplicam no SQL, mas sem coordenação podem ocorrer duas consultas ao Gemini e resposta de conflito no retry.

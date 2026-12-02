# Atendimento VendeWeb — diagnóstico e entrega incremental

## Base verificada

Inspeção em 02/12/2026. Fonte: main `07921f6a7d52ffd8d6d2220a3fe7aaafe303ec2e`, após PR302 e PR303. Cópia separada; trabalhos anteriores preservados. Projeto Supabase ativo: `elttryavkeartoxgdgse`, compartilhado com FloriWeb, usando somente namespace food.

| Recurso anterior | Evidência | Estado confirmado |
|---|---|---|
| Conversa por pedido | PR181/204, consolidada PR301; tabelas/RPCs remotas e função food-order-conversation ativa v1 | Existe. Exige link privado emitido pela loja; não é chat de pré-venda ou caixa unificada |
| Gemini do lojista | PR232/235/236/237/250; food-store-ai ativa v26; food-gemini-diagnostic ativa v26 | Existe, API Interactions no servidor, chave fora do navegador, histórico recente limitado. Histórico PR236 registra sucesso informado pelo usuário; isso não equivale a nova validação real nesta entrega |
| Histórico IA | food_ai_conversations/messages/history_policy no banco | Privado de lojista/usuário; não deve ser reutilizado como identidade ou histórico público de cliente |
| Conhecimento de atendimento | Inventário código/banco | Não encontrado. Nova estrutura separada, rascunhos com revisão |
| Venda comum | CartContext, Checkout({embedded}), food-public-checkout | Reutilizados sem duplicar criação de pedido. PostgreSQL revalida preço/opções/estoque/taxas/horário |
| Fitness, eventos/locações, impressão 3D | Catálogos e endpoints próprios | Não foram convertidos em venda comum pelo chat; preservar ofertas, reservas e orçamentos próprios |

Consultas remotas desta entrega foram somente leitura. Logs das últimas 24h mostraram chamadas à conversa de pedidos, mas não ao assistente/diagnóstico Gemini. Ausência no período não prova falha ou ausência da chave. Segredos e mensagens reais não foram lidos.

## Etapas e decisões

1. **Pré-venda e atendimento humano:** sessões privadas antes do pedido, histórico, caixa de entrada, não lidas por atendente, assumir/devolver/encerrar; atendimento humano impede persistência de respostas automáticas atrasadas.
2. **Conhecimento revisado:** orientações em texto, público/interno, rascunho/publicado. Editar despublica e exige nova revisão; publicar confere a versão mostrada. Uma conversa nunca altera regras automaticamente. Não há upload de PDF/documentos nesta etapa.
3. **Venda com recursos existentes:** carrinho real e checkout canônico dentro do chat para catálogo comum. IA não cria pedidos; confirmação acontece no botão final do checkout e mantém sua idempotência/Turnstile. Escolha de produto/opções ainda usa catálogo; a IA não monta o carrinho por linguagem natural nesta etapa.
4. **Acompanhamento protegido:** cliente informa o link privado de conversa do pedido em campo próprio. Só o hash é enviado ao banco; valida loja, revogação e expiração antes de vincular. Retorna número, status, pagamento, total e data agendada do pedido real. Nome/telefone não autorizam consulta. Pedido recém-criado não se vincula automaticamente sem essa credencial.

Classificação: core, independente de segmento. Sem WhatsApp, mudança no Mercado Pago, novos serviços pagos ou migração das conversas legadas.

## Contratos e segurança

- Função `food-customer-support` aceita ações fechadas; identidade staff vem de Auth verificada no servidor e MFA exigido quando aplicável. RPC revalida vínculo ativo owner/admin/manager e loja online. Sem acesso para profissional clínico/funcionário só por ser autenticado.
- Tabelas privadas com RLS e sem grants para anon/authenticated. RPC apenas service_role, search_path vazio, FKs compostas de loja/pedido/sessão. API pública não aceita ação assistant.
- Credencial de conversa: 32 bytes aleatórios, sessionStorage por loja, nunca URL, telemetria ou Gemini. Expira em 30 dias. Reiniciar cria outra conversa e não recupera automaticamente a anterior. Isso identifica posse de acesso à conversa, não identidade civil nem acesso a pedidos.
- Mensagens idempotentes por sessão/remetente/request_id; conflito se texto mudar na mesma tentativa. Bloqueio transacional e revisão invalidam automação após takeover ou outra mensagem. Resposta pendente pode ser repetida após perda de resposta; resposta já persistida não é duplicada.
- Gemini só classifica intenção e IDs permitidos. Texto livre gerado pelo modelo nunca é exibido. Catálogo usa projeção pública da vitrine; preço base e limites da consulta são explícitos. Dados comerciais não disponíveis levam ao catálogo/humano.
- Conhecimento público é revalidado e bloqueado para leitura na transação de persistência da resposta; versão/visibilidade/publicação devem continuar válidas. Mudanças posteriores não apagam mensagens já enviadas.
- Contexto enviado ao Gemini: até seis mensagens recentes, cada uma truncada a 300 caracteres, até 1200 caracteres de resumo extrativo e títulos/IDs das orientações (sem conteúdo interno); até 60 nomes/IDs do catálogo. Não envia histórico inteiro, credenciais, pedidos ou documentos internos.
- Limites existentes reutilizados: 40 requisições/minuto por hash da loja/identidade (staff ou hash da credencial); abertura usa hash da loja/IP e limite global. Também 40 envios/minuto por loja e global; 20 mensagens de cliente/minuto/sessão, máximo 2000 mensagens/sessão, 100 conversas recentes na caixa. Polling 8 segundos somente visível e sem sobrepor envio. Sem streaming ou push novo.
- Resumo = até seis falas recentes do cliente, 200 caracteres cada; não é memória integral nem orientação oficial. Histórico exibe até 100 mensagens recentes por vez, persistidas até 2000; paginação e retenção automática são continuidade pendente.

## Gemini: funcionamento, custo e limites

Reusa `GEMINI_API_KEY`, `GEMINI_MODEL` (mesmo fallback `gemini-3.5-flash-lite` da integração anterior), Interactions v1beta, Api-Revision 2026-05-20, store:false. Timeout de 15 segundos, resposta limitada a 300 tokens, sem retry automático ao provedor. Falha mantém mensagem e encaminha à loja com orientação; nenhum pedido é criado por essa função.

Chamada real, cota restante, tier e custo da conta Google não foram comprovados nesta rodada. A existência de free tier não garante que a conta/modelo configurados sejam gratuitos ou tenham capacidade. Consulta pública ampliará o consumo da chave existente; os limites de requisição não são teto monetário. Não foi contratado serviço nem ativada cobrança. Antes de liberar, testar o diagnóstico Master com sessão MFA e conferir quotas/orçamento no projeto Google da chave existente. Fontes e comparação de reaproveitamento em ATENDIMENTO_PESQUISA_20261202.md.

## Como conferir e liberar

Frontend opt-in `VITE_CUSTOMER_SUPPORT_ENABLED=true`; backend opt-in `CUSTOMER_SUPPORT_ENABLED=true`. Em desenvolvimento/homologação, adicionar origem exata em `CUSTOMER_SUPPORT_ALLOWED_ORIGINS`. Nunca usar `*` nem expor secret no frontend.

Com frontend habilitado: página da loja → **Conversar**. Gestão autorizada → **Atendimento** (`/admin/atendimento`). A aba **Conhecimento da loja** permite salvar rascunho, editar e publicar após revisão.

SQL está em `supabase/patches/customer_support_v1.sql`, ainda não aplicado ao remoto. CLI Supabase não disponível neste executor; arquivo é revisão SQL, não migration já gerada. Para release, gerar migration com CLI a partir deste SQL revisado, comparar esquema remoto e aplicar somente esta mudança aditiva. Não executar db push histórico. Publicar função e habilitar flags coordenadamente depois da validação. Rollback funcional: flags false; nenhum dado pré-existente é removido. Para remover schema novo, revogar função e excluir somente tabelas food_support_* em ordem de dependência após preservar dados; não desfazer estruturas de conversa legada.

## Matriz de aceite e validação

Em atualização durante a execução. Diferenciar implementado, testado com simulação e validado real. Não há evidência de cobertura operacional de todas as lojas.

Validação local executada: 13 testes de suporte (handler, adaptador Gemini simulado e PGlite) aprovados. O bloco de regressão anterior aprovou 17 testes de chat/diagnóstico/suporte, 20 verificações de disponibilidade/carrinho, 122 do fluxo crítico, regras de segmentos e segurança/CSV. Contexto e links privados acidentais são mascarados antes do provedor; teste específico comprova.

Typecheck e navegador foram tentados e bloqueados por dependências já declaradas, ausentes no executor (Radix Dialog/Collapsible, Fabric, Motion, TanStack, React PDF e outras). npm ci offline falhou ENOTCACHED em yoga-layout. Quatro cenários Playwright preparados: cliente em 390/1366px com repetição de envio e checkout, caixa/assumir/devolver/conhecimento em 390px e consulta por link privado. Nenhum desses cenários de navegador foi aprovado localmente. CI própria instala dependências completas e executa testes, compilação, concorrência PostgreSQL17 e navegador; registrar resultados após execução. Nada foi habilitado em produção.

| Critério | Implementação desta etapa | Limite para aceite completo |
|---|---|---|
| 1. Respostas corretas | Projeção pública, IDs permitidos e templates do servidor | Chamada real Gemini e catálogo de cada ramo especializado |
| 2. Resumo e confirmação | Carrinho atual + Checkout embedded | Montagem de carrinho por linguagem natural ainda não implementada |
| 3. Pedido no fluxo normal | Mesmo Checkout/food-public-checkout | Validar compra real controlada com Turnstile e estoque no ambiente alvo |
| 4. Acompanhamento privado | Vínculo por capability do chat de pedido, status do banco | Cliente precisa de link emitido pela loja; não há vínculo automático após checkout |
| 5. Tomada humana | Estado responsável + revisão transacional | Validar duas sessões reais concorrentes |
| 6. Contexto e retomada | Histórico + resumo extrativo recente | Paginação, resumo cumulativo e retomada em outro aparelho pendentes |
| 7. Isolamento | Token por loja, grants privados, RPC/FKs | Testes de banco isolado; não testes em todas lojas reais |
| 8. Conhecimento | Público/interno, rascunho, revisão com versão | Importação e leitura de documentos ainda não implementadas |
| 9. Desktop/mobile | Dialog e inbox responsivos | Registrar cenários de navegador executados |
| 10. Falhas/repetição | UUID estável, revision guard, fila humana | Homologação do provedor e testes reais de infraestrutura |

Nenhuma ação exigida do usuário para continuar a preparação e testes locais/CI. Para uma validação real posterior, será necessária sessão Master com MFA para diagnóstico e conta de loja para conferir conversa/pedido controlado. Não enviar senha/token por chat.

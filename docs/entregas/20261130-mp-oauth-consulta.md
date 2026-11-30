# Consulta OAuth separada — piloto DuoForma

Preparação de diagnóstico para comparar duas credenciais da conta de teste 3835760583 na mesma aplicação, por consulta à order fixa ORDTST01M8BYCYVXZ26HMZVM24B0C8ZD. O diagnóstico troca o código OAuth, verifica via `/users/me` a identidade exata e a conta brasileira de teste, e consulta a order com cada credencial. Não cria pagamentos nem confirma pedidos.

O estado e o verificador PKCE cifrado ficam em tabela `food_mp_diagnostic_oauth_states`, com acesso restrito ao serviço, vínculo ator/loja, expiração e consumo atômico. Os tokens OAuth existem apenas em memória. O slot, a geração e os estados da conexão normal não são alterados pelo diagnóstico. O callback diagnóstico não é encaminhado ao fluxo normal. A conta autenticada no consentimento ainda deve ser conferida pelo operador; uma conta diferente é rejeitada após a troca, antes da consulta.

São conferidos vendedor, aplicação, ID fixo, país, valor e método da order. Campos ausentes ou divergentes deixam a consulta inconclusiva. `live_mode` não é usado para confirmar pagamento nessa consulta: ela não altera nenhum pedido nem modifica as proteções da reconciliação existente. A leitura bem-sucedida não prova que o mesmo token consegue criar um pagamento aprovado.

Validação local executada: 21 testes de diagnóstico, autorização e leitura; typecheck; teste PostgreSQL 17 com dois clientes independentes, verificando espera por lock e consumo único do estado. A validação da consulta real e do consentimento no navegador permanece pendente.

Para publicação: revisar a migration e comparar a função OAuth publicada com o código antes do deploy. Aplicar a migration e atualizar a função antes de ativar a interface. Flags desligadas por padrão: `MP_TEST_OAUTH_DIAGNOSTIC_ENABLED` no backend e `VITE_MERCADO_PAGO_OAUTH_DIAGNOSTIC_UI` no build frontend. Usam-se os segredos existentes da aplicação e a credencial direta de comparação; não copiar valores para chat, logs ou Git. Não revogar grants do provedor como limpeza do diagnóstico.

Comandos de verificação:

```sh
node --test scripts/mercadopago-diagnostic-read-test.mjs scripts/mercadopago-diagnostic-oauth-test.mjs scripts/mercadopago-diagnostic-oauth-db-test.mjs scripts/mercadopago-oauth-handler-test.mjs
npm run typecheck
FOOD_DB_TEST_RUNTIME=/caminho/runtime-local node scripts/mercadopago-diagnostic-oauth-postgres-test.mjs
```

O último comando usa o padrão existente do projeto: runtime externo com `embedded-postgres@17.9.0-beta.17` e `pg@8.16.3`, banco local efêmero limitado a loopback, sem aceitar URL remota.

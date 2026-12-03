# Mercado Pago – diagnóstico comparativo Payments API

Após a recusa real `invalid_users_involved` de 02/12, o piloto continua sem confirmação comercial. Em 03/12, a leitura do banco confirmou 8 recusas isoladas, 18 pendências, nenhum registro no ledger e a flag comercial desativada. O OAuth implantado ainda é v46 e a RPC diagnóstica de 30/11 não está presente.

A documentação oficial de [migração Payments → Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/resources/migrate-payments-to-orders) alerta sobre diferenças em marketplace; a [integração marketplace](https://www.mercadopago.com.br/developers/pt/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace) usa OAuth por vendedor. Isso não comprova que a API Orders seja a causa das recusas.

O novo botão administrativo compara Pix via Payments com o mesmo vendedor OAuth e comprador configurado. Usa reserva existente, namespace de idempotência separado, verifica identidade de teste antes de POST e consulta o mesmo pagamento por GET; exige ambiente de teste, identidade do recebedor, valor, moeda, método e referência. Não retorna QR nem altera pedido, estoque ou ledger. Não ativa pagamentos reais. Não é fallback automático nem substituição de Orders, evitando duplicidade.

Validação local: 80 testes de contrato e regressão sintéticos aprovados, incluindo cinco cenários novos. Teste real depende de sessão autenticada da DuoForma (agora ambiente Windows indisponível). Se aprovado, a Payments API pode ser considerada para implementação comercial separada com webhooks e isolamento por loja. Se recusado, comparar as evidências do provedor e revisar aplicação/participantes antes de qualquer liberação.

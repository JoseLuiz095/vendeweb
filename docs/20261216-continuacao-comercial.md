# Continuidade comercial — 16/12/2026

Classificação: shared_future (Central Comercial), core (menu, consistência de dados e painel).

## Entrega deste ciclo
- Recupera o diff interrompido: visibilidade de menus e regras de automação sincronizadas pelo payload comercial, sem migration nova.
- Corrige colisão case-insensitive entre FitnessContentStudio.tsx e o modelo TypeScript.
- Busca explícita de clientes existentes da loja (CRM comercial, pedidos, O.S., crediário, orçamentos e agenda). Não funde cadastros por nome/telefone e não cria um cadastro canônico no banco.
- Parcelas em centavos inteiros; vencimentos limitados ao fim do mês; saldo financiado positivo.
- Fila comercial no dashboard apenas quando a política de atalhos permite acesso; links diretos para as respectivas abas.
- Reinicializa formulários comerciais ao trocar de loja; evita aplicar resposta assíncrona de uma loja anterior ao hook.

## Próximo incremento: recebimento e estoque transacionais
Não usar duas gravações independentes no navegador para alterar O.S./crediário e lançar receita. O payload comercial ainda usa persistência assíncrona e revisão otimista. A versão de fallback v1 não tem controle de revisão. A implantação deve reconciliar as migrations 20261215190000 e 20261216080000 primeiro.

Proposta de contrato:
1. RPC namespaced food_*, com autorização pela associação ativa e loja selecionada, lock compartilhado com a suíte comercial e validação do identificador de origem. Lançamento financeiro e atualização da origem na mesma transação; identificador único (loja, tipo, origem, parcela) e resultado idempotente. Não lançar históricos como novos pagamentos automaticamente.
2. Separar explicitamente status da O.S. de pagamento. Solicitar método, valor e confirmação; permitir entrega a pagar. Crediário: distinguir entrada, parcela, estorno e pagamento parcial (caso adotado). Conferir se já existe lançamento pendente de orçamento convertido para não duplicar receita.
3. O.S.: movimentação física vinculada a produto, local e item. Reservar ao aprovar e consumir uma vez; cancelar libera reserva ou estorna saída segundo o estado. Usar os guardas/ledger de estoque existentes; não alterar estoque diretamente no frontend. Tratar produto sem rastreamento e loja multiestoque.
4. Testar em PostgreSQL/PGlite: concorrência, repetição da requisição, falha intermediária, tenant diferente, papel sem autorização, estoque insuficiente, reversão e origem legada. Testar interface em homologação e comparar financeiro, caixa e razão de estoque.
5. Antes da expansão de ramos, mapear as capacidades por segmento e reduzir o payload com tabelas relacionais e paginação. Nunca apagar arquivos históricos para evitar o limite de 2 MB.

Nenhuma migration foi aplicada nem dado de produção alterado neste ciclo.

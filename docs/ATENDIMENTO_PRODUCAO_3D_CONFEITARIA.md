# Atendimento: produção 3D e confeitaria

- **Oficina → Produção:** confira o aviso em cada trabalho antes de iniciar. As linhas do mesmo insumo são somadas na unidade do estoque. “Conferir saldo para toda a fila” compara todos os lotes ativos, inclusive os ocultos pelos filtros. A previsão não reserva nem movimenta estoque; o registro de consumo continua sendo o fluxo existente.
- **Histórico 3D:** confira as peças produzidas, a diferença para a quantidade planejada e o custo de material por peça produzida, quando houver custo registrado. Energia, mão de obra e margem real não estão incluídas nesse indicador.
- **Hoje → Produção e entregas → Compras da produção:** selecione datas, inclua atrasados se necessário e escolha quantidade pedida ou lotes inteiros. Confira sobras, fichas incompletas, ingredientes e embalagens antes de gerar o rascunho. Não é uma ordem de compra nem altera estoque. O saldo de insumos é central; estoques de retirada permanecem separados.

Referências de comportamento (sem reutilização de código): [Spoolman, conferência de material](https://github.com/Donkie/Spoolman/issues/37) e [CakeBoss, receitas e compras](https://cakeboss.com/features/).

Comercial e cadastro: sem alteração de oferta, preço ou plano. Master: sem alteração de permissões, métricas ou módulos. Nenhuma nova rota, tabela, RPC ou dependência.

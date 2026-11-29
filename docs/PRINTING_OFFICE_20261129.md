# Oficina de impressão 3D — reformulação da operação

## Escopo desta entrega

A PR anterior deixou a operação dentro de Eventos e módulos. Esta entrega altera os pontos de entrada reais do profissional: menu, início, catálogo, pedidos, materiais, financeiro, projetos, precificação e fila de impressão.

| Área | Comportamento novo |
| --- | --- |
| Menu principal | Grupos Sua oficina, Materiais e resultado, Vendas, Loja e conta. Atalhos móveis para Oficina, Pedidos, Produção, Materiais e Menu. |
| Início /admin | Mesa de trabalho com projetos aguardando resposta, lotes ativos, pedidos prontos e próximos passos. Recebido hoje vem dos indicadores existentes do servidor. |
| Catálogo /admin/produtos | Grade com fotos, categoria, situação, disponibilidade e prazo. Edição rápida de preço e publicação; ficha completa continua disponível. |
| Pedidos /admin/pedidos | Quadro de novos/confirmados, produção, prontos/entrega e histórico. Busca, filtro de pagamento, cadastro de pedido e edição dos detalhes. Recebimento manual exige conferência separada. |
| Orçamentos | Área própria de projetos com cartões, anexos recolhidos e revisão em painel lateral. Reutiliza o cálculo, importação Bambu e a aprovação do servidor. |
| Produção | Quadro por etapa com preparação, início, resultado, consumo, histórico, correção e repetição. Falhas ficam visíveis na fila ativa. |
| Materiais /admin/estoque | Cartões de filamento/material, custo médio, mínimo e demanda da fila. Cadastro, compras e recebimento. Locais, ajustes e movimentações detalhados permanecem no acesso avançado. |
| Precificação | Calculadora própria com os padrões da loja, custos por unidade e ligação com os projetos. |
| Financeiro /admin/financeiro | Referência mensal, entradas/saídas realizadas, resultado de caixa e contas pendentes. Registro de despesa/outra entrada, quitação e ledger pesquisável. Documentos e análise detalhada preservados no acesso avançado. |

## Regras preservadas

- A experiência nova exige perfil printing3d e função owner/admin/manager. Demais ramos e acesso limitado continuam nos componentes anteriores.
- Planos continuam controlando Financeiro e Analytics. O módulo custom continua controlando projetos, materiais e produção.
- Pedidos, confirmação de pagamento, cadastro de materiais, lançamentos e comandos de produção usam os serviços existentes e sua autorização no servidor.
- Andamento de pedido não confirma pagamento. Iniciar um lote não dá baixa em filamento. Consumo é confirmado separadamente.
- Dados e rascunhos são remontados por loja e seção. Consultas com falha não são apresentadas como saldo financeiro zero.
- Não foram criadas tabelas, migrations, integrações pagas ou alterações de RLS.
- A IA continua como assistência de briefing; geração de arquivo 3D, orçamento automático e integração Mercado Pago dos personalizados não foram concluídos por uma alteração de interface.

## Validação local

- Typecheck focado da oficina, layout e componentes dependentes aprovado.
- Build Vite da prévia com o menu real e componentes reais aprovado. Apenas contextos e dados são fixtures locais; o bundle não importa os mocks em produção.
- Testes de domínio: referência mensal, caixa realizado/pendente/cancelado, classificação de andamento e exclusão de uso próprio/repetição da receita estimada.
- Navegador conectado: navegação pelo menu, alteração de andamento mantendo pagamento pendente, confirmação manual com conferência, despesa fictícia atualizando o caixa, alteração de publicação, revisão de projeto em painel lateral e fluxo de preparação.
- Conferência a 390px nas áreas de projetos, pedidos, produção, materiais, início e financeiro, sem transbordamento horizontal nas medições feitas.
- A validação visual usou dados fictícios; não comprova pagamento real, lançamento no banco remoto ou impressão física.
- Typecheck global local limitado pela ausência do pacote Fabric no cache desta máquina. A alteração desta entrega foi verificada separadamente; CI deve rodar a checagem global.

## Continuidade

Conferir a CI e a prévia antes de publicar. Esta branch remodela a experiência operacional; integrações ainda pendentes estão no registro anterior PRINTING3D_REMODEL_20261129.md. O código da oficina é shared_future, com seleção explícita do ramo. Evitar reaplicar as migrations existentes.

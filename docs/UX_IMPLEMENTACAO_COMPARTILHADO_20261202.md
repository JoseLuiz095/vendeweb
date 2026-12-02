# Simplicidade nas rotinas compartilhadas — 02/12/2026

Base revisada: `a6ad4798504cf0a1fb792c9fd6455293258c4501`. Classificação: apresentação compartilhada (`shared_future`); regras e dados dos ramos permanecem nos contratos existentes.

| Achado | Mudança | Verificação focal | Pendência |
|---|---|---|---|
| UX-S01 | Produtos, quantidades e observações aparecem ao abrir o pedido. A auditoria de estoque permanece opcional; removida a segunda abertura de detalhes. | Spec de pedido em 390/1366 px verifica itens, instrução, entrada/saída da edição e ausência de comando de negócio. | Executar Playwright; observar pedido longo e leitor de tela. |
| UX-S04 | Atalhos de configurações têm alvo mínimo de 44 px, texto maior e quebra em colunas no celular. Busca contextual preservada. | Spec mede alvos e limites horizontais, depois acessa Pix pelo índice. | Executar em browser e conferir zoom 200%. |
| UX-S05 | O formulário mantém uma tela e separa Descrição e divulgação, Prazo e regras de encomenda e Opções do produto. Campos permanecem montados ao recolher. | Spec altera descrição/preparo, recolhe grupo com valor inválido e exige reabertura pelo mecanismo de validação existente. | Executar Playwright; regras de opção continuam exigindo regressão funcional existente. |
| UX-S06 | Explicação e exemplos de opções deixam de mostrar Bacon/Cebola fora da alimentação; floricultura e 3D recebem exemplos próprios. | Leitura do diff e parse TSX; presets existentes preservados. | Conferir vocabulário com cada ramo durante homologação. |
| UX-S07 | Cozinha passa a ser uma visão explícita nas filas quando KDS está habilitado. Evita quadro duplicado junto da listagem geral, mantém demais filas e oferece Ver pedido em cada cartão. URL preserva a visão ao atualizar/compartilhar. Desativação do KDS retira a visão inválida. | Spec abre Cozinha, verifica foco na fila, consulta o pedido e retorna a Todos. | Executar Playwright; regressão dos status, recebimento e seleção em lote permanece necessária. Não foi introduzida preferência persistente no armazenamento. |
| UX-S08 | Compra de material explica estoque + despesa; Outro gasto explica que não movimenta estoque. Outro recebimento manual também é identificado. | Spec alterna as intenções sem produzir escrita e confere explicação do gasto. | Executar Playwright e manter testes financeiros existentes. |
| UX-S09 | O resumo do histórico operacional informa visivelmente que usa os pedidos carregados e não o período superior. | Spec confere o escopo enquanto o painel ainda está recolhido. | Executar Playwright; nenhum número ou consulta foi alterado. |
| UX-S14 | Renovação do plano atual tem ação direta antes da comparação comercial; comparativo fica recolhido e cobrança gerada recebe foco. Isenção e cortesia preservam seus bloqueios. | Spec confere renovação visível/comparação recolhida e abertura sem gerar cobrança. | Executar Playwright e fluxos de renovação, trial e acordo isento existentes. |
| UX-S15 | Dentro das ferramentas avançadas de insumos, contagem e ficha técnica são painéis progressivos. Atalho de conferência abre o painel correto; campos e rascunhos continuam montados ao recolher. Estoque simples foi preservado. Vocabulário genérico substitui exemplo fixo de pipoca. | Spec altera uma contagem, recolhe/reabre e verifica rascunho; abre ficha e encontra Salvar. | Executar Playwright e regressão de conferência/compra/ficha/estorno. |

## Arquivos e limites

- Estilo novo `src/pages/admin/ux-task-clarity.css` é importado somente pelas páginas envolvidas.
- Detalhes de pedido e atalhos de configurações usam seus estilos existentes.
- Não foram alterados serviços, SQL, preços calculados, payloads, permissões, autenticação, operações financeiras ou baixas de estoque.
- Uma renovação solicitada reutiliza `generate()` e a mesma criação de cobrança manual existente. A apresentação não confirma pagamento.
- Recolher ficha ou contagem mantém os elementos montados; o descarte ao sair das ferramentas avançadas continua com a confirmação existente.

## Evidências executadas nesta frente

- Parse TypeScript/TSX dos sete componentes alterados: nenhuma falha de sintaxe encontrada.
- `git diff --check` dos arquivos desta frente: aprovado.
- Os testes `qa/tests/modules/ux-shared-clarity.spec.ts` foram escritos com dados fictícios e `mockBackend`. Não foram executados nesta frente enquanto dependências eram preparadas pelo responsável pela integração.

O resultado do TypeScript completo, build, testes Playwright e regressões deve ser anexado pela integração após execução. Parse de sintaxe não equivale a typecheck ou validação visual.

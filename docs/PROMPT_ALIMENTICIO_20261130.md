# Prompt para a frente alimentícia

Continue a tarefa desta conversa focando o ramo alimentício do VendeWeb, incluindo alimentação e confeitaria. Incorpore este direcionamento aos requisitos já combinados aqui, sem apagar decisões anteriores nem presumir que as melhorias já existem.

Use ORCHESTRATOR PRO e Trabalho Claro e Entrega Verificável. Confira o código e o estado remoto antes de alterar. Faça perguntas apenas sobre decisões que mudem o resultado; resolva escolhas pequenas com bom senso.

Objetivo
Remodelar a rotina do profissional e padronizar o front-end do alimentício, com a profundidade da reformulação da oficina 3D aprovada na PR #285, mantendo a identidade do VendeWeb e da loja. A entrega precisa melhorar as telas e os caminhos reais de uso, no computador e no celular.

Reaproveitamento
Pesquise sistemas e ferramentas prontos no GitHub. Registre projeto, licença, trecho ou componente aproveitado e adaptações. Avalie Radix UI, TanStack Table, React Hook Form, Storybook e react-to-print conforme a necessidade real; não instale todos por obrigação. Adminium Point of Sale e URY podem ajudar a estudar balcão e cozinha; verifique a licença antes de incorporar código. Preserve serviços, estoque, fichas técnicas, rotas e financeiro já existentes.

Frentes de melhoria
1. Hoje: pedidos próximos e atrasados, pagamentos a conferir, retiradas, entregas e reposições, com ações diretas.
2. Pedidos: separar claramente andamento, pagamento e entrega; filtros úteis; edição e registro rápidos; pontos de retirada e estoque de saída compreensíveis.
3. Produção: avaliar e implementar a lista consolidada do que preparar por dia ou período, agrupando produto, sabor, tamanho e quantidade, com rastreio dos pedidos de origem e impressão para a bancada.
4. Cardápio: grade com fotos, busca, categorias, disponibilidade, preços e edição rápida; simplificar o cadastro mantendo acesso aos detalhes.
5. Estoque e insumos: distinguir físico, reservado e disponível; tornar fichas técnicas, rendimento, perdas, compras e reposição fáceis de usar; não duplicar a baixa já existente.
6. Caixa: recebimentos, despesas, contas pendentes e fechamento diário; diferenciar resultado de caixa e estimativas de lucro.
7. Organização e impressos: reunir os recursos existentes de retirada, rotas, QR Codes, listas de separação e materiais de balcão. Preservar e melhorar os requisitos de imagens reais, modelos e edição móvel já combinados nesta conversa.
8. Vitrine e finalização: conferir a continuidade com o fluxo de compra já aprovado e corrigir problemas observados; preservar as regras do Pix presencial e as opções de pagamento existentes.

Padrão visual
Mesma hierarquia de títulos, busca, filtros, ação principal, campos, mensagens e estados. Edição rápida em painel lateral quando ajudar. No celular: botões com nomes, alvos confortáveis ao toque, campos legíveis, filtros organizados, sem controles sobrepostos ou rolagem horizontal. Cores devem acompanhar textos explicativos.

Divisão com a outra frente
A outra conversa cuida dos demais ramos, da prévia STL e de componentes compartilhados em src/workbench/. Consulte a PR dessa frente e o contrato em docs/WORKBENCH_20261130.md antes de duplicar componentes. Os componentes previstos são RoutineWorkspace e WorkbenchDialog, com CSS restrito às classes vw-*. Esta conversa é responsável pela experiência de alimentação e confeitaria. Prefira arquivos próprios em src/food/ e estilos com escopo explícito. Se precisar alterar App.tsx, AdminLayout.tsx, estilos globais, dependências ou os componentes compartilhados, registre a dependência e revise o diff remoto para evitar sobrescrever a outra frente. Não transplante regras alimentícias para outros ramos.

Verificação e entrega
Classifique as mudanças como food ou shared_future. Preserve isolamento por loja, permissões, planos, estoque, preços e pagamentos do servidor. Não aplique migrations, RLS ou funções sem revisar o diff e o histórico do ambiente.

Valide as telas reais em 320, 390, 768 e 1366px. Teste pedido agendado, estoque por ponto, pagamento pendente, confirmação manual e automática quando disponível, retirada, entrega, cancelamento e produção sem baixa duplicada. Use dados fictícios; diferencie testes locais de transações reais.

Entregue implementação, prévia e PR para revisão. Informe o que mudou, as referências reutilizadas, o que foi testado, o que ficou pendente e o que depende de mim. Mantenha um registro de continuidade e não publique em produção sem autorização específica.


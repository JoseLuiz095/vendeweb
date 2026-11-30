# Auditoria da adequação por ramo — 30/11/2026

## Conclusão de escopo
A PR #285 remodelou a operação de impressão 3D com destinos próprios para catálogo, pedidos, materiais, projetos, produção, custos e caixa.
A PR #286 reutiliza parte dessa base para organizar as ferramentas dos outros ramos e extrair um painel lateral compartilhado. Não representa uma remodelação integral das páginas internas de todos os segmentos.

| Ramo | Aplicação na PR #286 | Limite confirmado |
| --- | --- | --- |
| Alimentação e confeitaria | Experiência anterior preservada; regressão de entrada coberta na suíte de rotinas | Remodelação entregue à outra conversa. Sem PR alimentícia identificada na consulta desta auditoria. |
| Comércio geral | Ferramentas, busca, categorias e fixados por loja; entrada no catálogo existente | Catálogo, pedidos e financeiro não foram substituídos pelas telas próprias da oficina 3D. |
| Serviços | Ferramentas com agenda, clientes e acompanhamentos conforme módulos; entrada na agenda existente | Formulários e fluxo interno de atendimento permanecem os existentes. |
| Locações | Organização de ferramentas e acesso direto a reservas/equipamentos com permissão e módulo | Operação interna de reserva, saída, devolução e manutenção é a já existente, validada pela regressão de locações. |
| Personal, Fitness e nutrição | Base de atalhos recebe os mesmos componentes e respeita módulos | Não atesta equivalência funcional com a oficina. A PR #287 trata separadamente uma reformulação de Fitness e precisa de validação própria. |
| Impressão 3D | Painel lateral compartilhado e prévia local de STL somados à oficina da PR #285 | Prévia não fatia, gera arquivo, calcula gramas ou confirma pagamentos. |

## Evidência e cenários acrescentados
A suíte original de rotinas verifica os onze segmentos, mas isso isoladamente comprova as entradas e permissões, não todos os processos de cada negócio.
Foram acrescentados testes com navegação real a partir dos novos atalhos:
- Comércio: catálogo e abertura/cancelamento do ajuste de preço/disponibilidade.
- Serviços: agenda correta e formulário de início/término, sem comandos de gravação.
- Locações: operação de equipamentos e consulta de período, com bloqueio do atalho sem módulo ou perfil de gestão.
- Os três caminhos são conferidos em 320, 390, 768 e 1366px, incluindo largura do documento e erros de JavaScript.
- Preferência antiga para ferramenta não autorizada é semeada no navegador e deve desaparecer da lista visível.
Os resultados devem ser conferidos na CI da revisão correspondente. São dados fictícios e não comprovam transações no banco de produção, pagamentos ou operação física.

## Reaproveitamento efetivo
- Three.js / STLLoader / OrbitControls, biblioteca MIT já instalada: prévia STL, navegação 3D e dimensões.
- VendeWeb: componentes de foco/acessibilidade, contexto da loja, permissões, serviços, catálogo, agenda, reservas e testes existentes.
- WorkbenchDialog foi extraído do PrintingDialog e adotado na oficina; RoutineWorkspace aplica o padrão de ferramentas por ramo.
- Radix UI, TanStack Table, React Hook Form, Storybook, react-to-print e dnd-kit foram pesquisados, não instalados ou declarados como integrados nesta PR.
- Adminium Point of Sale e URY foram referências de análise. Não foi copiado código desses sistemas. Não há migração de framework, banco ou integrações nesta validação.

## Limite da validação e continuidade
O navegador conectado não estava acessível nesta sessão; a validação de interação ocorre nos testes automatizados da CI. O sucesso desses testes não substitui a revisão visual do lojista.

Para alcançar a mesma profundidade de remodelação da oficina 3D, comércio, serviços e locações ainda precisam da revisão integral de seus menus e páginas internas, com critérios próprios de cada atividade. Não confundir a aprovação da base compartilhada com essa entrega maior. Preservar a frente alimentícia e a PR #287 durante a continuidade.

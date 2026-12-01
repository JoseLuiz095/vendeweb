# Navegação por ramo — 01/12/2026

Classificação: apresentação compartilhada, com rótulos por segmento. Nenhuma regra financeira, permissão ou módulo é habilitado por esta alteração.

## Entrega
- Menu essencial com grupos secundários recolhidos, grupo ativo aberto e opção de menu completo.
- Busca por rótulo original, rótulo do ramo e grupo, ignorando acentos.
- Vocabulário para os 11 segmentos atuais; agenda, clientes e campanhas têm atalhos condicionados aos módulos existentes.
- Painéis de rotina mostram quatro tarefas inicialmente, com expansão, pesquisa e fixados preservados. Agenda/clientes são priorizados em serviços; pagamentos/preparo em vendas; reservas em locações.
- Campos e botões do menu com área de toque de 44px e foco visível.

## Referências estudadas
- Odoo POS: https://www.odoo.com/documentation/19.0/applications/sales/point_of_sale/preparation.html — operação por tarefa e estágio.
- Odoo Rental: https://www.odoo.com/documentation/18.0/applications/sales/rental.html — organização por reserva, retirada e devolução.
- wger: https://github.com/wger-project/wger — separação de treino e nutrição.
- ERPNext: https://docs.frappe.io/erpnext/appointment — agenda como acesso operacional.
Referências de fluxo, sem copiar código externo. Reutiliza React Router, Lucide e componentes já existentes; sem novas dependências.

## Verificação e limites
TypeScript aprovado. Testes Playwright para navegação nos 11 ramos incluídos com workflow específico. Testes móveis Playwright aprovados para os 11 ramos: dez na execução completa e impressão 3D em reexecução após corrigir o seletor para a barra própria da oficina. A revisão visual da prévia e a validação de produção permanecem pendentes.

Esta rodada atua na navegação compartilhada e painéis de rotina. Não redesenha todos os formulários internos; impressão 3D e Fitness preservam seus fluxos especializados. Busca filtra as seções gerais; os atalhos especializados de rotina continuam visíveis.

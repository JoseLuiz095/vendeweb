# Menu por pastas — 01/12/2026

## Implementado
- Remoção da busca e dos controles globais de expansão do menu do lojista.
- Integração real de @radix-ui/react-collapsible 1.2.1 (MIT), para teclado, ARIA e conteúdo recolhível.
- Ícones de pasta e hierarquia visual, animação breve com respeito a movimento reduzido.
- Tarefas diárias visíveis; catálogo, financeiro, recebimentos e configuração em pastas. Rótulos adaptados aos segmentos e filtros de plano/módulo preservados.
- Pasta da página atual abre ao navegar, inclusive subpáginas. Sem perda dos links existentes. Menus próprios de Fitness e impressão 3D preservados.

## Reaproveitamento
Radix Primitives: https://github.com/radix-ui/primitives — dependência MIT, licença mantida no pacote e em docs/third-party/radix-primitives-LICENSE.txt.
Referência visual avaliada: shadcn sidebar (https://github.com/shadcn-ui/ui). A integração usa o primitivo Radix, sem importar o sistema inteiro de estilos shadcn.

## Verificação
Testes móveis ajustados para 11 ramos, incluindo acionamento por teclado, fechar/reabrir pasta, remoção dos controles e pasta ativa após navegação. Registrar resultado na PR. Esta mudança trata o menu do lojista; busca dentro dos painéis e Admin Master seguem independentes.

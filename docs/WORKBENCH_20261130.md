# Rotinas multirramos e contrato de componentes

## Escopo e divisão
- shared_future: src/workbench, aplicado às ferramentas de varejo, floricultura, locações, serviços, personal, fitness, nutrição e criadores.
- Impressão 3D mantém a oficina da PR #285; seu painel lateral passa a consumir o componente compartilhado.
- food/confectionery preservam a experiência anterior e ficam na outra conversa. Nenhuma regra de negócio alimentícia foi alterada.
- Esta entrega não remodela todas as páginas internas dos outros ramos. Inicia a base reutilizável, a organização dos atalhos e a prévia STL.

## Contrato para a frente alimentícia
RoutineWorkspace recebe actions: {label, detail, to}[], storeId, storeName e segment. A lista deve vir previamente filtrada por permissões, plano e módulos. O componente não concede autorização nem consulta o banco.
WorkbenchDialog recebe title, close, busy?, error?, children e className?. O fechamento é bloqueado quando busy; foco, Escape, fundo inerte e restauração do foco reutilizam useModalAccessibility.
workbench.css usa apenas classes vw-*. Tokens locais: vw-action, vw-ink, vw-muted, vw-line, vw-surface, vw-radius. A cor de ação herda segment-primary quando disponível.
Evitar mudanças concorrentes em App.tsx, AdminLayout.tsx, estilos globais e package*. Esta frente não altera esses arquivos. Consumidores alimentícios devem ser introduzidos na outra frente.

## Implementação
- Busca sem acentos, categorias, cartões com ícone e texto, botões de fixar acessíveis.
- Fixados no navegador por loja/ramo, sem dados de cliente. Destinos não presentes nas ações permitidas nunca são exibidos.
- Locações ganha atalho direto a reservas/equipamentos somente com módulo e perfil de gestão.
- Componente compartilhado de painel lateral adotado de fato pela impressão 3D.
- STL: leitura local até 20 MiB / 250 mil triângulos; verificação estrutural e de coordenadas; prévia, zoom, restauração e dimensões. Unidade assumida deve ser conferida no Bambu Studio. Sem upload, alteração de preço, estoque ou pagamentos.
- Three.js, STLLoader e OrbitControls são reutilizados da dependência MIT já instalada. Visualizador carregado sob demanda; sem ciclo contínuo de renderização.
- 3MF e G-code permanecem no importador existente de metadados. A prévia geométrica desta entrega aceita STL.

## Pesquisa e reaproveitamento
- https://github.com/mrdoob/three.js — MIT: STLLoader e OrbitControls usados diretamente, sem novo motor ou dependência.
- https://github.com/radix-ui/primitives — MIT: candidato à evolução gradual dos controles; não instalado nesta entrega.
- https://github.com/TanStack/table — MIT: candidato para listas complexas; não instalado nesta entrega.
- https://github.com/react-hook-form/react-hook-form — MIT: candidato para formulários maiores; não instalado nesta entrega.
- https://github.com/storybookjs/storybook — MIT: candidato à documentação mais ampla. A prévia atual usa componentes reais e fixtures, sem serviço externo.
- https://github.com/Adminiumjs/point-of-sale e https://github.com/ury-erp/ury — AGPL-3.0 identificada; referências de fluxo, sem cópia de código.
- Nenhuma instalação de bibliotecas em lote, migração de framework ou alteração de backend.

## Validação e continuidade
- Testes de domínio: busca/categorias, preferências corrompidas, separação por loja, exclusão de destinos sem permissão, limites e coordenadas do STL.
- Typecheck focado em tsconfig.workbench.json; build da prévia em scripts/build-workbench-preview.mjs.
- CI específica: qa/workbench.config.ts (rotinas dos 11 segmentos e novos cenários) e qa/printing3d.config.ts (fluxos reais da oficina e STL sem gravações).
- Navegador conectado indisponível nesta sessão; validação interativa local não foi realizada. CI de navegador deve ser conferida antes da entrega.
- Próximo avanço: adotar os componentes nas páginas internas, com revisão por ramo. Bibliotecas propostas não equivalem a ferramentas já integradas.


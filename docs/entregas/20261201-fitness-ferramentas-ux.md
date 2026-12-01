# Fitness e ferramentas compartilhadas — 01/12/2026

## Escopo e estado

Autorização nesta conversa: implementar as recomendações do levantamento de ferramentas GitHub, preservando identidade, dados, papéis e particularidades dos ramos.
Base inspecionada: main f9f2fbb370eb8112cf327bd86976c67978d3f37b (PR299 já incorporava Radix Collapsible no menu; preservado). Nenhum PR aberto foi retornado no início. Branch: codex/fitness-ferramentas-ux-20261201.

## Entregas implementadas

- PDF.js existente: prévia privada do original nutricional, páginas, zoom, texto acessível, imagem original, download intacto, aceite e autoria preservados. Respostas antigas descartadas na troca de contexto. Worker oficial de compatibilidade compartilhado com a leitura financeira; Chromium140 expôs uma incompatibilidade concreta da distribuição moderna.
- React PDF: exportação local e sob demanda das fichas de treino já autorizadas; dias, séries, repetições, descanso, orientações, autoria existente e identificação de rascunho. Nenhuma transmissão a serviço de PDF.
- dnd-kit + React Hook Form: alça de reordenação com pointer/toque/teclado, botões subir/descer preservados, ordem e dias A–G mantidos, erros por campo e conservação dos dados em falha.
- Recharts: cargas, repetições e percepção dos registros existentes; comparação de medidas liberadas com mesmo nome/unidade/área, sem diagnóstico automático. Tabelas com os mesmos valores e redução de movimento. Financeiro mantém agregação original dos seis meses.
- TanStack Table: apresentação com ordenação e paginação nas contratações Fitness e listas financeiras; busca, origem, totais e CSV preservados. Contadores explicitam que se referem aos registros filtrados/carregados.
- Radix Dialog + Motion: painel lateral compartilhado com foco contido, retorno de foco, bloqueio de fechamento enquanto ocupado e transição curta respeitando redução de movimento.
- Driver.js: ajuda opcional nas ferramentas compartilhadas e nas contratações Fitness, exibindo apenas alvos presentes. Nenhuma ação comercial é executada pelo guia.

Classificação: componentes de interface em shared_future; jornadas e conteúdo de saúde em Fitness. Sem migrations, alterações de RLS, APIs, preços, concessão de acesso ou integrações de pagamentos.

## Dependências e licenças

| Dependência | Uso | Licença |
| --- | --- | --- |
| @dnd-kit/core, sortable, utilities | Reordenação | MIT |
| @tanstack/react-table 8.21.3 | Listas, API v8 documentada | MIT |
| recharts + react-is alinhado ao React | Gráficos | MIT |
| @radix-ui/react-dialog | Painel acessível | MIT |
| motion | Transição do painel; recursos sob demanda | MIT |
| react-hook-form | Validação do editor | MIT |
| driver.js | Ajuda opcional sob demanda | MIT |
| @react-pdf/renderer | Exportação de treino sob demanda | MIT |
| pdfjs-dist (preexistente) | Leitura original local | Apache-2.0 |

React Router DOM recebeu apenas atualização corretiva 7.18.2→7.18.7 após npm audit identificar avisos preexistentes; a auditoria de dependências de produção passou a retornar zero ocorrências conhecidas. Isso não equivale a auditoria completa do sistema.

RepDB e Desk Break já estavam incorporados: acervo e atribuições preservados. Não foram importadas mídias sem curadoria. Open Food Facts, incorporação do wger, FullCalendar e migração para shadcn/Tailwind permanecem condicionais do levantamento; sem instalação, serviço extra ou custo contratado nesta entrega.

## Validação e continuidade

- TypeScript e build de produção aprovados; chunks de PDF e 3D continuam maiores que500kB e são carregados sob demanda. O gerador PDF novo também é sob demanda (aproximadamente466kB gzip no build local).
- Editor:10/10 testes Chromium; confirmação visual390/1366 após ajuste do cabeçalho.
- Documentos:8/8 Chromium, com PDF e imagem sintéticos, aceite/retirada, falha e retry, isolamento de respostas e conteúdo do PDF exportado.
- Componentes compartilhados:5/5 Chromium em320/390/768/1366, incluindo paginação, busca, valores numéricos, unidades e rascunhos, foco e busy no diálogo, guia opcional e troca de loja.
- Fitness completo:76/76 aprovados na rodada completa final. O cenário de lembretes320px que falhou na primeira rodada também passou isoladamente; nenhuma alteração de permissões foi feita para contornar o teste.
- Multirramos:33/33 aprovados na rodada completa final. Na investigação, cinco testes falharam também no worktree imutável da main: atalhos recolhidos e seletor de formulário desatualizados. Foram atualizados para navegar pela interface atual e selecionar pelo nome acessível. Totais e CSV foram verificados com27 lançamentos; a exportação preservou registros de todas as páginas.
-177 verificações smoke;12 testes de contratos/modelos Fitness/documentos/workbench; teste de segmentos aprovado.
- Detector visual mecânico retornou lista vazia; screenshots desktop/mobile inspecionados.
- npm audit --omit=dev retornou0 ocorrências conhecidas. Avisos originais de97 pacotes acrescentados/atualizados preservados em public/assets/licenses/fitness-ui-tools-notices.txt.

Testes usam dados sintéticos e interceptações de backend; não comprovam gravação real no piloto. Nenhum dado real ou permissão foi alterado. PR300 aberto em rascunho. A primeira CI identificou um peer opcional Three0.160.1 ausente no lock gerado pelo npm11 local; lock reconciliado com npm10.9.3 usado pela CI. Instalação limpa npm10.9.3 ci aprovada (340 pacotes). Checks e identidade do artefato servido em acompanhamento. Registrar separadamente qualquer validação autenticada em produção.

A CI também expôs um teste 3D que procurava o controle removido naPR299 e um seletor de status profissional ambíguo durante o recarregamento. Testes atualizados para abrir a pasta Vendas e identificar a confirmação específica, mantendo as verificações de escrita, perfil e entrega. Acesso autenticado ao piloto FabricioFITNESS confirmado no navegador; área de nutrição estava sem ficha final anexada, portanto a leitura real do original permanece sem conteúdo de teste no piloto.

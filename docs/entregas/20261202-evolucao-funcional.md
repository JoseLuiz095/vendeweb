# Evolução funcional — 2 de dezembro de 2026

Implementação após autorização, baseada na análise e nas prévias separadas do sistema. Base: `main` em `a6ad4798504cf0a1fb792c9fd6455293258c4501`. Sem alterações preexistentes no checkout inicial. Nenhum dado operacional de loja foi cadastrado para demonstrar estas mudanças.

| Proposta | Código entregue | Regras preservadas |
| --- | --- | --- |
| C1 — combos da própria loja | Composição fechada, quantidades/descontos por componente, versões e publicação explícita. Vincula produtos existentes ao mesmo estoque/local; pagamento reserva, entrega física baixa, cancelamento após entrega exige retorno físico explícito. | Apenas ofertas da própria loja. Sem marketplace ou split. Legado com parceiros preservado. Um kit por contratação; quantidade é definida na composição. |
| P1 — capacidade 3D | Horas disponíveis por dia e encaixe dos lotes existentes, com bloqueio de excesso. | Não presume quantidade de impressoras nem garante data ao cliente; nenhum consumo no planejamento. |
| P2 — kits 3D | Componente contratado prepara um único lote na fila; repetições retornam o mesmo lote. | Materiais e tempo começam sem estimativas inventadas, devem ser revisados. Pronta entrega controlada não vira uma segunda produção. Cancelar a contratação não apaga produção física já registrada. |
| P3 — revisão de licenças | Data de próxima revisão na referência externa e aviso no catálogo. | Sem suposta API/credenciais MakerWorld. Renomear ou trocar imagem não concede licença. Data vencida não despublica automaticamente. |
| F1 — treino e nutrição | Oferta personalizada com responsável de Nutrição, condições congeladas e duas entregas independentes. | Pagamento não é liberação clínica. Consentimentos por finalidade e autoria preservados; CREF/CRN e documento original conferidos. Combo legado avaliação + treino preservado. |
| F2 — próximas revisões | Agenda revisão a partir de sessão própria concluída ou avaliação própria liberada, reaproveitando acompanhamento. | Gestor não encerra tarefa clínica de outro profissional; sem texto clínico nos títulos compartilhados. |
| A1 — festas/alimentação | Preparo agregado por dia/ponto e capacidade opcional por produto em unidades/pacotes. | Não soma pontos nem presume conversão de peso. Somente gramatura já registrada é exibida. Pedidos e combos disputam o mesmo limite configurado. |
| L1 — sinal e reserva | Regra opcional: solicitação sem garantia; confirmação manual do sinal revalida todos os equipamentos em transação. Reenvio não duplica sinal. | Reservas anteriores preservadas. Sinal manual não é conciliação bancária; pagamento parcial suspende o Pix integral automático, até saldo conferido. |
| L2 — logística | Responsável, endereço e previsão de montagem/retirada agrupados por evento. Checklists, devolução e manutenção existentes reaproveitados. | Horários logísticos não alteram disponibilidade, duração ou preço. Sem intervalos de montagem presumidos. |
| M1 — material comercial | Produto/serviço publicado fornece nome, imagem, preço, condições e link. Feed e Story, legenda editável e revisão antes de exportar/copiar. | Fabric já instalado; nenhuma dependência paga. Sem documentos de pacientes, publicação ou conexão externa. |
| M2 — visitas de campanha | Link de campanha já cadastrada, visitas por sessão/dia e relatório por período. | Não mede receita, pedido atribuído, seguidores ou alcance do Instagram. Respeita coleta de analytics habilitada; sem PII. Teto técnico não comprova proteção total contra bots. |
| I1 — marketing compartilhado | Ação contextual opcional por módulo Creator ativo no catálogo geral, serviços e oficina 3D. | Área Influencer/Creator e seus usuários/conteúdos permanecem. Não migra habilitações nem remove ramo. |
| M3 — Instagram | Não implementado nesta entrega; depende de configuração externa e revisão de permissões Meta descritas na análise. | Nenhuma conta conectada, conteúdo publicado ou automação prometida. Exportação e compartilhamento manual disponíveis. |

## Classificação e fronteiras

Combos, material comercial, campanhas e logística: `shared_future`, opcionais. Capacidade alimentar: `food`, incluindo confeitaria e perfis alimentícios legados. Produção/fitness são regras explícitas das respectivas verticais, fora do núcleo de compra. Admin Master não ganhou novas ações; componentes legados preservados.

Não altera menus ou identidade geral cobertos pela auditoria visual paralela. Novos painéis reutilizam as classes atuais. Compatibilizar eventual reorganização de menus com essa auditoria antes de mover rotas. As iniciativas de importação 3D, pagamento e fichas existentes foram reaproveitadas, sem substituição.

## Evidências e limites

Inspeção de código, migrations e vitrines reais de Doce Lua, DuoForma, Fabrício Fitness e Estação da Alegria. Consulta somente leitura do banco: Estação ainda não tinha ofertas/equipamentos vinculados ao módulo de aluguel; Fabrício não tinha oferta Fitness comprável habilitada. Ausência de configuração não foi tratada como falha e não foi preenchida automaticamente.

Testes descartáveis PostgreSQL/PGlite carregam as funções reais afetadas e verificam isolamento, consentimento, reenvio, cancelamento, disponibilidade e estoque. `npm run validate` inclui a regressão geral e build. Estes resultados não demonstram instalação em produção. Testes Playwright de combos e exportação em 320/390/768/1366 px estão no workflow; o navegador local não estava disponível, portanto não se declara validação visual local.

Comandos relevantes:

- `node scripts/functional-evolution-db-test.mjs` (86 anteriores + 19 adicionais)
- `node scripts/food-party-capacity-test.mjs`
- `node scripts/fitness-db-test.mjs` (inclui o hook de entregas conjuntas)
- `node scripts/printing3d-workflow-db-test.mjs` (79 verificações)
- `node scripts/printing3d-external-db-test.mjs` (33 verificações)
- `node --test scripts/offer-marketing-test.mjs` (7 testes)
- `node scripts/marketing-campaign-visits-db-test.mjs`
- `npm run validate`

## Implantação e operação

Aplicar as seis migrations de 20261202 na ordem dos nomes antes de liberar o frontend. Comparar histórico remoto e revisar diff; não marcar migrations históricas como aplicadas só para eliminar divergências. Mudanças aditivas, novas tabelas com RLS e RPCs autorizadas. Não há seed, ativação automática, alteração de dados comerciais ou novo serviço pago.

O lojista precisa revisar os vínculos de equipamento físico, preços, disponibilidade e capacidade real; são decisões operacionais, não defaults técnicos. Estação pode ativar confirmação após sinal somente quando os equipamentos estiverem vinculados. Para festas, definir limites por produto/dia/ponto e composições concretas de cada loja. Para 3D, revisar materiais/tempo de cada lote preparado antes de iniciar.

Ordem operacional recomendada: vínculos e combos → preparo alimentar e reserva após sinal → planejamento 3D → contratação/entregas conjuntas → material de divulgação e visitas → integração Meta em tarefa específica, depois das credenciais e permissões. Preservar as prévias anteriores como propostas; screenshots do sistema só contam como validação após execução real.

Estado ao preparar o PR: código e testes locais; sem migrations ou frontend publicados em produção. Pendências: CI de navegador, conciliação do histórico alvo, implantação e teste autenticado no piloto; Meta depende de aplicativo profissional e permissões válidas. Nenhum resultado foi apresentado como aprovado por lojistas ou validado em produção.

## Publicação para revisão

Após a revisão automática exigir autorização explícita para publicação no repositório público, o usuário autorizou abrir o PR para liberar e testar. Destino verificado: origin `JoseLuiz095/vendeweb`, ID 1349673787, pertencente à conta conectada. A autorização desta etapa abrange publicar a branch, abrir o PR e executar CI; não se confunde com comprovação de implantação em produção.

## Conciliação com a auditoria visual

A auditoria do PR #302 entrou na main durante a abertura do PR funcional. Foram consultados `docs/UX_IMPLEMENTACAO_20261202.md` e `docs/UX_IMPLEMENTACAO_COMPARTILHADO_20261202.md`; seus novos contextos de navegação, pedidos selecionados, retorno à reserva, estados traduzidos e checklists progressivos foram preservados junto às novas ações funcionais. O PR #303 de catálogo inicial também foi incorporado. Build e typecheck do conjunto passaram localmente; 62 verificações do catálogo inicial passaram. Os testes de navegador continuam necessários e não são substituídos pelo build.

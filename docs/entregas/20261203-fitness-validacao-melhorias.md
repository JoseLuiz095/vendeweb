# Validação completa do módulo Fitness (Piloto Fabrício) e melhorias mobile-first — 03/12/2026

## Escopo e garantias
- **Classificação arquitetural:** vertical `food` (módulo Fitness em `src/fitness/`, `src/platform/Fitness*`, `src/services/fitnessJointApi.ts`) + ajuste pontual de navegação mobile Fitness em `src/layouts/AdminLayout.tsx`. Nenhuma regra específica de Fitness entrou no núcleo multissetorial (`core`).
- **Banco compartilhado e produção (`elttryavkeartoxgdgse`):** consulta **estritamente somente leitura** para diagnosticar a prontidão da loja piloto `FabricioFITNESS` (`slug: fabriciofitness`, `store_id: ec06fb9a-9ba6-43e2-854d-c557745e5974`). Nenhuma migration foi aplicada, nenhuma RLS foi alterada, nenhuma Edge Function foi publicada, nenhum dado real foi gravado e nenhuma tabela do FloriWeb foi tocada.
- **Dependências:** `package.json` e `package-lock.json` preservados intactos; melhorias implementadas aproveitando ao máximo as bibliotecas MIT/Apache já instaladas (`@radix-ui/react-dialog`, `motion`, `driver.js`, `@dnd-kit/*`, `react-hook-form`, `recharts`, `@tanstack/react-table`, `@react-pdf/renderer`, `pdfjs-dist`, `lucide-react`, RepDB 2D e Desk Break 3D) e módulos TypeScript puros sem novas dependências externas.

---

## 1. Matriz de prontidão das 5 frentes (código + loja real)

| Frente | Estado no código / UX | Estado remoto (`FabricioFITNESS`) | Principais atritos corrigidos nesta PR |
| --- | --- | --- | --- |
| **1. Rotina rápida do Personal** (cadastro, busca, criação/duplicação de ficha, avaliação) | **Pronto com melhorias mobile-first aplicadas** (`FitnessOffice`, `FitnessOfficePeople`, `FitnessWorkouts`, `FitnessWorkoutEditor`, `FitnessFollowup`) | Loja ativa, 1 owner + 1 profissional ativo, módulos `clients` e `training` habilitados; 3 fichas (2 rascunhos, 1 aprovada), 0 atribuições, 1 aluno | - Dock mobile tinha `Financeiro` no lugar de `Treinos` (corrigido para `Treinos`).<br>- Faltava busca rápida global (`Busca rápida` / `Ctrl+K` com `WorkbenchDialog`).<br>- Criar ficha exigia preencher todos os campos manualmente linha a linha (adicionados 4 modelos multi-dias em 1 toque, busca flexível sem erro de acento/espaço, chips de séries/reps/descanso, botão duplicar exercício, copiar dia A→B, exercício personalizado sob demanda, feedback imediato e `Tour`).<br>- Avaliações exigiam digitar medidas do zero (adicionados 3 modelos de medidas em 1 toque).<br>- `FitnessReviewQueue` quebrava com erro vermelho `404 / PGRST202` quando a migration `20261202115302` ainda não estava aplicada (corrigido com degradação silenciosa). |
| **2. Experiência do Aluno** (portal, treino do dia, cronômetros, histórico) | **Pronto com atalhos de academia no celular** (`FitnessStudentPortal`, `FitnessStudentToday`, `FitnessWorkoutSession`, `FitnessSessionTimers`) | 1 aluno vinculado na loja, 1 lembrete configurado, 0 sessões registradas em produção | - Preencher carga e repetições entre séries exigia digitar sempre no teclado mobile (adicionados chips `-2,5 kg`, `+2,5 kg`, `+5 kg` e `Usar meta (N reps)` em 1 toque).<br>- Ao fechar todas as séries do exercício, o botão para avançar ficava escondido abaixo dos cronômetros (adicionado banner destacado `Exercício concluído! Ir para … →`).<br>- Timer de descanso não permitia ajustar tempo na hora (adicionados `+15 s` e `-15 s`). |
| **3. Agenda e lembretes** (disponibilidade, bloqueios, reserva paga, lembretes) | **Parcial — depende de configuração e Edge Function de push** (`FitnessAdminPage`, `FitnessStudentAgenda`, `FitnessPaidBooking`, `food-fitness-reminders`) | Módulo `appointments` ativo; **0 janelas semanais configuradas**, **0 serviços ativos** (2 cadastrados inativos), 0 agendamentos; Edge Function `food-fitness-reminders` **não deployada** | - Configurar disponibilidade semanal obrigava salvar 1 dia da semana por vez (adicionada seleção rápida em lote `Seg a Sex` / `Seg a Sáb`).<br>- Lembretes `in_app` funcionam via RPCs remotas; disparo automático de `push` depende de deploy da função `food-fitness-reminders` e cron. |
| **4. Nutrição e entregas conjuntas** (planos alimentares, arquivo original CRN, entregas treino+nutrição) | **Parcial no remoto (aguarda migration `20261202115302` e módulo `nutrition` se for usar)** | Módulo `nutrition` **não habilitado** na loja do Fabrício (correto para personal sem nutricionista vinculada); entrega de PDF/imagem original de nutricionista externa já funciona | - `FitnessJointTasks` e `FitnessReviewQueue` agora degradam sem erro `404 / PGRST202` enquanto `20261202115302_fitness_joint_delivery_followups.sql` aguarda revisão e aplicação no Supabase remoto. |
| **5. Venda e cobrança** (ofertas compráveis, Pix manual, venda assistida, financeiro) | **Pronto no fluxo Pix manual / venda assistida; checkout automático MP separado** (`FitnessOffersAdmin`, `FitnessOfferCheckout`, `FitnessAssistedSale`, `FitnessOfficeContracts`, `FitnessOfficeFinance`) | `pix_enabled: true`, porém **`has_pix_key: false`**; `offers_total: 1`, **`offers_published: 0`**; `products_total: 3`, **`products_active: 0`**; Edge Functions `food-fitness-checkout` / `food-fitness-billing` não deployadas (fluxo atual usa RPCs `food_fitness_order_v1` e `food_fitness_assisted_sale_v1`, já instaladas) | - Adicionado **Checklist de prontidão na tela `Hoje`** sinalizando automaticamente se faltam Pix, WhatsApp, horários, ficha aprovada ou primeiro aluno, com link direto para cada ajuste.<br>- Adicionados atalhos de **1 toque para copiar link do portal / enviar via WhatsApp** direto na ficha do aluno e nos treinos aprovados. |

---

## 2. Auditoria somente leitura do ambiente remoto (`elttryavkeartoxgdgse`)

### Estado da loja piloto `FabricioFITNESS` (`ec06fb9a-9ba6-43e2-854d-c557745e5974`)
- **Identidade e acesso:** `active = true`, `access_status = 'online'`, `approval_status = 'approved'`, `primary_segment = 'fitness'`.
- **Módulos ativos:** `appointments`, `clients`, `training` (`nutrition` desabilitado).
- **Equipe:** 1 `owner` ativo e 1 perfil em `food_fitness_professionals` ativo.
- **Pendências operacionais do Fabrício / Admin antes do uso real:**
  1. **Cadastrar chave Pix e titular** (`has_pix_key = false`): sem chave Pix ou Pix copia-e-cola, o botão `Criar pedido e ver o Pix` fica bloqueado para o aluno na compra pelo site.
  2. **Informar WhatsApp comercial** (`has_whatsapp = false`): necessário para contato público e redirecionamento comercial.
  3. **Definir janelas semanais de atendimento** (`active_windows = 0`): agora pode ser feito em lote (`Seg a Sex` / `Seg a Sáb`) em `Agenda → Disponibilidade e bloqueios`.
  4. **Revisar/ativar serviços e publicar oferta** (`services_active = 0` de 2; `offers_published = 0` de 1): publicar oferta vinculada à ficha/serviço para aceitar compras e vendas assistidas.
  5. **Revisar os 2 rascunhos de treino existentes e atribuir ao aluno** (`draft: 2`, `approved: 1`, `assignments_count: 0`).
  6. **Produtos físicos** (`products_total: 3`, `products_active: 0`): continuam em rascunho conforme guarda de variantes/estoque.

### Divergência de schema e Edge Functions (requer revisão explícita antes de aplicar/publicar)
- **Última migration aplicada remotamente:** `20261201170738` (`food_feature_readiness`).
- **Migration Fitness local ainda não aplicada no remoto:** `supabase/migrations/20261202115302_fitness_joint_delivery_followups.sql` (entrega conjunta treino + nutrição e fila de próximas revisões `food_fitness_review_followups_v1`, `food_fitness_joint_tasks_v1`, etc.).
- **Mitigação aplicada no frontend (Onda 0):** `FitnessReviewQueue`, `ScheduleAssessmentReview`, `FitnessJointTasks` e `FitnessEvolution` passaram a tratar `404 / PGRST202` via `isMissingFitnessRpcError()` sem exibir alertas vermelhos ao usuário até que a migration seja revisada e aplicada.
- **Edge Functions locais não deployadas remotamente:** `food-fitness-reminders` (necessária apenas se/quando ligar push agendado de lembretes), `food-fitness-checkout` e `food-fitness-billing` (o fluxo atual de compras/assinatura de ofertas usa as RPCs já instaladas `food_fitness_order_v1` e `food_fitness_assisted_sale_v1`).

---

## 3. Benchmark de UX ("engenharia reversa" de fluxos de mercado)

Foram estudados os fluxos operacionais que tornam aplicativos líderes de personal trainer rápidos entre um atendimento e outro (**MFIT Personal, Tecnofit, Trainerize, TrueCoach e Hevy/Strong**), sem copiar código proprietário:

| Padrão de mercado que reduz atrito no dia a dia | Como foi aplicado no VendeWeb Fitness (Onda 0/1 nesta PR) | Onda 2 (próxima etapa opcional) |
| --- | --- | --- |
| **Templates prontos de treino (Full Body, AB, ABC) em 1 toque** (MFIT / Trainerize) | 4 modelos editáveis em rascunho em `FitnessWorkoutEditor` usando exclusivamente ilustrações RepDB reais + validação completa antes de aprovar | Biblioteca de templates salvos pelo próprio personal no banco (`is_template`) |
| **Busca tolerante a digitação rápida na academia** (Hevy / Strong) | `matchFitnessExercises` aceita acentos, palavras fora de ordem (`"supino halter"`) e erros de 1 letra (`"legpres"`, `"agachamnto"`) + filtro por grupo muscular e exercício personalizado sob demanda | `fuse.js` (MIT) para ranking avançado se a biblioteca passar de ~500 itens |
| **Prescrição em lote e duplicação rápida** (TrueCoach / MFIT) | Chips por exercício (`8 a 10`, `10 a 12`, `60s`, `90s`), `Duplicar exercício`, `Preencher vazios em A–G` (Hipertrofia/Força/Resistência/Adaptação) e `Copiar dia para A–G` | Edição inline de múltiplos alunos em lote |
| **Atalho rápido universal e envio pelo WhatsApp** (Tecnofit / MFIT) | Botão `Busca rápida` (`Ctrl+K`) via `WorkbenchDialog` (alunos, treinos, atalhos, link do portal) + botões `Copiar link do portal` e `Enviar link no WhatsApp` na ficha do aluno | Cadastro relâmpago + link pré-preenchido com convite direto (se autorizado no Auth) |
| **Agenda semanal configurada em segundos** | Seleção em lote `Seg a Sex` / `Seg a Sáb` no cadastro de disponibilidade semanal | Vista visual de calendário semanal arrastável |
| **Execução do aluno com uma mão na academia** (Hevy / Strong) | Chips `-2,5 kg` / `+2,5 kg` / `+5 kg`, botão `Usar meta (N reps)`, CTA `Exercício concluído! Ir para … →` e ajuste rápido `-15 s` / `+15 s` no timer | Pré-preenchimento opcional da carga da última sessão (`last_load_kg`) |

---

## 4. Curadoria de ferramentas open-source do GitHub

### Já instaladas no repositório e aproveitadas agora
| Ferramenta | Licença | Uso no Fitness após esta entrega | Classificação |
| --- | --- | --- | --- |
| `@radix-ui/react-dialog` + `motion` | MIT | `WorkbenchDialog` usado agora também na `Busca rápida` (`FitnessQuickCommand`) do personal | `shared_future` |
| `driver.js` | MIT | `WorkspaceTour` adicionado no painel `Hoje` do Fitness e no `FitnessWorkoutEditor` | `shared_future` |
| `@dnd-kit/core` + `sortable` | MIT | Reordenação por toque/teclado no editor de fichas | `shared_future` |
| `react-hook-form` | MIT | Validação do formulário de treino sincronizada com os novos modelos prontos | `shared_future` |
| `recharts` + `@tanstack/react-table` | MIT | Evolução de cargas/avaliações e listas paginadas de pessoas/contratações/financeiro | `shared_future` |
| `@react-pdf/renderer` + `pdfjs-dist` | MIT / Apache-2.0 | Exportação local da ficha de treino e prévia privada de documentos nutricionais | `food` / `shared_future` |
| **RepDB (2D) + Desk Break (3D)** | Acervo já curado | 100+ ilustrações 2D e 30+ loops 3D usados também nos novos 4 modelos prontos | `food` |

### Avaliadas no GitHub para Onda 2 ou descartadas
| Projeto GitHub | Licença verificada | Compatibilidade / Risco | Classificação | Recomendação |
| --- | --- | --- | --- | --- |
| `emilkowalski/sonner` (toast leve acessível) | MIT | Compatível com React 19; ~3 KB gzip; substitui avisos estáticos dispersos | `shared_future` | **Avaliar na Onda 2** (quando `npm` estiver acessível em CI/ambiente conectado) |
| `pacocoursey/cmdk` ou `ABCrimson/modern-cmdk` | MIT | `cmdk` pode exigir atenção em peers React 19; `modern-cmdk/react` suporta React 19 (~10 KB); hoje `WorkbenchDialog` + `normalizeSearchText` já resolve bem | `shared_future` | **Avaliar na Onda 2** apenas se houver busca em centenas de alunos/produtos |
| `krisk/Fuse` (`fuse.js`) | Apache-2.0 | Zero dependências; útil se catálogo passar de 500+ exercícios; hoje `matchFitnessExercises` (zero-dep) já cobre acentos, tokens fora de ordem e typos de 1 letra | `shared_future` | **Avaliar na Onda 2** somente se ampliar muito a base de exercícios |
| `Cawlumm/open-exercise-db` / `wrkout/exercises.json` | MIT (código) / CC0 ou Public Domain (dados) | Exige curadoria clínica e tradução PT-BR antes de publicar (mesmo cuidado aplicado no RepDB) | `food` | **Avaliar na Onda 2** se Fabrício sentir falta de exercícios específicos além dos 100+ já disponíveis |
| `emilkowalski/vaul` (bottom sheet) | MIT | Peer dependency antiga (`react 16–18`), causa conflito em `npm ci` estrito com React 19 sem `--legacy-peer-deps` | `shared_future` | **Descartado** — usar `@radix-ui/react-dialog` + `motion` já instalados |
| `wger-project/wger` | AGPL-3.0 | Licença copyleft forte incompatível com incorporação direta em SaaS fechado | `food` | **Descartado** para incorporação direta |

---

## 5. Arquivos alterados nesta entrega e verificação

### Arquivos criados/editados
- **Onda 0 (estabilidade remota `PGRST202`):**
  - `src/services/fitnessJointApi.ts` (`isMissingFitnessRpcError`)
  - `src/fitness/FitnessReviewQueue.tsx`
  - `src/fitness/FitnessJointTasks.tsx`
  - `src/platform/FitnessFollowup.tsx` (tratamento amigável no prazo futuro + modelos de medidas)
- **Onda 1 (produtividade do personal e experiência do aluno no celular):**
  - `src/fitness/workoutQuickPresets.ts` (módulo puro sem dependências externas)
  - `src/fitness/FitnessQuickCommand.tsx` (`Busca rápida` + `Ctrl+K`)
  - `src/fitness/FitnessOffice.tsx` (atalho `Criar treino`, `WorkspaceTour`, `Busca rápida`, checklist de prontidão)
  - `src/fitness/FitnessOfficePeople.tsx` (`Copiar link do portal` e `Enviar link no WhatsApp`)
  - `src/fitness/fitness-office.css`
  - `src/platform/FitnessWorkoutEditor.tsx` (modelos prontos, busca flexível, filtro por grupo muscular, exercício personalizado sob demanda, chips rápidos, duplicação de exercício, copiar dia, feedback de adição, tour)
  - `src/platform/fitnessEditorTools.css`
  - `src/platform/FitnessWorkouts.tsx` (atalho `Copiar link do portal` nas fichas aprovadas)
  - `src/platform/FitnessAdminPage.tsx` (aplicação em lote `Seg a Sex` / `Seg a Sáb` na disponibilidade)
  - `src/platform/fitness.css`
  - `src/platform/fitnessJourneys.css`
  - `src/platform/FitnessWorkoutSession.tsx` (chips `-2,5/+2,5/+5 kg`, `Usar meta`, CTA de próximo exercício ao concluir séries)
  - `src/platform/FitnessSessionTimers.tsx` (ajuste `-15 s` / `+15 s` durante descanso)
  - `src/platform/fitnessStudentSession.css`
  - `src/layouts/AdminLayout.tsx` (atalho `Treinos` no dock mobile de 5 botões do Fitness)
- **Testes automatizados adicionados:**
  - `scripts/fitness-quick-ux-test.mjs` (4 suítes `node:test`, validando inclusive integridade de todos os IDs RepDB usados nos templates)
  - `qa/tests/fitness-editor/editor.spec.ts` (fluxo mobile completo em 390px)
  - `qa/tests/fitness/fitness-office.spec.ts` (`Busca rápida`, WhatsApp, dock `Treinos`, degradação `PGRST202` em 390px)
  - `qa/tests/fitness/fitness-student-portal.spec.ts` (atalhos de carga, meta de repetições e `+15 s` em 390px)

---

## 6. Próximos passos ordenados (Go-Live Fabrício + Onda 2)

1. **Revisar e aprovar esta PR** após conclusão dos checks de CI (`Fitness individual journeys`, `Fitness editor`, `Navegação por ramo`, `Auditoria de simplicidade` e `Workers Builds: foodweb`).
2. **Decidir sobre o deploy do frontend** (Worker `foodweb`) após merge na `main`.
3. **Configurações operacionais na loja `FabricioFITNESS`** (pelo próprio Fabrício / Admin):
   - Cadastrar chave Pix e titular em **Configurações → Recebimento das vendas**;
   - Cadastrar número de WhatsApp comercial em **Configurações da loja**;
   - Definir disponibilidade semanal em **Agenda → Disponibilidade e bloqueios** (agora em 1 passo com `Seg a Sex` / `Seg a Sáb`);
   - Ativar/publicar serviços e oferta em **Minha loja**, revisar as fichas em rascunho e enviar o link do portal ao aluno.
4. **Decisão futura sobre banco e Edge Functions (fora desta PR):**
   - Revisar e aplicar `supabase/migrations/20261202115302_fitness_joint_delivery_followups.sql` quando quiser ativar entregas conjuntas treino + nutrição e fila de próximas revisões no banco compartilhado;
   - Publicar `food-fitness-reminders` se/quando quiser disparo automático de notificações push em segundo plano.
5. **Onda 2 (se o dia a dia pedir):** avaliar `sonner` (MIT) para toasts unificados, pré-preenchimento da última carga usada pelo aluno e envio de resumo de treino pós-atendimento.

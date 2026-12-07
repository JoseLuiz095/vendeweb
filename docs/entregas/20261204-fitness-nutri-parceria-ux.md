# Fitness + Nutrição: Parceria entre Lojas, Combos, Venda Express/Rápida, UX 20–70 anos e Menu de Perfil Universal — 04/12/2026

## 1. Classificação arquitetural (`AGENTS.md`)

- **`shared_future`**:
  - [`UserProfileMenu`](file:///home/antigravity/JoseLuiz095/vendeweb/src/components/ui/UserProfileMenu.tsx) e [`user-profile-menu.css`](file:///home/antigravity/JoseLuiz095/vendeweb/src/components/ui/user-profile-menu.css) — componente acessível (`role="menu"`, fechamento por `Escape` e clique externo) aplicado nas topbars de todos os portais ([`AdminLayout`](file:///home/antigravity/JoseLuiz095/vendeweb/src/layouts/AdminLayout.tsx), [`MasterLayout`](file:///home/antigravity/JoseLuiz095/vendeweb/src/layouts/MasterLayout.tsx), [`ProfessionalPortal`](file:///home/antigravity/JoseLuiz095/vendeweb/src/platform/ProfessionalPortal.tsx) e [`FitnessStudentPortal`](file:///home/antigravity/JoseLuiz095/vendeweb/src/pages/fitness/FitnessStudentPortal.tsx)) para que clicar no ícone/avatar do usuário sempre abra troca de loja (quando multiempresa), atalhos contextuais e botão evidente de **Sair**.
- **`food` (vertical Fitness + Nutrição)**:
  - Extensão de loja parceira, combos com divisão automática em basis points (`food_fitness_partner_links`, `food_fitness_combo_orders`), ficha de cadastro por botões (`food_fitness_student_intake`), venda rápida em 3 toques no WhatsApp/presencial, vitrine express sem senha antes do Pix, sessão de treino em 1 toque e ficha alimentar visual com medidas caseiras, trocas, copos de água e PDF local.
  - Nenhuma tabela do FloriWeb (`stores`, `store_users`, `products`, `orders`, `plans`, `store_subscriptions`) foi alterada ou gravada. Nenhuma regra específica de vertical entrou no núcleo (`core`).

---

## 2. Banco compartilhado (`elttryavkeartoxgdgse`) e Migration

- **Estado remoto preservado:** nenhuma migration foi aplicada remotamente, nenhuma RLS foi alterada em produção e nenhuma Edge Function/Worker foi publicada nesta entrega.
- **Migration aditiva APLICADA em `elttryavkeartoxgdgse` (com autorização do responsável) e verificada (RLS ativo, anon sem acesso, RPCs `security definer` com search_path fixo, `get_issues` sem achados nos novos objetos):** [`20261204222336_food_fitness_partner_combos_and_intake.sql`](file:///home/antigravity/JoseLuiz095/vendeweb/supabase/migrations/20261204222336_food_fitness_partner_combos_and_intake.sql)
  - Tabelas `public.food_fitness_partner_links`, `public.food_fitness_combo_orders` e `public.food_fitness_student_intake` com RLS ativo, `revoke all ... from public, anon` e FKs compostas com `store_id`.
  - RPCs `public.food_fitness_express_lead_order_v1` (revalida preço server-side em `food_fitness_offers` e usa chave de idempotência `request_key` por loja) e `public.food_fitness_combo_partner_deliver_v1` (`security definer` com `set search_path = public, pg_temp`).
  - **Degradação segura no frontend:** [`fitnessPartnerComboApi.ts`](file:///home/antigravity/JoseLuiz095/vendeweb/src/services/fitnessPartnerComboApi.ts) trata `404` / `PGRST202` / `PGRST205` / `42P01` com armazenamento local isolado por loja até que a migration seja revisada e aplicada no Supabase remoto.

### Checklist antes de aplicar em produção
1. Conferir histórico remoto atual (`supabase migration list` / MCP `list_migrations`) garantindo ordem após `20261201170738` e `20261202115302`.
2. Revisar integralmente o diff de `supabase/migrations/20261204222336_food_fitness_partner_combos_and_intake.sql`.
3. Rodar `npm ci && npm run test:fitness-pilot-db` em CI/ambiente conectado para validar PGlite antes do rollout.

---

## 3. Guias de uso por perfil (mobile-first, 20–70 anos)

### A. Menu de perfil e logout universal (Lojista, Master, Profissional e Aluno)
- Toque no **cartão/avatar do usuário no canto superior direito** de qualquer tela.
- Abre um menu suspenso claro com **nome/cargo**, **troca rápida de loja** (quando o usuário possui mais de uma loja), **atalhos da área** e botão destacado em vermelho **Sair** (`Sair da conta` / `Sair do Fitness`).

### B. Personal Trainer ("Loja Principal + Extensão da Nutricionista")
1. **Conectar Nutricionista Parceira (`Parceria e combos`):** em `/admin/fitness/parceria` ([`FitnessPartnerHub`](file:///home/antigravity/JoseLuiz095/vendeweb/src/fitness/FitnessPartnerHub.tsx)), informe o nome da nutricionista, CRN, WhatsApp, chave Pix, divisão padrão em 1 toque (`50/50`, `60/40`, `70/30`, `100%`) e, opcionalmente, o `store_id` da loja independente dela para que ambos vejam os pedidos conjuntos sem misturar dados administrativos.
2. **Venda Rápida em 3 Toques (quando o cliente fecha por fora/WhatsApp):** toque em **`Venda rápida (WhatsApp)`** na barra superior ou nos atalhos de `Hoje`/`Parceria e combos` ([`FitnessQuickSaleModal`](file:///home/antigravity/JoseLuiz095/vendeweb/src/fitness/FitnessQuickSaleModal.tsx)).
   - Passo 1: escolha o aluno existente ou informe só Nome + WhatsApp.
   - Passo 2: toque em `Combo Treino + Nutrição`, `Acompanhamento de Treino` ou `Plano Alimentar` (já calcula na hora quanto fica com o Personal e quanto vai para a Nutri) e selecione `Já pagou` ou `Gerar Pix agora`.
   - Passo 3: pronto — exibe QR Code Pix, botão **Enviar no WhatsApp do aluno** com link direto do portal e botão **Avisar nutricionista parceira** com o valor da parte dela e objetivo do aluno.
3. **Ficha de Cadastro por Botões:** em [`FitnessOfficePeople`](file:///home/antigravity/JoseLuiz095/vendeweb/src/fitness/FitnessOfficePeople.tsx), selecione o aluno e abra a aba **`Ficha de cadastro`** ([`FitnessIntakeCard`](file:///home/antigravity/JoseLuiz095/vendeweb/src/fitness/FitnessIntakeCard.tsx)) para marcar objetivo, nível, dias na semana, cuidados físicos (joelho, coluna, ombro, pressão), alimentação e copos de água sem exigir textos longos.

### C. Nutricionista ("Extensão / Parceira")
- Ao acessar a loja vinculada (ou sua própria loja vinculada como `partner_store_id`), visualiza na aba **Parceria e combos** os combos atribuídos, o valor previsto de repasse e o botão **`✓ Cardápio entregue`** após publicar o plano.
- No editor [`FitnessNutrition`](file:///home/antigravity/JoseLuiz095/vendeweb/src/platform/FitnessNutrition.tsx), ganhou **3 modelos prontos em 1 toque** (`Reeducação Prática`, `Ganho de Massa`, `Leve 60+ / Controle`) que já preenchem todas as refeições com medidas caseiras e substituições aprovadas editáveis antes da aprovação CRN.

### D. Cliente / Aluno (20 a 70 anos)
1. **Compra sem atrito na Vitrine (`Home` + `FitnessExpressStorefront`):** na loja pública Fitness ([`FitnessExpressStorefront`](file:///home/antigravity/JoseLuiz095/vendeweb/src/fitness/FitnessExpressStorefront.tsx)), escolhe o pacote/combo, digita apenas **Nome + WhatsApp + 1 toque no objetivo** e vê imediatamente o QR Code Pix e botão para enviar comprovante no WhatsApp — ou abre a escolha guiada via WhatsApp se ainda tiver dúvidas.
2. **Minha Ficha de Cadastro e Portal (`FitnessStudentToday` + `FitnessStudentWorkspace`):** preenche ou atualiza seus botões grandes na seção `#fitness-portal-intake`.
3. **Treino em 1 Toque (`FitnessWorkoutSession`):** botões grandes de dia (`Treino A`, `Treino B`), botão principal **`✓ Fiz a série X de Y (1 toque)`** sem exigir digitação de carga/repetições, 3 botões visuais de percepção (`😊 Fácil`, `👍 Como esperado`, `🥵 Pedir ajuda`) e avanço direto ao terminar o exercício.
4. **Alimentação Didática (`FitnessNutrition` + `FitnessMealView` + `FitnessNutritionPdfButton`):** abas grandes por horário (`☕ Café`, `🍽️ Almoço`, `🍌 Lanche`, `🍲 Jantar`), contador diário de copos de água (`+1 copo`), medida caseira em destaque, botão **`🔄 Ver trocas permitidas`**, marcação **`✓ Fiz esta refeição`** e botão **`Baixar / Imprimir Cardápio (PDF)`** gerado localmente no dispositivo.

---

## 4. Verificações implementadas e executadas

- **Validação AST (Prettier parser TypeScript/CSS em todos os 24 arquivos `.ts`/`.tsx`/`.css` alterados ou criados):** aprovada sem erros de sintaxe.
- **Testes unitários e auditoria estática de contratos/SQL ([`scripts/fitness-partner-combo-test.mjs`](file:///home/antigravity/JoseLuiz095/vendeweb/scripts/fitness-partner-combo-test.mjs)):** valida `calculateComboSplit`, `INTAKE_*`, `NUTRITION_QUICK_TEMPLATES`, `applyNutritionTemplate`, `classifyMealSlot`, `officeModel.ts`, segurança da migration `20261204222336`, resolução de imports relativos e preservação de contratos Playwright/UI.
- **Testes PGlite de banco/RLS/RPC ([`scripts/fitness-partner-combo-db-test.mjs`](file:///home/antigravity/JoseLuiz095/vendeweb/scripts/fitness-partner-combo-db-test.mjs) integrado em [`scripts/fitness-db-test.mjs`](file:///home/antigravity/JoseLuiz095/vendeweb/scripts/fitness-db-test.mjs)):** pronto para execução em CI (`npm run test:fitness-pilot-db`); nesta VM sem acesso ao registro npm (`EAI_AGAIN`), `node_modules` (`@electric-sql/pglite`, `tsc`, `vite`, Playwright) não pôde ser instalado localmente.

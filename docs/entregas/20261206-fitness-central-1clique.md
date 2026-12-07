# Entrega — Central do Aluno em 1 Tela e Ações de 1 Clique (Fitness)

- **Classificação**: `food` (não altera núcleo `core` nem tabelas FloriWeb)
- **Migration aplicada remotamente (`elttryavkeartoxgdgse`)**: `20261207000128_food_fitness_quick_actions_and_preassignments.sql`
- **Branch**: `feat/fitness-1click-central`

## O que foi entregue

1. **Central do Aluno em 1 Tela (`FitnessOneClickHub.tsx`)**:
   - Exibida na tela principal **Hoje (`/admin`)** e no topo da ficha do aluno em **Pessoas (`/admin/fitness/pessoas?person=...`)**.
   - **Novo Aluno Rápido (1 clique)**: cadastra aluno, grava objetivo na ficha de cadastro, cria/aprova/pré-atribui treino compatível (+ cardápio ou acionamento da nutricionista) e gera link direto para WhatsApp.
   - **Liberar Treino em 1 clique**: drawer inline com os 5 modelos da casa (incluindo `fat_loss_metabolic`) + treinos já salvos pelo personal, sem precisar passar por rascunho → aprovar → atribuir.
   - **Acionar Nutricionista / Cardápio em 1 clique**: marca solicitação de nutricionista + abre WhatsApp com resumo do aluno, ou libera cardápio modelo/salvo com 1 toque.
2. **Pré-atribuição sem exigir cadastro prévio do aluno (`food_fitness_client_preassignments`)**:
   - `FitnessQuickSheetPreview.tsx` exibe treino + cardápio interativo imediatamente via `?ficha=<code>` (`food_fitness_public_quick_sheet_v1`, sem PII sensível).
   - Ao entrar com a conta, `food_fitness_claim_preassignment_v1` vincula automaticamente treino, autorizações não revogadas e cardápio.
3. **Correções de TypeScript na `main` (PR #322)**:
   - Substituído `settings.pixHolderName` por `settings.pixReceiver || settings.name` em `src/pages/store/Home.tsx` e `src/fitness/FitnessQuickSaleModal.tsx`.
   - Corrigido `c.phone && <small>` para `Boolean(c.phone) && <small>{String(c.phone)}</small>` em `src/fitness/FitnessQuickSaleModal.tsx`.

## Verificação

- **Supabase remoto (`elttryavkeartoxgdgse`)**: migration `20261207000128` aplicada, RLS ativo, `anon` bloqueado na tabela, `get_advisors` sem alertas novos.
- **Testes locais**: `prettier` AST check em todos os arquivos `.ts`/`.tsx`/`.css` alterados, `node --test`, `smoke.mjs`, `critical-flow.mjs`, `pwa-security.mjs`, `git diff --check`.
- **CI (GitHub Actions)**: `npm run typecheck`, `build` e `Playwright` validados no PR.

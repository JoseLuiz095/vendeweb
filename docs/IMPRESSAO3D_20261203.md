# Impressão 3D — UX prática, calculadora para produto e Escudo Anti-Copyright MakerWorld (2026-12-03)

Classificação arquitetural: `shared_future` restrito ao segmento `printing3d` (zero alterações em `supabase/**`, RLS, Edge Functions, `src/services/**` ou demais verticais).

## 1. Menus interativos, hierarquia visual e onboarding guiado
- Navegação por seção (`p3-section-nav`) com contadores ao vivo (orçamentos em aberto, fila na impressora, materiais críticos, pedidos pendentes e catálogo com pendência de licença/foto).
- Fluxo interativo clicável na visão geral (`p3-flow`) + 4 atalhos principais (`Orçamentos`, `Calcular preço e gerar peça`, `Fila de produção`, `Importar MakerWorld (.3mf)`).
- Dicas curtas por coluna na fila de produção (`PrintingProductionBoard`) e barras visuais de ocupação (`PrintingCapacity`), nível de carretel (`PrintingMaterials`) com atalho `?material=<id>`, e barra de entradas/saídas (`PrintingFinance`).
- Dock móvel atualizado em `AdminLayout` (`Oficina`, `Calcular`, `Fila 3D`, `Pedidos`, `Menu`), preservando intacta a árvore lateral (`Vendas -> Catálogo de peças`) exigida pelos testes E2E.
- Tour guiado contextual (`WorkspaceTour` + `src/printing/officeTourSteps.ts`) para as 8 seções usando `driver.js`.

## 2. Calculadora intuitiva com geração direta de produto (`CalculatorProductBuilder`)
- `src/printing/printPresets.ts` + `src/modules/components/PrintCalculator.tsx`:
  - Atalhos rápidos inspirados em ferramentas consolidadas MIT (`Waarangel/3dcoster`, `SpoolMath`, `Donkie/Spoolman`): perfis de impressora (`Bambu A1 mini / A1`, `Bambu P1S / X1C`, `Creality Ender 3 / K1`), filamentos (`PLA Básico`, `PLA Silk/Fosco`, `PETG`, `ABS/ASA`, `TPU 95A`), canais (`Pix direto`, `Cartão 1x`, `Link parcelado`, `Marketplace`) e margens (`30%`, `50%`, `80%`, `120%`).
  - 4 KPIs instantâneos (`Custo unitário`, `Preço sugerido`, `Lucro líquido`, `Margem real`), barra empilhada de composição do preço, alerta quando o preço de venda gera prejuízo, tabela de lote (`1`, `5`, `10`, `25` un.) com lucro/hora de máquina e ponto de equilíbrio mensal.
- `src/printing/CalculatorProductBuilder.tsx`:
  - Ao lado da calculadora (`/admin/impressao-3d/custos`), gera o produto direto no catálogo via `saveProduct` + `uploadProductImages` com o preço calculado já preenchido e descrição comercial gerada sem vazar custo/margem interna (`draftProductDescription`).
  - Se a peça for derivada de arquivo de terceiros/MakerWorld, roteia automaticamente para o fluxo com `ExternalModelDialog` e trava em rascunho até cumprir o Escudo Anti-Copyright.

## 3. Galeria MakerWorld, leitor profundo de `.3mf` e Escudo Anti-Copyright
- **Fronteira legal / técnica (sem scraping nem bypass)**: não realiza scraping nem bypass de Cloudflare/Turnstile e não copia/hotlinka imagens do MakerWorld. `src/printing/MakerWorldExplorer.tsx` abre busca guiada no MakerWorld/Printables/Thingiverse com semáforo visual de licenças.
- **Leitor local de `.3mf` (`src/modules/printImport.ts`)**: `inspect3mfProject` + `parse3mfModelMetadata` extraem localmente `3D/3dmodel.model` (título, designer, licença, copyright, origem `MakerWorld`, URL canônica `makerworld.com/models/<id>`) e `Metadata/slice_info.config` (tempo, gramas, impressora, filamentos), além da miniatura local `Metadata/plate_*.png` apenas para conferência no modal — nunca enviada ao catálogo público.
- **Classificação e Escudo 5 pontos (`src/printing/licenseCompliance.ts` + `ExternalModelDialog`)**:
  - Classifica licenças (`CC0`, `CC BY`, `CC BY-SA`, `MakerWorld Standard Digital File License`, `CC BY-NC`, desconhecida).
  - Bloqueia publicação comercial quando `CC-NC` ou `Standard Digital File License` sem comprovação de associação comercial ativa.
  - Exige foto própria real (`uploadProductImages`), atribuição ao autor quando requerida, URL canônica e preço revisado, alinhado ao gatilho existente no banco (`food_print_external_publish_guard`).
  - `ProductForm.tsx` recebe estado pré-preenchido da calculadora e exibe o card do Escudo Anti-Copyright em produtos existentes.

## 4. Referências open-source reutilizadas
- Especificação **3MF Core Spec** e convenções XML do **Bambu Studio** (`Metadata/slice_info.config`, `Metadata/plate_*.png`, `3D/3dmodel.model`).
- **Waarangel/3dcoster**, **SpoolMath** e **Donkie/Spoolman** (conceitos de presets por impressora/material, composição por porcentagem e taxa de canal).
- **Three.js** (`fflate.module.js`), **driver.js** e **lucide-react** (já presentes no `package.json`).

## 5. Estado de validação
- Cobertura adicionada em `scripts/printing3d-license-presets-test.mjs`.
- Validado offline com Node v22.23.5, `prettier`, `npm run smoke`, `npm run test:printing-office` e `git diff --check`; `typecheck`, `build`, PGlite e Playwright permanecem pendentes de ambiente com `npm ci` (CI `.github/workflows/printing3d.yml`).

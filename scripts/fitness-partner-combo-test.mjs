import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  applyNutritionTemplate,
  buildPartnerNotifyWhatsAppMessage,
  buildQuickSaleWhatsAppMessage,
  calculateComboSplit,
  classifyMealSlot,
  EMPTY_STUDENT_INTAKE,
  formatMoneyCents,
  INTAKE_DAYS,
  INTAKE_DIET_TAGS,
  INTAKE_EXPERIENCE,
  INTAKE_GOALS,
  INTAKE_JOINT_CARES,
  INTAKE_ROUTINE_MEALS,
  isIntakeFilled,
  NUTRITION_QUICK_TEMPLATES,
  PARTNER_SPLIT_PRESETS,
  QUICK_PACKAGE_PRESETS,
  summarizeIntake,
} from '../src/fitness/fitnessDidacticCatalog.ts';
import {
  fitnessCash,
  isFitnessOffice,
  officeArea,
  officePaths,
  officeTitles,
} from '../src/fitness/officeModel.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (relPath) => readFileSync(path.join(ROOT, relPath), 'utf8');

function resolveRelativeImport(fromRelPath, specifier) {
  const baseDir = path.dirname(path.join(ROOT, fromRelPath));
  const rawTarget = path.resolve(baseDir, specifier);
  const candidates = [
    rawTarget,
    `${rawTarget}.ts`,
    `${rawTarget}.tsx`,
    `${rawTarget}.js`,
    `${rawTarget}.jsx`,
    `${rawTarget}.css`,
    path.join(rawTarget, 'index.ts'),
    path.join(rawTarget, 'index.tsx'),
  ];
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

test('calculateComboSplit preserves exact total_cents sum and clamps bounds across presets', () => {
  for (const amount of [24999, 24900, 14900, 1, 0, -500, Number.NaN]) {
    for (const preset of PARTNER_SPLIT_PRESETS) {
      const result = calculateComboSplit(amount, preset.partnerBps);
      const expectedTotal = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
      assert.equal(result.totalCents, expectedTotal);
      assert.equal(result.storeShareCents + result.partnerShareCents, expectedTotal);
      assert.ok(result.storeShareCents >= 0);
      assert.ok(result.partnerShareCents >= 0);
      assert.equal(Math.round((result.storePct + result.partnerPct) * 10) / 10, 100);
    }
  }

  const clampedHigh = calculateComboSplit(10000, 18000);
  assert.equal(clampedHigh.partnerShareCents, 10000);
  assert.equal(clampedHigh.storeShareCents, 0);

  const clampedLow = calculateComboSplit(10000, -2500);
  assert.equal(clampedLow.partnerShareCents, 0);
  assert.equal(clampedLow.storeShareCents, 10000);

  const exact40 = calculateComboSplit(22000, 4000);
  assert.equal(exact40.partnerShareCents, 8800);
  assert.equal(exact40.storeShareCents, 13200);
});

test('didactic intake options, emptiness detection and summary behave predictably', () => {
  for (const group of [INTAKE_GOALS, INTAKE_EXPERIENCE, INTAKE_JOINT_CARES, INTAKE_DIET_TAGS, INTAKE_ROUTINE_MEALS]) {
    assert.ok(group.length >= 3);
    for (const item of group) {
      assert.ok(item.id.trim().length > 0);
      assert.ok(item.label.trim().length > 0);
    }
  }
  assert.deepEqual([...INTAKE_DAYS], [2, 3, 4, 5, 6]);
  assert.equal(isIntakeFilled(null), false);
  assert.equal(isIntakeFilled(EMPTY_STUDENT_INTAKE), false);

  const filled = {
    ...EMPTY_STUDENT_INTAKE,
    primary_goal: 'emagrecimento',
    experience_level: 'iniciante',
    weekly_days: 3,
    joint_cares: ['joelho'],
    dietary_tags: ['pratico'],
    water_cups_goal: 9,
  };
  assert.equal(isIntakeFilled(filled), true);
  const summary = summarizeIntake(filled);
  assert.ok(summary.headline.includes('Emagrecer com saúde'));
  assert.ok(summary.headline.includes('Começando agora'));
  assert.ok(summary.headline.includes('3x por semana'));
  assert.deepEqual(summary.tags, ['Cuidado com joelho', 'Quer comida simples do dia a dia']);
  assert.equal(summary.waterLabel, 'Meta de água: 9 copos/dia');
});

test('nutrition quick templates provide household measures, swaps and non-destructive apply', () => {
  assert.equal(NUTRITION_QUICK_TEMPLATES.length, 3);
  for (const template of NUTRITION_QUICK_TEMPLATES) {
    assert.ok(template.id && template.label && template.title);
    assert.ok(template.meals.length >= 3);
    for (const meal of template.meals) {
      assert.ok(meal.items.length >= 1);
      for (const item of meal.items) {
        assert.ok(item.household_measure.trim().length > 0, `Missing household_measure in ${item.name}`);
        assert.ok(item.alternatives.trim().length > 0, `Missing alternatives in ${item.name}`);
        assert.ok(item.amount > 0);
      }
    }
  }

  const blank = {
    id: '',
    student_user_id: 'stu-1',
    title: '',
    valid_until: '',
    meals: [],
    reported_restrictions: '',
    notes: '',
    status: 'draft',
  };
  const applied = applyNutritionTemplate(blank, NUTRITION_QUICK_TEMPLATES[0].id);
  assert.equal(applied.title, NUTRITION_QUICK_TEMPLATES[0].title);
  assert.equal(applied.notes, NUTRITION_QUICK_TEMPLATES[0].notes);
  assert.equal(applied.meals.length, NUTRITION_QUICK_TEMPLATES[0].meals.length);

  applied.meals[0].items[0].name = 'Alterado localmente';
  assert.notEqual(NUTRITION_QUICK_TEMPLATES[0].meals[0].items[0].name, 'Alterado localmente');

  const custom = { ...blank, title: 'Título personalizado', notes: 'Observação da CRN' };
  const kept = applyNutritionTemplate(custom, NUTRITION_QUICK_TEMPLATES[1].id);
  assert.equal(kept.title, 'Título personalizado');
  assert.equal(kept.notes, 'Observação da CRN');
});

test('meal slot classifier, quick packages and WhatsApp message formatters work cleanly', () => {
  assert.equal(classifyMealSlot({ name: 'Café da manhã', time: '07:30' }).key, 'breakfast');
  assert.equal(classifyMealSlot({ name: 'Almoço', time: '12:30' }).key, 'lunch');
  assert.equal(classifyMealSlot({ name: 'Lanche da tarde', time: '16:00' }).key, 'snack');
  assert.equal(classifyMealSlot({ name: 'Jantar', time: '20:00' }).key, 'dinner');
  assert.equal(classifyMealSlot({ name: 'Ceia leve', time: '22:00' }).key, 'supper');

  assert.equal(QUICK_PACKAGE_PRESETS.length, 3);
  assert.ok(formatMoneyCents(24900).includes('249,00'));

  const paidMsg = buildQuickSaleWhatsAppMessage({
    studentName: 'Maria Silva',
    packageTitle: 'Combo Treino + Nutrição',
    totalCents: 24900,
    paymentDone: true,
    portalUrl: 'https://exemplo.test/fitness/store/treinos',
  });
  assert.ok(paidMsg.includes('Maria'));
  assert.ok(paidMsg.includes('Pagamento já confirmado'));
  assert.ok(paidMsg.includes('https://exemplo.test/fitness/store/treinos'));

  const pixMsg = buildQuickSaleWhatsAppMessage({
    studentName: 'João Souza',
    packageTitle: 'Acompanhamento',
    totalCents: 14900,
    paymentDone: false,
    portalUrl: 'https://exemplo.test/fitness/store/treinos',
    pixCode: '000201PIX',
  });
  assert.ok(pixMsg.includes('000201PIX'));

  const partnerMsg = buildPartnerNotifyWhatsAppMessage({
    partnerName: 'Ana Nutri',
    studentName: 'Maria Silva',
    packageTitle: 'Combo Treino + Nutrição',
    partnerShareCents: 9960,
    goalLabel: 'Emagrecer com saúde',
    intakeSummary: '3x por semana',
    pixConfirmed: true,
  });
  assert.ok(partnerMsg.includes('Ana'));
  assert.ok(partnerMsg.includes('Maria Silva'));
  assert.ok(partnerMsg.includes('99,60'));
});

test('officeModel exposes partners route and computes fitnessCash without duplicating origins', () => {
  assert.equal(officePaths.partners, '/admin/fitness/parceria');
  assert.equal(officeTitles.partners, 'Parceria e combos');
  assert.equal(officeArea('/admin/fitness/parceria', '', ''), 'partners');
  assert.equal(officeArea('/admin/fitness', '', '#treinos'), 'training');
  assert.equal(isFitnessOffice({ profile: { primary_segment: 'fitness' } }, 'owner', false), true);
  assert.equal(isFitnessOffice({ profile: { primary_segment: 'fitness' } }, 'owner', true), false);

  const cash = fitnessCash(
    [
      { id: 'o1', state: 'paid', price_cents: 10000 },
      { id: 'o1', state: 'paid', price_cents: 10000 },
      { id: 'o2', state: 'pending', price_cents: 5000 },
    ],
    [
      { id: 'e1', direction: 'income', status: 'paid', amount: 25 },
      { id: 'e2', direction: 'expense', status: 'paid', amount: 40 },
    ],
  );
  assert.equal(cash.received, 125);
  assert.equal(cash.pending, 50);
  assert.equal(cash.expenses, 40);
  assert.equal(cash.result, 85);
});

test('migration 20261204222336 enforces security, tenant FKs, RLS and zero FloriWeb mutations', () => {
  const sql = readText('supabase/migrations/20261204222336_food_fitness_partner_combos_and_intake.sql');
  assert.ok(/\bbegin;/i.test(sql));
  assert.ok(/\bcommit;/i.test(sql));

  for (const table of [
    'public.food_fitness_partner_links',
    'public.food_fitness_combo_orders',
    'public.food_fitness_student_intake',
  ]) {
    assert.ok(sql.includes(`alter table ${table} enable row level security;`), `Missing RLS on ${table}`);
  }

  assert.ok(/revoke all on public\.food_fitness_partner_links, public\.food_fitness_combo_orders, public\.food_fitness_student_intake from public, anon;/i.test(sql));
  assert.ok(/foreign key \(partner_link_id, store_id\) references public\.food_fitness_partner_links\(id, store_id\)/i.test(sql));
  assert.ok(/foreign key \(client_id, store_id\) references public\.food_business_clients\(id, store_id\)/i.test(sql));
  assert.ok(/foreign key \(offer_id, store_id\) references public\.food_fitness_offers\(id, store_id\)/i.test(sql));

  const searchPathMatches = sql.match(/set search_path\s*=\s*public,\s*pg_temp/gi) || [];
  assert.equal(searchPathMatches.length, 2, 'Both RPCs must lock search_path');

  const floriwebMutation = /\b(?:create\s+table|alter\s+table|drop\s+table|insert\s+into|update|delete\s+from)\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?(?:stores|store_users|products|orders|plans|store_subscriptions)\b/i;
  assert.equal(floriwebMutation.test(sql), false, 'Migration must never mutate FloriWeb tables');
});

test('all relative TS/TSX/CSS imports resolve on disk and portal/UI contracts are preserved', () => {
  const touchedSourceFiles = [
    'src/components/ui/UserProfileMenu.tsx',
    'src/components/ui/user-profile-menu.css',
    'src/layouts/AdminLayout.tsx',
    'src/layouts/MasterLayout.tsx',
    'src/platform/ProfessionalPortal.tsx',
    'src/pages/fitness/FitnessStudentPortal.tsx',
    'src/fitness/fitnessDidacticCatalog.ts',
    'src/services/fitnessPartnerComboApi.ts',
    'src/fitness/officeModel.ts',
    'src/fitness/fitness-didactic-mobile.css',
    'src/fitness/FitnessIntakeCard.tsx',
    'src/fitness/FitnessQuickSaleModal.tsx',
    'src/fitness/FitnessPartnerHub.tsx',
    'src/fitness/FitnessOffice.tsx',
    'src/fitness/FitnessOfficePeople.tsx',
    'src/fitness/FitnessExpressStorefront.tsx',
    'src/pages/store/Home.tsx',
    'src/fitness/nutritionPdf.tsx',
    'src/fitness/FitnessNutritionPdfButton.tsx',
    'src/platform/FitnessWorkoutSession.tsx',
    'src/platform/FitnessMealView.tsx',
    'src/platform/FitnessNutrition.tsx',
    'src/pages/fitness/FitnessStudentToday.tsx',
    'src/pages/fitness/FitnessStudentWorkspace.tsx',
  ];

  const importRegex = /(?:from\s+['"](\.[^'"]+)['"]|import\s+['"](\.[^'"]+)['"])/g;
  for (const relPath of touchedSourceFiles) {
    const code = readText(relPath);
    for (const match of code.matchAll(importRegex)) {
      const specifier = match[1] || match[2];
      assert.ok(
        resolveRelativeImport(relPath, specifier),
        `Broken relative import "${specifier}" in ${relPath}`,
      );
    }
  }

  const profileMenuCode = readText('src/components/ui/UserProfileMenu.tsx');
  assert.ok(profileMenuCode.includes("className = 'admin-user'"));
  assert.ok(profileMenuCode.includes('<strong>{title}</strong>'));
  assert.ok(profileMenuCode.includes('role="menu"'));

  for (const portalFile of [
    'src/layouts/AdminLayout.tsx',
    'src/layouts/MasterLayout.tsx',
    'src/platform/ProfessionalPortal.tsx',
    'src/pages/fitness/FitnessStudentPortal.tsx',
  ]) {
    const portalCode = readText(portalFile);
    assert.ok(portalCode.includes('UserProfileMenu'), `Missing UserProfileMenu in ${portalFile}`);
    assert.ok(/onLogout=\{/.test(portalCode), `Missing onLogout handler on UserProfileMenu in ${portalFile}`);
  }

  const expressCode = readText('src/fitness/FitnessExpressStorefront.tsx');
  for (const forbidden of ['Adicionar ao carrinho', 'Comprar agora', 'R$ 49,00', 'R$ 120,00', '>Área do aluno<']) {
    assert.equal(expressCode.includes(forbidden), false, `Forbidden storefront text found: ${forbidden}`);
  }

  const workoutCode = readText('src/platform/FitnessWorkoutSession.tsx');
  for (const required of [
    'Iniciar treino com histórico',
    'Carga usada (kg, opcional)',
    'Repetições feitas',
    'Registrar série ',
    'Fiz a série ',
  ]) {
    assert.ok(workoutCode.includes(required), `Missing workout session contract label: ${required}`);
  }

  const nutritionCode = readText('src/platform/FitnessNutrition.tsx');
  for (const required of [
    'Aluno autorizado',
    'Título do plano',
    'Validade',
    'Adicionar refeição/dia',
    'Salvar rascunho alimentar',
    'Confira os campos obrigatórios da refeição indicada.',
  ]) {
    assert.ok(nutritionCode.includes(required), `Missing nutrition editor contract label: ${required}`);
  }

  const mealViewCode = readText('src/platform/FitnessMealView.tsx');
  assert.ok(mealViewCode.includes('Ver trocas permitidas'));
  assert.ok(mealViewCode.includes('Fiz esta refeição'));
});

test('goalToQuickTemplateIds, buildOneClickStudentWelcomeMessage and quickCode invite links work', async () => {
  const { goalToQuickTemplateIds, buildOneClickStudentWelcomeMessage } = await import(
    '../src/fitness/fitnessDidacticCatalog.ts'
  );
  const { buildStudentPortalInviteLink, FITNESS_WORKOUT_TEMPLATES } = await import(
    '../src/fitness/workoutQuickPresets.ts'
  );

  assert.equal(FITNESS_WORKOUT_TEMPLATES.some((t) => t.id === 'fat_loss_metabolic'), true);

  const emagrecimento = goalToQuickTemplateIds('emagrecimento');
  assert.equal(emagrecimento.workoutTemplateId, 'fat_loss_metabolic');
  assert.equal(emagrecimento.nutritionTemplateId, 'emagrecimento_leve');

  const forca = goalToQuickTemplateIds('forca_massa');
  assert.equal(forca.workoutTemplateId, 'abc_hypertrophy');
  assert.equal(forca.nutritionTemplateId, 'massa_muscular');

  const quickUrl = buildStudentPortalInviteLink('https://vendeweb.test', 'loja-1', 'treinos', 'ABC123');
  assert.equal(quickUrl, 'https://vendeweb.test/fitness/loja-1/treinos?ficha=ABC123');

  const welcome = buildOneClickStudentWelcomeMessage({
    studentName: 'João Pedro',
    workoutTitle: 'Emagrecimento (Treino A/B)',
    nutritionTitle: 'Cardápio Emagrecimento',
    portalUrl: quickUrl,
  });
  assert.ok(welcome.includes('João'));
  assert.ok(welcome.includes('Emagrecimento (Treino A/B)'));
  assert.ok(welcome.includes('Cardápio Emagrecimento'));
  assert.ok(welcome.includes('ficha=ABC123'));
});

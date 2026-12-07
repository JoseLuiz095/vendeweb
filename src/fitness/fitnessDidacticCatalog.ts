import type { Meal, NutritionPlan } from '../services/fitnessNutritionApi';

export type StudentIntakeData = {
  primary_goal: string;
  experience_level: string;
  weekly_days: number | null;
  joint_cares: string[];
  dietary_tags: string[];
  routine_meals: string[];
  water_cups_goal: number;
  short_note: string;
  updated_by_role: 'professional' | 'student';
  updated_at?: string;
};

export const EMPTY_STUDENT_INTAKE: StudentIntakeData = {
  primary_goal: '',
  experience_level: '',
  weekly_days: 3,
  joint_cares: [],
  dietary_tags: [],
  routine_meals: ['Café da manhã', 'Almoço', 'Lanche da tarde', 'Jantar'],
  water_cups_goal: 8,
  short_note: '',
  updated_by_role: 'professional',
};

export const INTAKE_GOALS = [
  { id: 'emagrecimento', label: 'Emagrecer com saúde', icon: '🔥' },
  { id: 'forca_massa', label: 'Ganhar força e massa', icon: '💪' },
  { id: 'disposicao', label: 'Mais disposição e saúde', icon: '🌿' },
  { id: 'mobilidade', label: 'Dor / mobilidade / 60+', icon: '🦴' },
] as const;

export const INTAKE_EXPERIENCE = [
  { id: 'iniciante', label: 'Começando agora', hint: 'Nunca treinou ou está parado há meses' },
  { id: 'intermediario', label: 'Já treino às vezes', hint: 'Conhece os aparelhos básicos' },
  { id: 'avancado', label: 'Treino firme', hint: 'Treina há mais de 6 meses direto' },
] as const;

export const INTAKE_DAYS = [2, 3, 4, 5, 6] as const;

export const INTAKE_JOINT_CARES = [
  { id: 'sem_restricao', label: 'Sem dores no momento' },
  { id: 'joelho', label: 'Cuidado com joelho' },
  { id: 'lombar', label: 'Cuidado com coluna / lombar' },
  { id: 'ombro', label: 'Cuidado com ombro' },
  { id: 'pressao_coracao', label: 'Atenção à pressão / coração' },
] as const;

export const INTAKE_DIET_TAGS = [
  { id: 'sem_restricao', label: 'Come de tudo' },
  { id: 'sem_lactose', label: 'Evita leite / lactose' },
  { id: 'sem_gluten', label: 'Evita glúten / trigo' },
  { id: 'vegetariano', label: 'Sem carnes / vegetariano' },
  { id: 'diabetes', label: 'Controle de açúcar' },
  { id: 'pratico', label: 'Quer comida simples do dia a dia' },
] as const;

export const INTAKE_ROUTINE_MEALS = [
  { id: 'Café da manhã', label: 'Café da manhã', icon: '☕' },
  { id: 'Lanche da manhã', label: 'Lanche manhã', icon: '🍎' },
  { id: 'Almoço', label: 'Almoço', icon: '🍽️' },
  { id: 'Lanche da tarde', label: 'Lanche tarde', icon: '🍌' },
  { id: 'Jantar', label: 'Jantar', icon: '🍲' },
  { id: 'Ceia', label: 'Ceia leve', icon: '🌙' },
] as const;

export function isIntakeFilled(intake: StudentIntakeData | null | undefined): boolean {
  if (!intake) return false;
  return Boolean(
    intake.primary_goal ||
      intake.experience_level ||
      intake.joint_cares.length ||
      intake.dietary_tags.length ||
      intake.short_note.trim(),
  );
}

export function summarizeIntake(intake: StudentIntakeData): {
  headline: string;
  tags: string[];
  waterLabel: string;
} {
  const goalLabel = INTAKE_GOALS.find((g) => g.id === intake.primary_goal)?.label || 'Objetivo não definido';
  const expLabel = INTAKE_EXPERIENCE.find((e) => e.id === intake.experience_level)?.label || '';
  const daysLabel = intake.weekly_days ? `${intake.weekly_days}x por semana` : '';
  const headline = [goalLabel, expLabel, daysLabel].filter(Boolean).join(' · ');

  const careTags = intake.joint_cares.map(
    (id) => INTAKE_JOINT_CARES.find((item) => item.id === id)?.label || id,
  );
  const dietTags = intake.dietary_tags.map(
    (id) => INTAKE_DIET_TAGS.find((item) => item.id === id)?.label || id,
  );

  return {
    headline,
    tags: [...careTags, ...dietTags],
    waterLabel: `Meta de água: ${intake.water_cups_goal || 8} copos/dia`,
  };
}

export const PARTNER_SPLIT_PRESETS = [
  { label: '50% Personal / 50% Nutri', partnerBps: 5000, storeLabel: 'Meio a meio' },
  { label: '60% Personal / 40% Nutri', partnerBps: 4000, storeLabel: '60 / 40' },
  { label: '70% Personal / 30% Nutri', partnerBps: 3000, storeLabel: '70 / 30' },
  { label: '100% Parceira(o)', partnerBps: 10000, storeLabel: 'Repasse total' },
] as const;

export function calculateComboSplit(totalCents: number, partnerSplitBps: number): {
  totalCents: number;
  storeShareCents: number;
  partnerShareCents: number;
  storePct: number;
  partnerPct: number;
} {
  const safeTotal = Number.isFinite(totalCents) && totalCents > 0 ? Math.round(totalCents) : 0;
  const safeBps = Number.isFinite(partnerSplitBps)
    ? Math.max(0, Math.min(10000, Math.round(partnerSplitBps)))
    : 0;
  const partnerShareCents = Math.round((safeTotal * safeBps) / 10000);
  const storeShareCents = safeTotal - partnerShareCents;
  return {
    totalCents: safeTotal,
    storeShareCents,
    partnerShareCents,
    partnerPct: Math.round((safeBps / 100) * 10) / 10,
    storePct: Math.round(((10000 - safeBps) / 100) * 10) / 10,
  };
}

export type QuickPackageKind = 'combo' | 'training' | 'nutrition';

export const QUICK_PACKAGE_PRESETS: Array<{
  id: QuickPackageKind;
  label: string;
  subtitle: string;
  defaultPriceCents: number;
  badge: string;
}> = [
  {
    id: 'combo',
    label: 'Combo Treino + Nutrição',
    subtitle: 'Personal monta o treino e Nutricionista entrega o cardápio',
    defaultPriceCents: 24900,
    badge: 'Mais vendido',
  },
  {
    id: 'training',
    label: 'Acompanhamento de Treino',
    subtitle: 'Ficha personalizada no celular + suporte do personal',
    defaultPriceCents: 14900,
    badge: 'Só Personal',
  },
  {
    id: 'nutrition',
    label: 'Plano Alimentar',
    subtitle: 'Cardápio prático + trocas permitidas pela nutricionista',
    defaultPriceCents: 14900,
    badge: 'Só Nutri',
  },
];

export type NutritionQuickTemplate = {
  id: string;
  label: string;
  summary: string;
  title: string;
  notes: string;
  meals: Meal[];
};

export const NUTRITION_QUICK_TEMPLATES: NutritionQuickTemplate[] = [
  {
    id: 'reeducacao_4_refeicoes',
    label: 'Reeducação Prática (4 refeições)',
    summary: 'Comida simples do dia a dia com medidas caseiras e trocas fáceis',
    title: 'Plano Alimentar Prático · 4 Refeições',
    notes: 'Beba água ao longo do dia. Se precisar trocar um alimento, toque em "Ver trocas permitidas".',
    meals: [
      {
        day: 'Diário',
        name: 'Café da manhã',
        time: '07:30',
        instructions: 'Prepare os ovos mexidos com pouco óleo e sirva com o pão ou cuscuz.',
        seasonings: 'Sal moderado, orégano a gosto.',
        items: [
          {
            name: 'Pão francês ou integral',
            group: 'Carboidrato',
            amount: 50,
            unit: 'g',
            weight_state: 'prepared',
            household_measure: '1 unidade média (ou 2 fatias de forma)',
            alternatives: '4 colheres de sopa de cuscuz cozido OU 1 tapioca média (3 colheres de goma)',
          },
          {
            name: 'Ovo mexido',
            group: 'Proteína',
            amount: 2,
            unit: 'unit',
            weight_state: 'cooked',
            household_measure: '2 ovos inteiros',
            alternatives: '2 fatias médias de queijo minas padrão OU 3 colheres de sopa de frango desfiado',
          },
          {
            name: 'Banana prata ou maçã',
            group: 'Fruta',
            amount: 1,
            unit: 'unit',
            weight_state: 'raw',
            household_measure: '1 unidade média',
            alternatives: '1 fatia média de mamão OU 1 laranja',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Almoço',
        time: '12:30',
        instructions: 'Comece pela salada. Monte o prato com arroz, feijão e a carne grelhada.',
        seasonings: 'Azeite (1 fio), alho, cebola, limão e ervas naturais.',
        items: [
          {
            name: 'Arroz branco ou integral cozido',
            group: 'Carboidrato',
            amount: 120,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '4 colheres de sopa cheias',
            alternatives: '120 g de batata-inglesa ou mandioca cozida OU 4 colheres de sopa de macarrão cozido',
          },
          {
            name: 'Feijão cozido',
            group: 'Leguminosa',
            amount: 80,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 concha média rasa (com caldo)',
            alternatives: '1 concha rasa de lentilha ou grão-de-bico cozido',
          },
          {
            name: 'Peito de frango grelhado',
            group: 'Proteína',
            amount: 120,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 filé médio do tamanho da palma da mão',
            alternatives: '120 g de patinho moído/bife grelhado OU 140 g de tilápia grelhada OU 3 ovos cozidos',
          },
          {
            name: 'Salada de alface, tomate e cenoura',
            group: 'Legumes e verduras',
            amount: 100,
            unit: 'g',
            weight_state: 'raw',
            household_measure: '1 prato de sobremesa bem cheio',
            alternatives: 'Couve, repolho, pepino ou abobrinha refogada à vontade',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Lanche da tarde',
        time: '16:00',
        instructions: 'Lanche rápido para manter a energia antes ou depois do treino.',
        seasonings: 'Canela em pó opcional.',
        items: [
          {
            name: 'Iogurte natural ou leite desnatado',
            group: 'Lácteo / Proteína',
            amount: 170,
            unit: 'g',
            weight_state: 'prepared',
            household_measure: '1 potinho individual (ou 1 copo americano)',
            alternatives: '1 copo de leite vegetal sem açúcar + 1 ovo cozido ou 2 fatias de queijo',
          },
          {
            name: 'Aveia em flocos',
            group: 'Fibras',
            amount: 20,
            unit: 'g',
            weight_state: 'raw',
            household_measure: '2 colheres de sopa rasas',
            alternatives: '2 colheres de sopa de granola sem açúcar OU 1 fatia de pão integral',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Jantar',
        time: '20:00',
        instructions: 'Refeição leve e completa para encerrar o dia sem pesar.',
        seasonings: 'Ervas naturais, pouco sal e 1 fio de azeite.',
        items: [
          {
            name: 'Batata cozida ou arroz cozido',
            group: 'Carboidrato',
            amount: 100,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '3 colheres de sopa cheias',
            alternatives: '2 fatias de pão integral (sanduíche natural) OU 1 cuscuz pequeno',
          },
          {
            name: 'Carne magra, frango ou peixe',
            group: 'Proteína',
            amount: 120,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 filé médio (ou 2 ovos + 1 fatia de queijo)',
            alternatives: 'Omelete com 2 ovos + legumes picados',
          },
        ],
      },
    ],
  },
  {
    id: 'emagrecimento_leve',
    label: 'Emagrecimento Simples (4 refeições)',
    summary: 'Foco em saciedade com proteína + legumes fáceis de achar no mercado',
    title: 'Plano Emagrecimento Simples',
    notes: 'Priorize mastigar devagar e bater a meta de água do dia.',
    meals: [
      {
        day: 'Diário',
        name: 'Café da manhã',
        time: '07:30',
        instructions: 'Ovos com fruta ou 1 fatia de pão integral.',
        seasonings: 'Sal leve.',
        items: [
          {
            name: 'Ovo cozido ou mexido',
            group: 'Proteína',
            amount: 2,
            unit: 'unit',
            weight_state: 'cooked',
            household_measure: '2 unidades',
            alternatives: '2 fatias de queijo branco OU 3 colheres de sopa de atum/frango desfiado',
          },
          {
            name: 'Mamão ou melão picado',
            group: 'Fruta',
            amount: 150,
            unit: 'g',
            weight_state: 'raw',
            household_measure: '1 fatia média (ou 1 xícara)',
            alternatives: '1 maçã média OU 1 pera OU 10 morangos',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Almoço',
        time: '12:30',
        instructions: 'Metade do prato de salada/legumes, 1/4 proteína e 1/4 arroz + feijão.',
        seasonings: 'Limão, vinagre, alho e 1 colher de chá de azeite.',
        items: [
          {
            name: 'Arroz cozido',
            group: 'Carboidrato',
            amount: 90,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '3 colheres de sopa',
            alternatives: '90 g de batata-doce ou abóbora cabotiá cozida',
          },
          {
            name: 'Feijão carioca ou preto',
            group: 'Leguminosa',
            amount: 70,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 concha pequena',
            alternatives: '1 concha pequena de grão-de-bico',
          },
          {
            name: 'Frango ou carne magra grelhada',
            group: 'Proteína',
            amount: 130,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 filé médio grande',
            alternatives: '150 g de peixe assado/grelhado OU 3 ovos',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Lanche da tarde',
        time: '16:00',
        instructions: 'Fruta + proteína prática.',
        seasonings: '',
        items: [
          {
            name: 'Banana ou maçã',
            group: 'Fruta',
            amount: 1,
            unit: 'unit',
            weight_state: 'raw',
            household_measure: '1 unidade média',
            alternatives: '1 mexerica/tangerina OU 1 fatia de abacaxi',
          },
          {
            name: 'Queijo minas ou iogurte desnatado',
            group: 'Proteína',
            amount: 45,
            unit: 'g',
            weight_state: 'prepared',
            household_measure: '2 fatias médias de queijo (ou 1 iogurte)',
            alternatives: '1 ovo cozido + café sem açúcar',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Jantar',
        time: '19:30',
        instructions: 'Proteína + legumes cozidos ou salada colorida.',
        seasonings: 'Ervas secas, limão, sal moderado.',
        items: [
          {
            name: 'Frango desfiado ou omelete',
            group: 'Proteína',
            amount: 130,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '5 colheres de sopa bem cheias (ou 2 a 3 ovos)',
            alternatives: '1 lata de atum em água escorrido OU 1 filé de peixe',
          },
          {
            name: 'Legumes variados (brócolis, cenoura, abobrinha)',
            group: 'Legumes',
            amount: 150,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 prato fundo raso ou 5 colheres de sopa',
            alternatives: 'Salada verde completa com tomate e pepino',
          },
        ],
      },
    ],
  },
  {
    id: 'ganho_massa_pratico',
    label: 'Ganho de Massa Prático (4 refeições)',
    summary: 'Porções maiores de arroz, ovos e proteínas acessíveis',
    title: 'Plano Ganho de Massa e Força',
    notes: 'Mantenha todas as refeições no horário próximo ao combinado e capriche na hidratação.',
    meals: [
      {
        day: 'Diário',
        name: 'Café da manhã',
        time: '07:30',
        instructions: 'Pão com ovos mexidos + fruta com aveia.',
        seasonings: 'Sal moderado.',
        items: [
          {
            name: 'Pão francês ou pão de forma',
            group: 'Carboidrato',
            amount: 75,
            unit: 'g',
            weight_state: 'prepared',
            household_measure: '1 pão e meio (ou 3 fatias de pão de forma)',
            alternatives: '6 colheres de sopa de cuscuz OU 1 tapioca grande',
          },
          {
            name: 'Ovo inteiro',
            group: 'Proteína',
            amount: 3,
            unit: 'unit',
            weight_state: 'cooked',
            household_measure: '3 ovos inteiros',
            alternatives: '2 ovos + 2 fatias de queijo mussarela/minas',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Almoço',
        time: '12:30',
        instructions: 'Prato reforçado com arroz, feijão e carne.',
        seasonings: 'Azeite, alho e cebola.',
        items: [
          {
            name: 'Arroz cozido',
            group: 'Carboidrato',
            amount: 180,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '6 colheres de sopa bem cheias',
            alternatives: '180 g de macarrão cozido OU 200 g de purê de batata',
          },
          {
            name: 'Feijão cozido',
            group: 'Leguminosa',
            amount: 100,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 concha cheia',
            alternatives: '1 concha de lentilha cozida',
          },
          {
            name: 'Peito de frango ou carne bovina magra',
            group: 'Proteína',
            amount: 150,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 filé grande (ou 6 colheres de carne moída)',
            alternatives: '160 g de sobrecoxa sem pele assada OU 160 g de peixe',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Lanche da tarde',
        time: '16:30',
        instructions: 'Vitamina ou pão com pasta/frango para pré-treino.',
        seasonings: 'Canela a gosto.',
        items: [
          {
            name: 'Banana prata',
            group: 'Fruta',
            amount: 2,
            unit: 'unit',
            weight_state: 'raw',
            household_measure: '2 unidades médias',
            alternatives: '2 fatias de pão com 1 colher de pasta de amendoim',
          },
          {
            name: 'Leite ou iogurte + aveia',
            group: 'Proteína / Fibra',
            amount: 250,
            unit: 'ml',
            weight_state: 'prepared',
            household_measure: '1 copo grande + 3 colheres de sopa de aveia',
            alternatives: '1 dose de whey com água + 3 colheres de aveia',
          },
        ],
      },
      {
        day: 'Diário',
        name: 'Jantar',
        time: '20:30',
        instructions: 'Repetir combinação prática do almoço em porção confortável.',
        seasonings: 'Temperos naturais.',
        items: [
          {
            name: 'Arroz ou batata cozida',
            group: 'Carboidrato',
            amount: 150,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '5 colheres de sopa cheias',
            alternatives: '150 g de mandioca/aipim cozido',
          },
          {
            name: 'Frango, carne ou ovos',
            group: 'Proteína',
            amount: 140,
            unit: 'g',
            weight_state: 'cooked',
            household_measure: '1 filé grande (ou 3 ovos + 1 fatia de queijo)',
            alternatives: 'Sanduíche com 2 pães + 120 g de frango desfiado',
          },
        ],
      },
    ],
  },
];

export function applyNutritionTemplate(plan: NutritionPlan, templateId: string): NutritionPlan {
  const template = NUTRITION_QUICK_TEMPLATES.find((item) => item.id === templateId);
  if (!template) return plan;
  return {
    ...plan,
    title: plan.title.trim() ? plan.title : template.title,
    notes: plan.notes.trim() ? plan.notes : template.notes,
    meals: template.meals.map((meal) => ({
      ...meal,
      items: meal.items.map((item) => ({ ...item })),
    })),
  };
}

export function classifyMealSlot(meal: Pick<Meal, 'name' | 'time'>): {
  key: string;
  icon: string;
  shortLabel: string;
} {
  const normalized = meal.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/cafe|desjejum|manha/.test(normalized) && !/lanche/.test(normalized)) {
    return { key: 'breakfast', icon: '☕', shortLabel: 'Café' };
  }
  if (/almoco/.test(normalized)) {
    return { key: 'lunch', icon: '🍽️', shortLabel: 'Almoço' };
  }
  if (/jantar|janta/.test(normalized)) {
    return { key: 'dinner', icon: '🍲', shortLabel: 'Jantar' };
  }
  if (/ceia|noite/.test(normalized)) {
    return { key: 'supper', icon: '🌙', shortLabel: 'Ceia' };
  }
  if (/lanche|pre|pos|tarde/.test(normalized)) {
    return { key: 'snack', icon: '🍌', shortLabel: meal.name.length <= 16 ? meal.name : 'Lanche' };
  }
  return { key: 'other', icon: '🥗', shortLabel: meal.name.slice(0, 18) || 'Refeição' };
}

export function formatMoneyCents(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    (Number.isFinite(cents) ? cents : 0) / 100,
  );
}

export function buildQuickSaleWhatsAppMessage(input: {
  studentName: string;
  packageTitle: string;
  totalCents: number;
  paymentDone: boolean;
  portalUrl: string;
  pixCode?: string;
}): string {
  const firstName = input.studentName.trim().split(/\s+/)[0] || 'tudo bem';
  const amountText = formatMoneyCents(input.totalCents);
  const lines = [
    `Olá, ${firstName}! Seu pacote *${input.packageTitle}* (${amountText}) foi registrado.`,
  ];
  if (input.paymentDone) {
    lines.push('Pagamento já confirmado ✅');
  } else if (input.pixCode?.trim()) {
    lines.push(`Para pagar no Pix, copie o código abaixo e confira o titular:\n${input.pixCode.trim()}`);
  } else {
    lines.push('Assim que confirmar o pagamento, já seguimos com a entrega da sua ficha.');
  }
  lines.push(`Acesse aqui com seu celular para ver seu espaço, treino e alimentação:\n${input.portalUrl}`);
  return lines.join('\n\n');
}

export function buildPartnerNotifyWhatsAppMessage(input: {
  partnerName: string;
  studentName: string;
  packageTitle: string;
  partnerShareCents: number;
  goalLabel?: string;
  intakeSummary?: string;
  pixConfirmed: boolean;
}): string {
  const firstName = input.partnerName.trim().split(/\s+/)[0] || 'parceira(o)';
  const lines = [
    `Olá, ${firstName}! Novo combo fechado: *${input.packageTitle}*`,
    `Aluno(a): *${input.studentName}*`,
    `Sua parte prevista: *${formatMoneyCents(input.partnerShareCents)}* (${input.pixConfirmed ? 'Pagamento já recebido' : 'Aguardando Pix do aluno'})`,
  ];
  if (input.goalLabel) lines.push(`Objetivo: ${input.goalLabel}`);
  if (input.intakeSummary) lines.push(`Resumo da ficha: ${input.intakeSummary}`);
  lines.push('Você já pode conferir os detalhes e acompanhar a entrega nutricional no painel.');
  return lines.join('\n');
}

export function goalToQuickTemplateIds(goalId: string): {
  workoutTemplateId: 'fullbody_adaptation' | 'ab_upper_lower' | 'abc_hypertrophy' | 'fat_loss_metabolic' | 'conditioning_home';
  nutritionTemplateId: string;
  shortGoalLabel: string;
} {
  switch (goalId) {
    case 'emagrecimento':
      return {
        workoutTemplateId: 'fat_loss_metabolic',
        nutritionTemplateId: 'emagrecimento_leve',
        shortGoalLabel: 'Emagrecimento',
      };
    case 'forca_massa':
      return {
        workoutTemplateId: 'abc_hypertrophy',
        nutritionTemplateId: 'massa_muscular',
        shortGoalLabel: 'Hipertrofia e Força',
      };
    case 'mobilidade':
      return {
        workoutTemplateId: 'fullbody_adaptation',
        nutritionTemplateId: 'reeducacao_4_refeicoes',
        shortGoalLabel: 'Adaptação e Mobilidade',
      };
    default:
      return {
        workoutTemplateId: 'ab_upper_lower',
        nutritionTemplateId: 'reeducacao_4_refeicoes',
        shortGoalLabel: 'Saúde e Disposição',
      };
  }
}

export function buildOneClickStudentWelcomeMessage(input: {
  studentName: string;
  workoutTitle?: string;
  nutritionTitle?: string;
  portalUrl: string;
}): string {
  const firstName = input.studentName.trim().split(/\s+/)[0] || 'tudo bem';
  const items = [
    input.workoutTitle ? `Treino: *${input.workoutTitle}*` : '',
    input.nutritionTitle ? `Cardápio: *${input.nutritionTitle}*` : '',
  ].filter(Boolean);
  const lines = [
    `Olá, ${firstName}! Já deixei seu acompanhamento preparado.`,
    ...(items.length ? [items.join('\n')] : []),
    `Toque no link abaixo para abrir sua ficha direto no celular:\n${input.portalUrl}`,
  ];
  return lines.join('\n\n');
}


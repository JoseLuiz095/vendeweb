import type { FitnessExercise, FitnessWorkout } from '../services/fitnessApi';

export type FitnessExercisePresetId = 'hypertrophy' | 'strength' | 'endurance' | 'adaptation';

export type FitnessExercisePreset = {
  id: FitnessExercisePresetId;
  label: string;
  shortLabel: string;
  sets: number;
  repetitions: string;
  rest_seconds: number;
  load_or_effort: string;
  instructions: string;
  alternative: string;
};

export type FitnessTemplateId =
  | 'fullbody_adaptation'
  | 'ab_upper_lower'
  | 'abc_hypertrophy'
  | 'fat_loss_metabolic'
  | 'conditioning_home';

export type FitnessTemplateExerciseSeed = {
  day: string;
  name: string;
  media_key: string;
  sets: number;
  repetitions: string;
  rest_seconds: number;
  load_or_effort: string;
  instructions: string;
  alternative: string;
};

export type FitnessWorkoutTemplate = {
  id: FitnessTemplateId;
  label: string;
  summary: string;
  title: string;
  level: FitnessWorkout['level'];
  description: string;
  exercises: FitnessTemplateExerciseSeed[];
};

export type AssessmentMeasurementPreset = {
  id: 'basic' | 'perimetry' | 'bodycomp';
  label: string;
  fields: { name: string; unit: string }[];
};

export type GoLiveChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  actionLabel: string;
  to: string;
};

export type GoLiveChecklistResult = {
  items: GoLiveChecklistItem[];
  doneCount: number;
  pendingCount: number;
};

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function isWithinEditDistanceOne(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;

  if (la === lb) {
    let diffs = 0;
    let firstDiff = -1;
    let secondDiff = -1;
    for (let i = 0; i < la; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        if (diffs === 1) firstDiff = i;
        else if (diffs === 2) secondDiff = i;
        else return false;
      }
    }
    if (diffs <= 1) return true;
    return secondDiff === firstDiff + 1 && a[firstDiff] === b[secondDiff] && a[secondDiff] === b[firstDiff];
  }

  const shorter = la < lb ? a : b;
  const longer = la < lb ? b : a;
  let si = 0;
  let li = 0;
  let skipped = false;
  while (si < shorter.length && li < longer.length) {
    if (shorter[si] === longer[li]) {
      si++;
      li++;
    } else if (skipped) {
      return false;
    } else {
      skipped = true;
      li++;
    }
  }
  return true;
}

export function matchFitnessExercises<T extends { label: string; group: string }>(
  items: readonly T[],
  query: string,
  group = '',
  includeUnreviewed = false,
): T[] {
  const normQuery = normalizeSearchText(query);
  const filtered = items.filter(
    item => (includeUnreviewed || !item.label.endsWith('(ES)')) && (!group || item.group === group),
  );
  if (!normQuery) return filtered;

  const compactQuery = normQuery.replace(/\s+/g, '');
  const queryTokens = normQuery.split(' ').filter(Boolean);
  const scored: { item: T; score: number; index: number }[] = [];

  for (let i = 0; i < filtered.length; i++) {
    const item = filtered[i];
    const normLabel = normalizeSearchText(item.label);
    const normGroup = normalizeSearchText(item.group);
    const normFull = `${normLabel} ${normGroup}`;

    if (normLabel.startsWith(normQuery)) {
      scored.push({ item, score: 0, index: i });
      continue;
    }
    if (normFull.includes(normQuery)) {
      scored.push({ item, score: 1, index: i });
      continue;
    }

    const compactLabel = normLabel.replace(/\s+/g, '');
    if (compactQuery.length >= 4 && compactLabel.includes(compactQuery)) {
      scored.push({ item, score: 2, index: i });
      continue;
    }

    const labelWords = normLabel.split(' ').filter(Boolean);
    const fullWords = normFull.split(' ').filter(Boolean);
    const adjacentPairs: string[] = [];
    for (let w = 0; w < labelWords.length - 1; w++) {
      adjacentPairs.push(labelWords[w] + labelWords[w + 1]);
    }

    let tokenScore = 0;
    let allMatched = true;

    for (const qt of queryTokens) {
      if (normFull.includes(qt)) {
        tokenScore += 1;
        continue;
      }
      if (qt.length >= 4) {
        const fuzzyWord =
          fullWords.some(word => isWithinEditDistanceOne(qt, word) || (word.length > qt.length && isWithinEditDistanceOne(qt, word.slice(0, qt.length)))) ||
          adjacentPairs.some(pair => isWithinEditDistanceOne(qt, pair));
        if (fuzzyWord) {
          tokenScore += 3;
          continue;
        }
      }
      allMatched = false;
      break;
    }

    if (allMatched) {
      scored.push({ item, score: 2 + tokenScore, index: i });
    }
  }

  scored.sort((a, b) => a.score - b.score || a.index - b.index);
  return scored.map(entry => entry.item);
}

export const FITNESS_EXERCISE_PRESETS: readonly FitnessExercisePreset[] = [
  {
    id: 'hypertrophy',
    label: 'Hipertrofia (3×10–12 · 60s)',
    shortLabel: 'Hipertrofia',
    sets: 3,
    repetitions: '10 a 12',
    rest_seconds: 60,
    load_or_effort: 'Moderada a intensa (RPE 7–8)',
    instructions: 'Controle a fase excêntrica, mantenha a postura e execute em amplitude confortável.',
    alternative: 'Ajustar carga ou trocar por aparelho equivalente conforme avaliação.',
  },
  {
    id: 'strength',
    label: 'Força (4×6–8 · 90s)',
    shortLabel: 'Força',
    sets: 4,
    repetitions: '6 a 8',
    rest_seconds: 90,
    load_or_effort: 'Intensa com técnica estável (RPE 8)',
    instructions: 'Priorize estabilidade do tronco, pausa controlada e execução limpa em cada repetição.',
    alternative: 'Reduzir carga em 10% ou usar variação guiada na máquina.',
  },
  {
    id: 'endurance',
    label: 'Resistência (3×15 · 45s)',
    shortLabel: 'Resistência',
    sets: 3,
    repetitions: '15',
    rest_seconds: 45,
    load_or_effort: 'Leve a moderada, ritmo constante',
    instructions: 'Mantenha respiração contínua e ritmo constante sem compensações posturais.',
    alternative: 'Reduzir repetições para 12 ou aumentar descanso para 60 s.',
  },
  {
    id: 'adaptation',
    label: 'Adaptação (2×12 · 60s)',
    shortLabel: 'Adaptação',
    sets: 2,
    repetitions: '12',
    rest_seconds: 60,
    load_or_effort: 'Leve, foco na aprendizagem do movimento',
    instructions: 'Execute devagar focando no alinhamento e na coordenação do movimento.',
    alternative: 'Versão assistida ou sem carga adicional até dominar a técnica.',
  },
];

export function isExerciseComplete(row: Pick<FitnessExercise, 'name' | 'sets' | 'repetitions' | 'rest_seconds' | 'load_or_effort' | 'instructions' | 'alternative'>): boolean {
  return (
    row.name.trim().length >= 2 &&
    Number.isInteger(row.sets) &&
    row.sets >= 1 &&
    row.sets <= 20 &&
    row.repetitions.trim().length > 0 &&
    row.repetitions.trim().length <= 40 &&
    Number.isInteger(row.rest_seconds) &&
    row.rest_seconds >= 0 &&
    row.rest_seconds <= 1800 &&
    row.load_or_effort.trim().length >= 3 &&
    row.instructions.trim().length >= 5 &&
    row.alternative.trim().length >= 2
  );
}

export function applyPresetToEmptyFields(exercise: FitnessExercise, preset: FitnessExercisePreset): FitnessExercise {
  const needsPrescription = !exercise.repetitions.trim();
  const nextSets = needsPrescription && (!Number.isInteger(exercise.sets) || exercise.sets <= 1) ? preset.sets : exercise.sets;
  const nextReps = needsPrescription ? preset.repetitions : exercise.repetitions;
  const nextRest = needsPrescription && (!Number.isInteger(exercise.rest_seconds) || exercise.rest_seconds === 0) ? preset.rest_seconds : exercise.rest_seconds;
  return {
    ...exercise,
    sets: nextSets,
    repetitions: nextReps,
    rest_seconds: nextRest,
    load_or_effort: exercise.load_or_effort.trim().length >= 3 ? exercise.load_or_effort : preset.load_or_effort,
    instructions: exercise.instructions.trim().length >= 5 ? exercise.instructions : preset.instructions,
    alternative: exercise.alternative.trim().length >= 2 ? exercise.alternative : preset.alternative,
  };
}

export function applyPresetToExercise(exercise: FitnessExercise, preset: FitnessExercisePreset): FitnessExercise {
  return {
    ...exercise,
    sets: preset.sets,
    repetitions: preset.repetitions,
    rest_seconds: preset.rest_seconds,
    load_or_effort: preset.load_or_effort,
    instructions: preset.instructions,
    alternative: preset.alternative,
  };
}

export const FITNESS_WORKOUT_TEMPLATES: readonly FitnessWorkoutTemplate[] = [
  {
    id: 'fullbody_adaptation',
    label: 'Full Body · Adaptação (Treino A)',
    summary: '6 exercícios essenciais para iniciantes, 2–3× por semana.',
    title: 'Adaptação Full Body',
    level: 'basic',
    description: 'Modelo inicial de corpo inteiro em rascunho para revisão e ajuste de cargas do personal.',
    exercises: [
      {
        day: 'A',
        name: 'Agachamento goblet',
        media_key: 'repdb:goblet-squat',
        sets: 3,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Leve a moderada, controle postural',
        instructions: 'Segure o halter junto ao peito, desça com coluna neutra e suba empurrando o chão.',
        alternative: 'Agachamento livre com peso corporal ou no banco.',
      },
      {
        day: 'A',
        name: 'Supino reto com halteres',
        media_key: 'repdb:db-bench-press',
        sets: 3,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Leve a moderada, escápulas estabilizadas',
        instructions: 'Desça os halteres alinhados ao peito mantendo cotovelos confortáveis e suba sem travar.',
        alternative: 'Pressão de peito na máquina ou flexão inclinada.',
      },
      {
        day: 'A',
        name: 'Puxada alta pela frente',
        media_key: 'repdb:lat-pulldown',
        sets: 3,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Leve a moderada, foco em dorsais',
        instructions: 'Puxe a barra em direção ao peito superior evitando balançar o tronco para trás.',
        alternative: 'Remada sentada no cabo com pegada neutra.',
      },
      {
        day: 'A',
        name: 'Desenvolvimento com halteres',
        media_key: 'repdb:dumbbell-shoulder-press',
        sets: 2,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Leve, sem compensação lombar',
        instructions: 'Empurre os halteres acima da linha dos ombros mantendo abdômen firme.',
        alternative: 'Desenvolvimento na máquina guiada.',
      },
      {
        day: 'A',
        name: 'Mesa flexora',
        media_key: 'repdb:leg-curl',
        sets: 3,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Moderada, retorno controlado',
        instructions: 'Flexione os joelhos mantendo o quadril apoiado no banco durante todo o movimento.',
        alternative: 'Ponte de glúteos com foco em posteriores.',
      },
      {
        day: 'A',
        name: 'Prancha',
        media_key: 'repdb:plank',
        sets: 3,
        repetitions: '30 s',
        rest_seconds: 45,
        load_or_effort: 'Peso corporal, respiração contínua',
        instructions: 'Alinhe ombros, quadril e tornozelos contraindo abdômen e glúteos sem prender a respiração.',
        alternative: 'Prancha inclinada com apoio das mãos no banco.',
      },
    ],
  },
  {
    id: 'ab_upper_lower',
    label: 'AB · Superior e Inferior',
    summary: '10 exercícios divididos em Treino A (Superior) e B (Inferior).',
    title: 'Divisão AB Superior e Inferior',
    level: 'medium',
    description: 'Estrutura intermediária em 2 treinos (A Superior / B Inferior) para 4× na semana.',
    exercises: [
      {
        day: 'A',
        name: 'Supino reto com barra',
        media_key: 'repdb:bench-press',
        sets: 3,
        repetitions: '8 a 10',
        rest_seconds: 90,
        load_or_effort: 'Moderada a intensa (RPE 7–8)',
        instructions: 'Mantenha pés firmes e escápulas retraídas; desça controlado até próximo ao esterno.',
        alternative: 'Supino reto com halteres ou na máquina.',
      },
      {
        day: 'A',
        name: 'Remada sentada no cabo',
        media_key: 'repdb:seated-cable-row',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada a intensa (RPE 7–8)',
        instructions: 'Puxe o triângulo em direção ao umbigo mantendo coluna ereta e ombros longe das orelhas.',
        alternative: 'Remada unilateral com halter apoiado no banco.',
      },
      {
        day: 'A',
        name: 'Elevação lateral com halteres',
        media_key: 'repdb:lateral-raise',
        sets: 3,
        repetitions: '12 a 15',
        rest_seconds: 45,
        load_or_effort: 'Moderada, sem impulso de tronco',
        instructions: 'Eleve os braços até a altura dos ombros com leve flexão de cotovelo.',
        alternative: 'Elevação lateral no cabo unilateral.',
      },
      {
        day: 'A',
        name: 'Tríceps na polia',
        media_key: 'repdb:tricep-pushdown',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada (RPE 7–8)',
        instructions: 'Estenda os cotovelos mantendo os braços próximos ao corpo e retorne devagar.',
        alternative: 'Tríceps testa com halteres ou corda.',
      },
      {
        day: 'A',
        name: 'Rosca direta com halteres',
        media_key: 'repdb:bicep-curl',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada (RPE 7–8)',
        instructions: 'Flexione os cotovelos sem balançar os ombros, controlando toda a descida.',
        alternative: 'Rosca martelo ou rosca no cabo.',
      },
      {
        day: 'B',
        name: 'Leg press',
        media_key: 'repdb:leg-press',
        sets: 4,
        repetitions: '10 a 12',
        rest_seconds: 90,
        load_or_effort: 'Moderada a intensa (RPE 8)',
        instructions: 'Desça até o limite confortável sem tirar a lombar do encosto e empurre de forma estável.',
        alternative: 'Agachamento goblet com halter.',
      },
      {
        day: 'B',
        name: 'Levantamento terra romeno',
        media_key: 'repdb:romanian-deadlift',
        sets: 3,
        repetitions: '8 a 10',
        rest_seconds: 90,
        load_or_effort: 'Moderada a intensa, coluna neutra',
        instructions: 'Empurre o quadril para trás mantendo a barra próxima às pernas e joelhos semiflexionados.',
        alternative: 'Terra romeno com halteres.',
      },
      {
        day: 'B',
        name: 'Cadeira extensora',
        media_key: 'repdb:leg-extension',
        sets: 3,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Moderada com pausa no topo',
        instructions: 'Ajuste o apoio no tornozelo e estenda os joelhos segurando 1 segundo no ponto alto.',
        alternative: 'Avanço com halteres em amplitude reduzida.',
      },
      {
        day: 'B',
        name: 'Elevação pélvica com barra',
        media_key: 'repdb:hip-thrust',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada a intensa, pico em glúteos',
        instructions: 'Apoie as escápulas no banco, eleve o quadril até alinhar tronco e coxas mantendo queixo recolhido.',
        alternative: 'Ponte de glúteos no solo ou com halter.',
      },
      {
        day: 'B',
        name: 'Panturrilha sentada',
        media_key: 'repdb:seated-calf-raise',
        sets: 3,
        repetitions: '15',
        rest_seconds: 45,
        load_or_effort: 'Moderada, amplitude total',
        instructions: 'Alongue bem o calcanhar na descida e faça pausa breve na contração máxima.',
        alternative: 'Elevação de panturrilha em pé no degrau.',
      },
    ],
  },
  {
    id: 'abc_hypertrophy',
    label: 'ABC · Hipertrofia Clássico',
    summary: '12 exercícios em 3 dias (A Peito/Tríceps, B Costas/Bíceps, C Pernas/Ombros).',
    title: 'ABC Hipertrofia',
    level: 'medium',
    description: 'Divisão ABC pronta para hipertrofia em rascunho; ajuste séries e cargas conforme histórico do aluno.',
    exercises: [
      {
        day: 'A',
        name: 'Supino reto com barra',
        media_key: 'repdb:bench-press',
        sets: 4,
        repetitions: '8 a 10',
        rest_seconds: 90,
        load_or_effort: 'Moderada a intensa (RPE 8)',
        instructions: 'Controle a descida por 2 segundos e suba firme mantendo os pés apoiados no chão.',
        alternative: 'Supino na máquina ou com halteres.',
      },
      {
        day: 'A',
        name: 'Supino inclinado com halteres',
        media_key: 'repdb:incline-db-press',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada (RPE 7–8)',
        instructions: 'Banco em 30°; conduza os halteres de forma simétrica sem colidir no topo.',
        alternative: 'Supino inclinado na máquina ou com barra.',
      },
      {
        day: 'A',
        name: 'Crucifixo na máquina',
        media_key: 'repdb:pec-deck',
        sets: 3,
        repetitions: '12 a 15',
        rest_seconds: 60,
        load_or_effort: 'Moderada, foco em alongamento seguro',
        instructions: 'Mantenha cotovelos levemente flexionados e aproxime os braços sem projetar os ombros.',
        alternative: 'Crucifixo reto com halteres.',
      },
      {
        day: 'A',
        name: 'Tríceps na polia',
        media_key: 'repdb:tricep-pushdown',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada a intensa (RPE 8)',
        instructions: 'Trave os cotovelos junto ao tronco e complete a extensão de forma controlada.',
        alternative: 'Tríceps testa com halteres.',
      },
      {
        day: 'B',
        name: 'Puxada alta pela frente',
        media_key: 'repdb:lat-pulldown',
        sets: 4,
        repetitions: '8 a 12',
        rest_seconds: 90,
        load_or_effort: 'Moderada a intensa (RPE 8)',
        instructions: 'Inicie abaixando os ombros e puxe até a linha do peito superior.',
        alternative: 'Barra fixa assistida ou puxada fechada.',
      },
      {
        day: 'B',
        name: 'Remada unilateral com halter',
        media_key: 'repdb:single-arm-db-row',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada a intensa por lado',
        instructions: 'Apoie joelho e mão no banco mantendo coluna neutra e traga o halter próximo ao quadril.',
        alternative: 'Remada sentada no cabo.',
      },
      {
        day: 'B',
        name: 'Face pull no cabo',
        media_key: 'repdb:face-pull',
        sets: 3,
        repetitions: '15',
        rest_seconds: 45,
        load_or_effort: 'Leve a moderada, controle escapular',
        instructions: 'Puxe a corda em direção à testa abrindo os cotovelos e girando os punhos para trás.',
        alternative: 'Crucifixo inverso no cabo.',
      },
      {
        day: 'B',
        name: 'Rosca martelo',
        media_key: 'repdb:hammer-curl',
        sets: 3,
        repetitions: '10 a 12',
        rest_seconds: 60,
        load_or_effort: 'Moderada (RPE 7–8)',
        instructions: 'Execute com pegada neutra evitando movimentar o tronco durante a subida.',
        alternative: 'Rosca direta com halteres.',
      },
      {
        day: 'C',
        name: 'Leg press',
        media_key: 'repdb:leg-press',
        sets: 4,
        repetitions: '10 a 12',
        rest_seconds: 90,
        load_or_effort: 'Intensa controlada (RPE 8)',
        instructions: 'Mantenha joelhos alinhados com a ponta dos pés durante todo o curso.',
        alternative: 'Agachamento no hack ou goblet.',
      },
      {
        day: 'C',
        name: 'Avanço com halteres',
        media_key: 'repdb:db-lunge',
        sets: 3,
        repetitions: '10 cada lado',
        rest_seconds: 60,
        load_or_effort: 'Moderada com equilíbrio estável',
        instructions: 'Dê um passo firme, desça verticalmente sem bater o joelho no solo e retorne.',
        alternative: 'Agachamento búlgaro ou avanço sem carga.',
      },
      {
        day: 'C',
        name: 'Mesa flexora',
        media_key: 'repdb:leg-curl',
        sets: 3,
        repetitions: '12',
        rest_seconds: 60,
        load_or_effort: 'Moderada (RPE 7–8)',
        instructions: 'Evite elevar o quadril do banco na fase concêntrica e segure o retorno.',
        alternative: 'Levantamento terra romeno com halteres.',
      },
      {
        day: 'C',
        name: 'Elevação lateral com halteres',
        media_key: 'repdb:lateral-raise',
        sets: 4,
        repetitions: '12 a 15',
        rest_seconds: 45,
        load_or_effort: 'Moderada com técnica limpa',
        instructions: 'Conduza os halteres lateralmente até a linha dos ombros sem encolher o trapézio.',
        alternative: 'Elevação lateral no cabo.',
      },
    ],
  },
  {
    id: 'conditioning_home',
    label: 'Funcional / Condicionamento (Treino A)',
    summary: '5 movimentos com peso corporal e halteres simples.',
    title: 'Condicionamento e Força Geral',
    level: 'basic',
    description: 'Treino enxuto para pouco equipamento ou dias corridos; revise tempo de descanso conforme aluno.',
    exercises: [
      {
        day: 'A',
        name: 'Agachamento goblet',
        media_key: 'repdb:goblet-squat',
        sets: 3,
        repetitions: '15',
        rest_seconds: 45,
        load_or_effort: 'Leve a moderada, ritmo contínuo',
        instructions: 'Desça mantendo calcanhares apoiados e suba com firmeza mantendo o tronco ativo.',
        alternative: 'Agachamento livre com peso corporal.',
      },
      {
        day: 'A',
        name: 'Flexão de braços',
        media_key: 'repdb:push-up',
        sets: 3,
        repetitions: '8 a 12',
        rest_seconds: 45,
        load_or_effort: 'Peso corporal ajustado à capacidade',
        instructions: 'Mantenha o corpo alinhado da cabeça aos calcanhares e desça o peito em direção ao chão.',
        alternative: 'Flexão na parede ou com apoio elevado.',
      },
      {
        day: 'A',
        name: 'Remada unilateral com halter',
        media_key: 'repdb:single-arm-db-row',
        sets: 3,
        repetitions: '12 cada lado',
        rest_seconds: 45,
        load_or_effort: 'Moderada, postura estável',
        instructions: 'Apoie o braço livre em banco ou cadeira firme e puxe o cotovelo junto ao tronco.',
        alternative: 'Remada curvada com halteres ou elástico.',
      },
      {
        day: 'A',
        name: 'Ponte de glúteos',
        media_key: 'repdb:glute-bridge',
        sets: 3,
        repetitions: '15',
        rest_seconds: 45,
        load_or_effort: 'Leve a moderada, pausa de 1 s no topo',
        instructions: 'Empurre pelos calcanhares contraindo glúteos sem hiperextender a região lombar.',
        alternative: 'Elevação pélvica com apoio no banco.',
      },
      {
        day: 'A',
        name: 'Prancha',
        media_key: 'repdb:plank',
        sets: 3,
        repetitions: '30 a 45 s',
        rest_seconds: 45,
        load_or_effort: 'Peso corporal, abdômen firme',
        instructions: 'Mantenha antebraços apoiados sob os ombros e respiração constante.',
        alternative: 'Prancha com joelhos apoiados.',
      },
    ],
  },
  {
    id: 'fat_loss_metabolic',
    label: 'Emagrecimento (Treino A/B)',
    summary: 'Gasto calórico com intervalos curtos e preservação muscular.',
    title: 'Emagrecimento Ativo · Treino A/B',
    level: 'basic',
    description: 'Divisão A/B com ritmo contínuo e descansos enxutos para gasto energético com proteção articular.',
    exercises: [
      {
        day: 'A',
        name: 'Agachamento goblet',
        media_key: 'repdb:goblet-squat',
        sets: 3,
        repetitions: '12 a 15',
        rest_seconds: 45,
        load_or_effort: 'Moderada, ritmo controlado',
        instructions: 'Mantenha o peito aberto, calcanhares firmes no solo e respiração contínua.',
        alternative: 'Leg press 45°.',
      },
      {
        day: 'A',
        name: 'Supino reto com halteres',
        media_key: 'repdb:db-bench-press',
        sets: 3,
        repetitions: '12 a 15',
        rest_seconds: 45,
        load_or_effort: 'Moderada (RPE 7)',
        instructions: 'Desça com controle até a linha do peito e empurre de forma estável.',
        alternative: 'Supino na máquina ou flexão apoiada.',
      },
      {
        day: 'A',
        name: 'Remada sentada no cabo',
        media_key: 'repdb:seated-cable-row',
        sets: 3,
        repetitions: '12 a 15',
        rest_seconds: 45,
        load_or_effort: 'Moderada, postura firme',
        instructions: 'Traga o puxador ao abdômen aproximando as escápulas sem balançar o tronco.',
        alternative: 'Remada unilateral com halter.',
      },
      {
        day: 'A',
        name: 'Prancha',
        media_key: 'repdb:plank',
        sets: 3,
        repetitions: '30 s',
        rest_seconds: 40,
        load_or_effort: 'Peso corporal, abdômen firme',
        instructions: 'Alinhe ombros, quadril e tornozelos mantendo respiração fluída.',
        alternative: 'Prancha com joelhos apoiados.',
      },
      {
        day: 'B',
        name: 'Leg press',
        media_key: 'repdb:leg-press',
        sets: 3,
        repetitions: '15',
        rest_seconds: 45,
        load_or_effort: 'Moderada (RPE 7–8)',
        instructions: 'Empurre a plataforma pelos calcanhares sem travar os joelhos no topo.',
        alternative: 'Agachamento guiado na parede.',
      },
      {
        day: 'B',
        name: 'Puxada alta pela frente',
        media_key: 'repdb:lat-pulldown',
        sets: 3,
        repetitions: '12 a 15',
        rest_seconds: 45,
        load_or_effort: 'Moderada',
        instructions: 'Puxe a barra até a parte alta do peito com ombros encaixados.',
        alternative: 'Pulldown com elástico ou máquina.',
      },
      {
        day: 'B',
        name: 'Desenvolvimento com halteres',
        media_key: 'repdb:dumbbell-shoulder-press',
        sets: 3,
        repetitions: '12',
        rest_seconds: 45,
        load_or_effort: 'Leve a moderada',
        instructions: 'Empurre os halteres acima da cabeça sem arquear a lombar.',
        alternative: 'Elevação lateral com halteres.',
      },
      {
        day: 'B',
        name: 'Ponte de glúteos',
        media_key: 'repdb:glute-bridge',
        sets: 3,
        repetitions: '15',
        rest_seconds: 40,
        load_or_effort: 'Peso corporal ou anilha leve',
        instructions: 'Suba o quadril contraindo glúteos por 1 segundo no topo.',
        alternative: 'Mesa flexora.',
      },
    ],
  },
];

export function buildWorkoutFromTemplate(
  templateId: FitnessTemplateId,
  generateId: () => string,
): Pick<FitnessWorkout, 'title' | 'level' | 'description' | 'exercises'> | null {
  const tpl = FITNESS_WORKOUT_TEMPLATES.find(item => item.id === templateId);
  if (!tpl) return null;
  return {
    title: tpl.title,
    level: tpl.level,
    description: tpl.description,
    exercises: tpl.exercises.map((seed, index) => ({
      id: generateId(),
      position: index + 1,
      name: seed.name,
      media_key: seed.media_key,
      day: seed.day,
      sets: seed.sets,
      repetitions: seed.repetitions,
      rest_seconds: seed.rest_seconds,
      load_or_effort: seed.load_or_effort,
      instructions: seed.instructions,
      alternative: seed.alternative,
    })),
  };
}

export const ASSESSMENT_MEASUREMENT_PRESETS: readonly AssessmentMeasurementPreset[] = [
  {
    id: 'basic',
    label: 'Básica (4 medidas)',
    fields: [
      { name: 'Peso corporal', unit: 'kg' },
      { name: 'Estatura', unit: 'cm' },
      { name: 'Cintura', unit: 'cm' },
      { name: 'Quadril', unit: 'cm' },
    ],
  },
  {
    id: 'perimetry',
    label: 'Perimetria (10 medidas)',
    fields: [
      { name: 'Peso corporal', unit: 'kg' },
      { name: 'Tórax', unit: 'cm' },
      { name: 'Braço D', unit: 'cm' },
      { name: 'Braço E', unit: 'cm' },
      { name: 'Cintura', unit: 'cm' },
      { name: 'Abdômen', unit: 'cm' },
      { name: 'Quadril', unit: 'cm' },
      { name: 'Coxa D', unit: 'cm' },
      { name: 'Coxa E', unit: 'cm' },
      { name: 'Panturrilha', unit: 'cm' },
    ],
  },
  {
    id: 'bodycomp',
    label: 'Composição corporal (4 medidas)',
    fields: [
      { name: 'Peso corporal', unit: 'kg' },
      { name: 'Percentual de gordura', unit: '%' },
      { name: 'Massa magra', unit: 'kg' },
      { name: 'IMC', unit: 'kg/m²' },
    ],
  },
];

export function parseTargetReps(repetitions: string): number | null {
  const trimmed = repetitions.trim();
  if (!trimmed || /\b(s|seg|segundos|min|minutos)\b/i.test(trimmed)) return null;
  const match = trimmed.match(/^\s*(\d{1,3})\b/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : null;
}

export function buildStudentPortalInviteLink(
  origin: string,
  storeId: string,
  section: 'treinos' | 'authorizations' = 'treinos',
  quickCode?: string | null,
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const codeParam = quickCode?.trim() ? `?ficha=${encodeURIComponent(quickCode.trim())}` : '';
  const base = `${cleanOrigin}/fitness/${encodeURIComponent(storeId)}/treinos${codeParam}`;
  return section === 'authorizations' ? `${base}#fitness-portal-authorizations` : base;
}

export function normalizeBrazilianWhatsAppPhone(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits.length >= 8 ? digits : '';
}

export function buildWhatsAppShareUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizeBrazilianWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message.trim());
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function evaluateFitnessGoLiveChecklist(input: {
  hasPix: boolean;
  hasWhatsapp: boolean;
  windowsCount: number;
  approvedWorkoutsCount: number;
  studentsCount: number;
  publishedOffersCount?: number;
}): GoLiveChecklistResult {
  const items: GoLiveChecklistItem[] = [
    {
      id: 'pix',
      label: 'Cadastrar chave Pix para receber dos alunos',
      done: input.hasPix,
      actionLabel: 'Configurar Pix',
      to: '/admin/configuracoes#settings-pix',
    },
    {
      id: 'whatsapp',
      label: 'Informar WhatsApp comercial da loja',
      done: input.hasWhatsapp,
      actionLabel: 'Informar WhatsApp',
      to: '/admin/configuracoes',
    },
    {
      id: 'windows',
      label: 'Definir horários semanais de atendimento',
      done: input.windowsCount > 0,
      actionLabel: 'Configurar horários',
      to: '/admin/fitness/agenda#configuracoes-agenda',
    },
    {
      id: 'workout',
      label: 'Aprovar ou revisar ao menos uma ficha de treino',
      done: input.approvedWorkoutsCount > 0,
      actionLabel: 'Abrir treinos',
      to: '/admin/fitness/treinos',
    },
    typeof input.publishedOffersCount === 'number'
      ? {
          id: 'offer',
          label: 'Publicar uma oferta comprável na vitrine',
          done: input.publishedOffersCount > 0,
          actionLabel: 'Preparar oferta',
          to: '/admin/fitness/loja',
        }
      : {
          id: 'student',
          label: 'Cadastrar o primeiro aluno da loja',
          done: input.studentsCount > 0,
          actionLabel: 'Cadastrar primeiro aluno',
          to: '/admin/fitness/pessoas?action=new',
        },
  ];
  const doneCount = items.filter(item => item.done).length;
  return {
    items,
    doneCount,
    pendingCount: items.length - doneCount,
  };
}

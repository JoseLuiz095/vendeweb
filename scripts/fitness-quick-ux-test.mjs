import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ASSESSMENT_MEASUREMENT_PRESETS,
  FITNESS_EXERCISE_PRESETS,
  FITNESS_WORKOUT_TEMPLATES,
  applyPresetToEmptyFields,
  applyPresetToExercise,
  buildStudentPortalInviteLink,
  buildWhatsAppShareUrl,
  buildWorkoutFromTemplate,
  evaluateFitnessGoLiveChecklist,
  isExerciseComplete,
  matchFitnessExercises,
  parseTargetReps,
} from '../src/fitness/workoutQuickPresets.ts';

function loadKnownRepDbIds() {
  const libSource = readFileSync(new URL('../src/platform/fitnessExerciseIllustrationLibrary.ts', import.meta.url), 'utf8');
  const ids = new Set();
  for (const match of libSource.matchAll(/\{\s*id:\s*'([^']+)'/g)) {
    ids.add(match[1]);
  }
  const additional = JSON.parse(readFileSync(new URL('../src/platform/repdbAdditional.json', import.meta.url), 'utf8'));
  for (const item of additional) {
    if (item && typeof item.id === 'string') ids.add(item.id);
  }
  return ids;
}

test('matchFitnessExercises supports accents, unordered tokens, and typos', () => {
  const sample = [
    { id: 'bench-press', label: 'Supino reto com barra', group: 'Peito' },
    { id: 'db-bench-press', label: 'Supino reto com halteres', group: 'Peito' },
    { id: 'leg-press', label: 'Leg press', group: 'Pernas e glúteos' },
    { id: 'goblet-squat', label: 'Agachamento goblet', group: 'Pernas e glúteos' },
    { id: 'es-item', label: 'Press militar (ES)', group: 'Ombros' },
  ];

  // Unordered multi-token query
  const halteres = matchFitnessExercises(sample, 'supino halter');
  assert.equal(halteres.length, 1);
  assert.equal(halteres[0].id, 'db-bench-press');

  // Compact / 1-edit-distance typo ("legpres" -> "Leg press")
  const legPress = matchFitnessExercises(sample, 'legpres');
  assert.equal(legPress.length, 1);
  assert.equal(legPress[0].id, 'leg-press');

  // Typo in word ("agachamnto" -> "Agachamento goblet")
  const squat = matchFitnessExercises(sample, 'agachamnto');
  assert.equal(squat.length, 1);
  assert.equal(squat[0].id, 'goblet-squat');

  // Excludes (ES) by default unless includeUnreviewed = true
  assert.equal(matchFitnessExercises(sample, 'militar').length, 0);
  assert.equal(matchFitnessExercises(sample, 'militar', '', true).length, 1);

  // Filters by group
  assert.equal(matchFitnessExercises(sample, 'supino', 'Costas').length, 0);
  assert.equal(matchFitnessExercises(sample, 'supino', 'Peito').length, 2);
});

test('all 4 curated workout templates map strictly to existing RepDB assets and pass completeness validation', () => {
  const knownIds = loadKnownRepDbIds();
  assert.equal(FITNESS_WORKOUT_TEMPLATES.length, 5);

  let counter = 0;
  for (const tpl of FITNESS_WORKOUT_TEMPLATES) {
    const built = buildWorkoutFromTemplate(tpl.id, () => `id-${++counter}`);
    assert.ok(built, `Template ${tpl.id} must build cleanly`);
    assert.ok(built.title.trim().length >= 3);
    assert.ok(built.exercises.length >= 5 && built.exercises.length <= 30);
    for (const ex of built.exercises) {
      assert.ok(isExerciseComplete(ex), `Template ${tpl.id} exercise "${ex.name}" must pass isExerciseComplete`);
      assert.ok(ex.media_key && ex.media_key.startsWith('repdb:'), `Template ${tpl.id} exercise "${ex.name}" must use repdb media_key`);
      const assetId = ex.media_key.slice('repdb:'.length);
      assert.ok(knownIds.has(assetId), `RepDB asset "${assetId}" in template "${tpl.id}" must exist in library`);
    }
  }

  assert.equal(buildWorkoutFromTemplate('non-existent', () => 'x'), null);
});

test('applyPresetToEmptyFields fills only missing values without overwriting trainer customizations', () => {
  const preset = FITNESS_EXERCISE_PRESETS[0]; // hypertrophy 3x 10 a 12, 60s
  const emptyExercise = {
    id: 'ex-1',
    position: 1,
    name: 'Supino reto com barra',
    day: 'A',
    sets: 1,
    repetitions: '',
    rest_seconds: 0,
    load_or_effort: '',
    instructions: '',
    alternative: '',
  };
  assert.equal(isExerciseComplete(emptyExercise), false);

  const filled = applyPresetToEmptyFields(emptyExercise, preset);
  assert.equal(filled.sets, 3);
  assert.equal(filled.repetitions, '10 a 12');
  assert.equal(filled.rest_seconds, 60);
  assert.equal(isExerciseComplete(filled), true);

  const customExercise = {
    ...emptyExercise,
    sets: 4,
    repetitions: '6',
    rest_seconds: 120,
    load_or_effort: '80 kg bem controlado',
    instructions: '',
    alternative: '',
  };
  const partiallyFilled = applyPresetToEmptyFields(customExercise, preset);
  assert.equal(partiallyFilled.sets, 4);
  assert.equal(partiallyFilled.repetitions, '6');
  assert.equal(partiallyFilled.rest_seconds, 120);
  assert.equal(partiallyFilled.load_or_effort, '80 kg bem controlado');
  assert.equal(partiallyFilled.instructions, preset.instructions);
  assert.equal(partiallyFilled.alternative, preset.alternative);
  assert.equal(isExerciseComplete(partiallyFilled), true);

  const overwritten = applyPresetToExercise(customExercise, FITNESS_EXERCISE_PRESETS[2]);
  assert.equal(overwritten.sets, 3);
  assert.equal(overwritten.repetitions, '15');
  assert.equal(overwritten.rest_seconds, 45);
});

test('assessment presets, parseTargetReps, WhatsApp share links, and checklist behave deterministically without PII leaks', () => {
  assert.equal(ASSESSMENT_MEASUREMENT_PRESETS.length, 3);
  for (const preset of ASSESSMENT_MEASUREMENT_PRESETS) {
    assert.ok(preset.fields.length >= 4);
  }

  assert.equal(parseTargetReps('10'), 10);
  assert.equal(parseTargetReps('8 a 10'), 8);
  assert.equal(parseTargetReps('12-15'), 12);
  assert.equal(parseTargetReps('30 s'), null);
  assert.equal(parseTargetReps('45 segundos'), null);
  assert.equal(parseTargetReps(''), null);

  const invite = buildStudentPortalInviteLink('https://www.vendeweb.com.br/', 'store-123');
  assert.equal(invite, 'https://www.vendeweb.com.br/fitness/store-123/treinos');
  const authInvite = buildStudentPortalInviteLink('https://www.vendeweb.com.br', 'store-123', 'authorizations');
  assert.equal(authInvite, 'https://www.vendeweb.com.br/fitness/store-123/treinos#fitness-portal-authorizations');

  const waWithLocalPhone = buildWhatsAppShareUrl('(27) 99999-1234', 'Olá! Acesse seu treino');
  assert.ok(waWithLocalPhone.startsWith('https://wa.me/5527999991234?text='));
  assert.ok(!waWithLocalPhone.includes('password') && !waWithLocalPhone.includes('token'));

  const waWithoutPhone = buildWhatsAppShareUrl(null, 'Olá! Acesse seu treino');
  assert.ok(waWithoutPhone.startsWith('https://wa.me/?text='));

  const checklist = evaluateFitnessGoLiveChecklist({
    hasPix: false,
    hasWhatsapp: false,
    windowsCount: 0,
    approvedWorkoutsCount: 1,
    studentsCount: 1,
  });
  assert.equal(checklist.doneCount, 2);
  assert.equal(checklist.pendingCount, 3);
  assert.equal(checklist.items.length, 5);
});

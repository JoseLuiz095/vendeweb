import { Check, Dumbbell, Salad, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { PublicQuickSheet } from '../services/fitnessPartnerComboApi';
import { fitnessPartnerComboApi } from '../services/fitnessPartnerComboApi';
import { FitnessMealView } from '../platform/FitnessMealView';
import { FitnessWorkoutSession } from '../platform/FitnessWorkoutSession';
import { FitnessWorkoutPdfButton } from './FitnessWorkoutPdfButton';
import { FitnessNutritionPdfButton } from './FitnessNutritionPdfButton';
import { classifyMealSlot } from './fitnessDidacticCatalog';
import './fitness-didactic-mobile.css';

type Props = {
  storeId: string;
  sheet: PublicQuickSheet;
  onWantLogin: () => void;
};

export function FitnessQuickSheetPreview({ storeId, sheet, onWantLogin }: Props) {
  const hasWorkout = Boolean(sheet.workout);
  const hasNutrition = Boolean(sheet.nutrition_plan && sheet.nutrition_plan.meals.length > 0);
  const [tab, setTab] = useState<'workout' | 'nutrition'>(hasWorkout ? 'workout' : 'nutrition');
  const [mealIndex, setMealIndex] = useState(0);
  const [daily, setDaily] = useState(() =>
    fitnessPartnerComboApi.getDailyMealProgress(storeId, sheet.client_id),
  );

  const meals = sheet.nutrition_plan?.meals || [];
  const safeMealIndex = Math.min(mealIndex, Math.max(0, meals.length - 1));
  const activeMealKey = `${safeMealIndex}:${meals[safeMealIndex]?.name || ''}`;
  const isMealDone = daily.completedMeals.includes(activeMealKey);

  const toggleMealDone = (key: string) => {
    const nextMeals = daily.completedMeals.includes(key)
      ? daily.completedMeals.filter((k) => k !== key)
      : [...daily.completedMeals, key];
    setDaily(
      fitnessPartnerComboApi.saveDailyMealProgress(
        storeId,
        { ...daily, completedMeals: nextMeals },
        sheet.client_id,
      ),
    );
  };

  const adjustWater = (delta: number) => {
    setDaily(
      fitnessPartnerComboApi.saveDailyMealProgress(
        storeId,
        { ...daily, waterCups: Math.max(0, daily.waterCups + delta) },
        sheet.client_id,
      ),
    );
  };

  return (
    <section className="fo-quick-sheet-preview" aria-label="Sua ficha rápida liberada">
      <div className="fo-quick-sheet-banner">
        <div>
          <strong>Olá, {sheet.student_first_name || 'tudo bem'}! Sua ficha já está pronta.</strong>
          <p>
            Liberada por <strong>{sheet.store_name}</strong>. Use abaixo sem precisar digitar nada.
          </p>
        </div>
      </div>

      {hasWorkout && hasNutrition && (
        <div className="fo-tabs" role="tablist" aria-label="Alternar entre treino e alimentação">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'workout'}
            aria-pressed={tab === 'workout'}
            onClick={() => setTab('workout')}
          >
            <Dumbbell size={16} aria-hidden="true" /> Meu Treino
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'nutrition'}
            aria-pressed={tab === 'nutrition'}
            onClick={() => setTab('nutrition')}
          >
            <Salad size={16} aria-hidden="true" /> Meu Cardápio
          </button>
        </div>
      )}

      {tab === 'workout' && sheet.workout && (
        <article className="fitness-workout-card">
          <h3>{sheet.workout.title}</h3>
          {sheet.workout.professional?.name && (
            <p className="business-provider">
              Responsável: <strong>{sheet.workout.professional.name}</strong>
              {sheet.workout.professional.registration
                ? ` · ${sheet.workout.professional.council} ${sheet.workout.professional.registration}`
                : ''}
            </p>
          )}
          <FitnessWorkoutPdfButton workout={sheet.workout} scope={`quick:${storeId}:${sheet.workout.id}`} />
          <FitnessWorkoutSession workout={sheet.workout} store={storeId} />
        </article>
      )}

      {tab === 'nutrition' && sheet.nutrition_plan && meals.length > 0 && (
        <article className="fitness-workout-card fo-stack">
          <h3>{sheet.nutrition_plan.title}</h3>
          {sheet.nutrition_plan.professional_name && (
            <p className="business-provider">
              Nutrição: <strong>{sheet.nutrition_plan.professional_name}</strong>
              {sheet.nutrition_plan.registration ? ` · CRN ${sheet.nutrition_plan.registration}` : ''}
            </p>
          )}
          <div className="fitness-water-bar" aria-label="Controle diário de água">
            <strong>Água hoje: {daily.waterCups} copos</strong>
            <div className="fo-water-stepper">
              <button
                type="button"
                aria-label="Diminuir copo de água"
                disabled={daily.waterCups <= 0}
                onClick={() => adjustWater(-1)}
              >
                -
              </button>
              <button type="button" aria-label="Somar 1 copo de água" onClick={() => adjustWater(1)}>
                +1 copo
              </button>
            </div>
          </div>

          <div className="fitness-meal-slot-tabs" role="group" aria-label="Refeições do dia">
            {meals.map((meal, idx) => {
              const slot = classifyMealSlot(meal);
              const done = daily.completedMeals.includes(`${idx}:${meal.name || ''}`);
              return (
                <button
                  key={idx}
                  type="button"
                  className={`fitness-meal-slot-tab ${done ? 'is-done' : ''}`}
                  aria-pressed={safeMealIndex === idx}
                  onClick={() => setMealIndex(idx)}
                >
                  <span>
                    {slot.shortLabel}
                    {done ? ' ✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <FitnessMealView
            meal={meals[safeMealIndex]}
            compact
            mealDone={isMealDone}
            onToggleDone={() => toggleMealDone(activeMealKey)}
          />

          <FitnessNutritionPdfButton plan={sheet.nutrition_plan} scope={`quick:${sheet.client_id}`} />
        </article>
      )}

      {!hasWorkout && !hasNutrition && (
        <div className="fo-intake-summary">
          <strong>
            <Check size={16} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Seu cadastro já está ativo!
          </strong>
          <small>
            {sheet.nutrition_status === 'requested'
              ? 'Seu personal já acionou a nutricionista. Assim que sua ficha for liberada, ela aparece aqui neste mesmo link.'
              : 'Assim que o profissional liberar seu treino ou cardápio, você verá tudo aqui.'}
          </small>
        </div>
      )}

      <div className="fo-quick-sheet-login-cta">
        <div>
          <strong>
            <ShieldCheck size={16} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Quer salvar seu histórico de cargas e evolução?
          </strong>
          <small>Opcional: confirme seu telefone ou e-mail quando tiver 1 minuto.</small>
        </div>
        <button type="button" className="secondary-button" onClick={onWantLogin}>
          Entrar com minha conta
        </button>
      </div>
    </section>
  );
}

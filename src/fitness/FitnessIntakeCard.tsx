import { useEffect, useState } from 'react';
import { Check, ClipboardCheck } from 'lucide-react';
import {
  EMPTY_STUDENT_INTAKE,
  INTAKE_DAYS,
  INTAKE_DIET_TAGS,
  INTAKE_EXPERIENCE,
  INTAKE_GOALS,
  INTAKE_JOINT_CARES,
  INTAKE_ROUTINE_MEALS,
  isIntakeFilled,
  summarizeIntake,
  type StudentIntakeData,
} from './fitnessDidacticCatalog';
import { fitnessPartnerComboApi } from '../services/fitnessPartnerComboApi';
import './fitness-didactic-mobile.css';

type Props = {
  store: string;
  clientId: string;
  studentName?: string;
  studentUserId?: string | null;
  mode: 'professional' | 'student';
  token?: string;
  onSaved?: (intake: StudentIntakeData) => void;
};

export function FitnessIntakeCard({
  store,
  clientId,
  studentName,
  studentUserId,
  mode,
  token,
  onSaved,
}: Props) {
  const [intake, setIntake] = useState<StudentIntakeData>(EMPTY_STUDENT_INTAKE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setNotice('');
    void fitnessPartnerComboApi
      .getIntake(store, clientId, token)
      .then((res) => {
        if (!alive) return;
        setIntake(res.data);
        setLocalOnly(res.localOnly);
      })
      .catch((cause) => {
        if (alive) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar a ficha de cadastro.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [store, clientId, token]);

  const toggleRestrictedTag = (field: 'joint_cares' | 'dietary_tags', value: string) => {
    setNotice('');
    setIntake((current) => {
      const list = current[field];
      if (value === 'sem_restricao') {
        return {
          ...current,
          [field]: list.includes('sem_restricao') ? [] : ['sem_restricao'],
        };
      }
      const withoutNone = list.filter((item) => item !== 'sem_restricao');
      const next = withoutNone.includes(value)
        ? withoutNone.filter((item) => item !== value)
        : [...withoutNone, value];
      return { ...current, [field]: next };
    });
  };

  const toggleMeal = (mealName: string) => {
    setNotice('');
    setIntake((current) => {
      const next = current.routine_meals.includes(mealName)
        ? current.routine_meals.filter((item) => item !== mealName)
        : [...current.routine_meals, mealName];
      return { ...current, routine_meals: next };
    });
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload: StudentIntakeData = {
        ...intake,
        updated_by_role: mode,
      };
      const result = await fitnessPartnerComboApi.saveIntake(store, clientId, payload, studentUserId, token);
      setIntake(result.data);
      setLocalOnly(result.localOnly);
      setNotice(
        result.localOnly
          ? 'Ficha salva neste aparelho. Ao ativar a tabela no banco, ela sincroniza automaticamente.'
          : 'Ficha de cadastro salva e visível para o acompanhamento.',
      );
      onSaved?.(result.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a ficha.');
    } finally {
      setSaving(false);
    }
  };

  const filled = isIntakeFilled(intake);
  const summary = summarizeIntake(intake);

  return (
    <section className="fo-panel fo-intake-card" aria-label="Ficha de cadastro rápida">
      <div className="fo-panel-heading">
        <div>
          <h2>
            <ClipboardCheck size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            {mode === 'student' ? 'Minha ficha de cadastro' : `Ficha de cadastro${studentName ? ` · ${studentName}` : ''}`}
          </h2>
          <p>
            {mode === 'student'
              ? 'Toque nos botões que mais combinam com você. Leva menos de 1 minuto.'
              : 'Marque em botões durante a conversa ou peça para o aluno preencher pelo celular.'}
          </p>
        </div>
        <span className="fo-badge">{filled ? 'Ficha preenchida' : 'Toque para preencher'}</span>
      </div>

      {loading ? (
        <p role="status">Carregando ficha de cadastro…</p>
      ) : (
        <>
          {filled && (
            <div className="fo-intake-summary">
              <strong>{summary.headline}</strong>
              <small>{summary.waterLabel}</small>
              {summary.tags.length > 0 && (
                <div className="fo-intake-tags">
                  {summary.tags.map((tag) => (
                    <span className="fo-intake-tag" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {localOnly && (
            <p className="fo-note">
              Modo offline local ativo nesta loja até a revisão da nova tabela no Supabase remoto.
            </p>
          )}

          <div className="fo-choice-group" role="group" aria-label="Objetivo principal">
            <p className="fo-choice-group__title">1. Qual é o objetivo principal?</p>
            <div className="fo-choice-grid">
              {INTAKE_GOALS.map((goal) => (
                <button
                  key={goal.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={intake.primary_goal === goal.id}
                  disabled={saving}
                  onClick={() => {
                    setNotice('');
                    setIntake((c) => ({ ...c, primary_goal: goal.id }));
                  }}
                >
                  <span>
                    {goal.icon} {goal.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="fo-choice-group" role="group" aria-label="Nível de experiência">
            <p className="fo-choice-group__title">2. Como está a rotina de treino hoje?</p>
            <div className="fo-choice-grid">
              {INTAKE_EXPERIENCE.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={intake.experience_level === exp.id}
                  disabled={saving}
                  onClick={() => {
                    setNotice('');
                    setIntake((c) => ({ ...c, experience_level: exp.id }));
                  }}
                >
                  <span>{exp.label}</span>
                  <small>{exp.hint}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="fo-choice-group" role="group" aria-label="Dias por semana">
            <p className="fo-choice-group__title">3. Quantos dias por semana pretende treinar?</p>
            <div className="fo-choice-grid">
              {INTAKE_DAYS.map((days) => (
                <button
                  key={days}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={intake.weekly_days === days}
                  disabled={saving}
                  onClick={() => {
                    setNotice('');
                    setIntake((c) => ({ ...c, weekly_days: days }));
                  }}
                >
                  <span>{days === 6 ? '5 a 6 dias' : `${days} dias / semana`}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="fo-choice-group" role="group" aria-label="Cuidados com dores ou saúde">
            <p className="fo-choice-group__title">4. Algum cuidado especial no treino?</p>
            <div className="fo-choice-grid">
              {INTAKE_JOINT_CARES.map((care) => (
                <button
                  key={care.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={intake.joint_cares.includes(care.id)}
                  disabled={saving}
                  onClick={() => toggleRestrictedTag('joint_cares', care.id)}
                >
                  <span>{care.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="fo-choice-group" role="group" aria-label="Preferências e restrições alimentares">
            <p className="fo-choice-group__title">5. Alimentação e cuidados para a Nutri:</p>
            <div className="fo-choice-grid">
              {INTAKE_DIET_TAGS.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={intake.dietary_tags.includes(tag.id)}
                  disabled={saving}
                  onClick={() => toggleRestrictedTag('dietary_tags', tag.id)}
                >
                  <span>{tag.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="fo-choice-group" role="group" aria-label="Refeições da rotina">
            <p className="fo-choice-group__title">6. Quais refeições faz no dia a dia?</p>
            <div className="fo-choice-grid">
              {INTAKE_ROUTINE_MEALS.map((meal) => (
                <button
                  key={meal.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={intake.routine_meals.includes(meal.id)}
                  disabled={saving}
                  onClick={() => toggleMeal(meal.id)}
                >
                  <span>
                    {meal.icon} {meal.label}
                  </span>
                </button>
              ))}
            </div>
            <div className="fo-water-stepper">
              <span>Meta diária de água:</span>
              <button
                type="button"
                aria-label="Diminuir meta de copos de água"
                disabled={saving || intake.water_cups_goal <= 2}
                onClick={() =>
                  setIntake((c) => ({ ...c, water_cups_goal: Math.max(2, (c.water_cups_goal || 8) - 1) }))
                }
              >
                -
              </button>
              <strong>{intake.water_cups_goal} copos (250 ml)</strong>
              <button
                type="button"
                aria-label="Aumentar meta de copos de água"
                disabled={saving || intake.water_cups_goal >= 20}
                onClick={() =>
                  setIntake((c) => ({ ...c, water_cups_goal: Math.min(20, (c.water_cups_goal || 8) + 1) }))
                }
              >
                +
              </button>
            </div>
          </div>

          <label>
            Algum recado curto opcional? (remédio, horário de trabalho, alergia)
            <textarea
              maxLength={500}
              value={intake.short_note}
              disabled={saving}
              onChange={(e) => {
                setNotice('');
                setIntake((c) => ({ ...c, short_note: e.target.value }));
              }}
              placeholder="Opcional — só escreva se precisar"
            />
          </label>

          {error && (
            <p role="alert" className="fo-note">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="fo-note">
              {notice}
            </p>
          )}

          <button type="button" className="primary-button fitness-one-tap-cta" disabled={saving} onClick={() => void save()}>
            <Check size={20} aria-hidden="true" />
            {saving ? 'Salvando ficha…' : 'Salvar ficha de cadastro'}
          </button>
        </>
      )}
    </section>
  );
}

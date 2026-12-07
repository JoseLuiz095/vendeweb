import {
  Check,
  ChevronRight,
  Copy,
  Dumbbell,
  FileUp,
  MessageCircle,
  Plus,
  Salad,
  SlidersHorizontal,
  UserPlus,
  Wallet,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { businessApi, type BusinessRecord } from '../platform/api';
import type { FitnessWorkout } from '../services/fitnessApi';
import type { FitnessOfferOrder } from '../services/fitnessOffersApi';
import { nutritionApi, type NutritionPlan } from '../services/fitnessNutritionApi';
import {
  fitnessPartnerComboApi,
  type FitnessClientPreassignment,
  type FitnessComboOrder,
  type FitnessPartnerLink,
} from '../services/fitnessPartnerComboApi';
import {
  buildOneClickStudentWelcomeMessage,
  buildPartnerNotifyWhatsAppMessage,
  EMPTY_STUDENT_INTAKE,
  formatMoneyCents,
  goalToQuickTemplateIds,
  INTAKE_GOALS,
  isIntakeFilled,
  NUTRITION_QUICK_TEMPLATES,
  summarizeIntake,
  type StudentIntakeData,
} from './fitnessDidacticCatalog';
import { officePaths } from './officeModel';
import {
  buildStudentPortalInviteLink,
  buildWhatsAppShareUrl,
  buildWorkoutFromTemplate,
  FITNESS_WORKOUT_TEMPLATES,
  type FitnessTemplateId,
} from './workoutQuickPresets';

type Props = {
  store: string;
  clients: BusinessRecord[];
  workouts: FitnessWorkout[];
  orders: FitnessOfferOrder[];
  partnerLink: FitnessPartnerLink | null;
  canTraining: boolean;
  canNutrition: boolean;
  commercial: boolean;
  onReload: () => Promise<void>;
  onOpenQuickSaleForClient: (clientId: string) => void;
  /** Optional single-person mode when embedded inside FitnessOfficePeople */
  singleClientId?: string;
  onOpenIntakeTab?: () => void;
  onOpenNutritionDocsTab?: () => void;
};

export function FitnessOneClickHub({
  store,
  clients,
  workouts,
  orders,
  partnerLink,
  canTraining,
  canNutrition,
  commercial,
  onReload,
  onOpenQuickSaleForClient,
  singleClientId,
  onOpenIntakeTab,
  onOpenNutritionDocsTab,
}: Props) {
  const [preassignments, setPreassignments] = useState<FitnessClientPreassignment[]>([]);
  const [combos, setCombos] = useState<FitnessComboOrder[]>([]);
  const [savedNutritionPlans, setSavedNutritionPlans] = useState<NutritionPlan[]>([]);
  const [intakes, setIntakes] = useState<Record<string, StudentIntakeData>>({});
  const [search, setSearch] = useState('');
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollName, setEnrollName] = useState('');
  const [enrollPhone, setEnrollPhone] = useState('');
  const [enrollGoal, setEnrollGoal] = useState<string>('emagrecimento');
  const [enrollIncludeNutrition, setEnrollIncludeNutrition] = useState(true);
  const [enrollLastResult, setEnrollLastResult] = useState<{
    studentName: string;
    studentPhone: string;
    workoutTitle: string;
    nutritionTitle: string;
    portalUrl: string;
    partnerWhatsappUrl: string | null;
  } | null>(null);

  const [busyKey, setBusyKey] = useState('');
  const [feedback, setFeedback] = useState<{ clientId?: string; text: string; whatsappUrl?: string } | null>(null);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [expandedWorkoutPicker, setExpandedWorkoutPicker] = useState<string | null>(null);
  const [expandedNutritionPicker, setExpandedNutritionPicker] = useState<string | null>(null);

  const loadHubData = useCallback(async () => {
    const [preRes, comboRes, nutriRes] = await Promise.allSettled([
      fitnessPartnerComboApi.listPreassignments(store),
      commercial ? fitnessPartnerComboApi.listComboOrders(store) : Promise.resolve({ items: [], localOnly: false }),
      canNutrition ? nutritionApi.list(store) : Promise.resolve([]),
    ]);
    if (preRes.status === 'fulfilled') setPreassignments(preRes.value.items);
    if (comboRes.status === 'fulfilled') setCombos(comboRes.value.items);
    if (nutriRes.status === 'fulfilled' && Array.isArray(nutriRes.value)) {
      setSavedNutritionPlans(nutriRes.value);
    }
  }, [store, commercial, canNutrition]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  const activeClients = useMemo(() => {
    const base = clients.filter((c) => c.active !== false);
    if (singleClientId) return base.filter((c) => c.id === singleClientId);
    const q = search.trim().toLocaleLowerCase('pt-BR');
    if (!q) return base;
    return base.filter((c) =>
      `${c.name || ''} ${c.phone || ''} ${c.email || ''}`.toLocaleLowerCase('pt-BR').includes(q),
    );
  }, [clients, singleClientId, search]);

  useEffect(() => {
    if (!singleClientId) return;
    let alive = true;
    void fitnessPartnerComboApi
      .getIntake(store, singleClientId)
      .then((res) => {
        if (alive && isIntakeFilled(res.data)) {
          setIntakes((prev) => ({ ...prev, [singleClientId]: res.data }));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [store, singleClientId]);

  const preMap = useMemo(
    () => new Map(preassignments.map((row) => [row.client_id, row])),
    [preassignments],
  );

  const workoutById = useMemo(
    () => new Map(workouts.map((w) => [w.id, w])),
    [workouts],
  );

  // Deduplicate saved workouts by title so personal's own saved models appear as clean 1-click buttons
  const savedWorkoutsForQuickPick = useMemo(() => {
    const seen = new Set<string>();
    const list: FitnessWorkout[] = [];
    for (const w of workouts) {
      const key = w.title.trim().toLocaleLowerCase('pt-BR');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(w);
      if (list.length >= 8) break;
    }
    return list;
  }, [workouts]);

  const savedNutritionForQuickPick = useMemo(() => {
    const seen = new Set<string>();
    const list: NutritionPlan[] = [];
    for (const p of savedNutritionPlans) {
      const key = p.title.trim().toLocaleLowerCase('pt-BR');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(p);
      if (list.length >= 6) break;
    }
    return list;
  }, [savedNutritionPlans]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const assignTemplateInOneClick = async (client: BusinessRecord, templateId: FitnessTemplateId) => {
    if (busyKey) return;
    const built = buildWorkoutFromTemplate(templateId, () => crypto.randomUUID());
    if (!built) return;
    setBusyKey(`w:${client.id}:${templateId}`);
    setError('');
    try {
      // Reuse already-approved workout with exact title if personal already generated it once
      const existingApproved = workouts.find(
        (w) => w.status === 'approved' && w.title.trim() === built.title.trim(),
      );
      const res = await fitnessPartnerComboApi.quickAssignWorkout({
        store,
        clientId: client.id,
        workoutId: existingApproved?.id || null,
        title: built.title,
        level: built.level,
        description: built.description,
        exercises: built.exercises,
      });
      await Promise.all([loadHubData(), onReload()]);
      setExpandedWorkoutPicker(null);
      const portalUrl = buildStudentPortalInviteLink(origin, store, 'treinos', res.quick_access_code);
      const waUrl = buildWhatsAppShareUrl(
        typeof client.phone === 'string' ? client.phone : '',
        buildOneClickStudentWelcomeMessage({
          studentName: String(client.name || 'Aluno'),
          workoutTitle: res.workout_title || built.title,
          portalUrl,
        }),
      );
      setFeedback({
        clientId: client.id,
        text: `Treino "${res.workout_title || built.title}" liberado para ${String(client.name || 'o aluno')}!`,
        whatsappUrl: waUrl,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível liberar o treino em 1 clique.');
    } finally {
      setBusyKey('');
    }
  };

  const assignSavedWorkoutInOneClick = async (client: BusinessRecord, workout: FitnessWorkout) => {
    if (busyKey) return;
    setBusyKey(`ws:${client.id}:${workout.id}`);
    setError('');
    try {
      const res = await fitnessPartnerComboApi.quickAssignWorkout({
        store,
        clientId: client.id,
        workoutId: workout.id,
        title: workout.title,
        level: workout.level,
      });
      await Promise.all([loadHubData(), onReload()]);
      setExpandedWorkoutPicker(null);
      const portalUrl = buildStudentPortalInviteLink(origin, store, 'treinos', res.quick_access_code);
      const waUrl = buildWhatsAppShareUrl(
        typeof client.phone === 'string' ? client.phone : '',
        buildOneClickStudentWelcomeMessage({
          studentName: String(client.name || 'Aluno'),
          workoutTitle: workout.title,
          portalUrl,
        }),
      );
      setFeedback({
        clientId: client.id,
        text: `Ficha "${workout.title}" liberada para ${String(client.name || 'o aluno')}!`,
        whatsappUrl: waUrl,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atribuir esta ficha salva.');
    } finally {
      setBusyKey('');
    }
  };

  const triggerPartnerNutritionOneClick = async (client: BusinessRecord) => {
    if (busyKey) return;
    setBusyKey(`np:${client.id}`);
    setError('');
    try {
      let intake = intakes[client.id];
      if (!intake) {
        const fetched = await fitnessPartnerComboApi.getIntake(store, client.id);
        intake = fetched.data;
        if (isIntakeFilled(intake)) {
          setIntakes((prev) => ({ ...prev, [client.id]: intake! }));
        }
      }
      const summary = intake && isIntakeFilled(intake) ? summarizeIntake(intake) : null;
      await fitnessPartnerComboApi.quickNutritionAction({
        store,
        clientId: client.id,
        action: 'request_partner',
        notes: summary ? `${summary.headline} · ${summary.tags.join(', ')}` : 'Solicitado em 1 clique pelo personal',
      });
      await loadHubData();

      const partnerMsg = buildPartnerNotifyWhatsAppMessage({
        partnerName: partnerLink?.partner_name || 'Nutri',
        studentName: String(client.name || 'Aluno'),
        packageTitle: 'Acompanhamento Personal + Nutrição',
        partnerShareCents: partnerLink
          ? Math.round((24900 * partnerLink.default_split_bps) / 10000)
          : 12450,
        goalLabel: summary?.headline,
        intakeSummary: summary?.tags.join(', '),
        pixConfirmed: true,
      });
      const waUrl = buildWhatsAppShareUrl(partnerLink?.whatsapp || '', partnerMsg);
      setFeedback({
        clientId: client.id,
        text: `Pedido nutricional registrado para ${String(client.name || 'o aluno')}. Envie os dados mastigados para a nutricionista:`,
        whatsappUrl: waUrl,
      });
      if (typeof window !== 'undefined' && partnerLink?.whatsapp) {
        window.open(waUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível acionar a nutricionista.');
    } finally {
      setBusyKey('');
    }
  };

  const deliverNutritionTemplateOneClick = async (
    client: BusinessRecord,
    source: { title: string; notes: string; meals: unknown[] },
  ) => {
    if (busyKey) return;
    setBusyKey(`nt:${client.id}:${source.title}`);
    setError('');
    try {
      const res = await fitnessPartnerComboApi.quickNutritionAction({
        store,
        clientId: client.id,
        action: 'deliver_template',
        title: source.title,
        meals: source.meals,
        notes: source.notes,
        authorName: partnerLink?.partner_name || '',
        authorRegistration: partnerLink?.registration || '',
      });
      await loadHubData();
      setExpandedNutritionPicker(null);
      const portalUrl = buildStudentPortalInviteLink(origin, store, 'treinos', res.quick_access_code);
      const waUrl = buildWhatsAppShareUrl(
        typeof client.phone === 'string' ? client.phone : '',
        buildOneClickStudentWelcomeMessage({
          studentName: String(client.name || 'Aluno'),
          nutritionTitle: source.title,
          portalUrl,
        }),
      );
      setFeedback({
        clientId: client.id,
        text: `Cardápio "${source.title}" liberado para ${String(client.name || 'o aluno')}!`,
        whatsappUrl: waUrl,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível liberar o cardápio em 1 clique.');
    } finally {
      setBusyKey('');
    }
  };

  const submitSuperEnroll = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = enrollName.trim();
    const cleanPhone = enrollPhone.trim();
    if (busyKey || cleanName.length < 2) return;
    setBusyKey('super-enroll');
    setError('');
    setEnrollLastResult(null);
    try {
      const savedClient = await businessApi.operate(store, 'clients.save', {
        name: cleanName,
        phone: cleanPhone || null,
        email: null,
        active: true,
      });
      const clientId = String(savedClient.item?.id || '');
      if (!clientId) throw new Error('Não foi possível criar o cadastro do aluno.');

      const mapping = goalToQuickTemplateIds(enrollGoal);
      await fitnessPartnerComboApi.saveIntake(store, clientId, {
        ...EMPTY_STUDENT_INTAKE,
        primary_goal: enrollGoal,
        experience_level: enrollGoal === 'forca_massa' ? 'intermediario' : 'iniciante',
        weekly_days: enrollGoal === 'forca_massa' ? 4 : 3,
        updated_by_role: 'professional',
      });

      let quickCode = '';
      let assignedWorkoutTitle = '';
      if (canTraining) {
        const built = buildWorkoutFromTemplate(mapping.workoutTemplateId, () => crypto.randomUUID());
        if (built) {
          const existingApproved = workouts.find(
            (w) => w.status === 'approved' && w.title.trim() === built.title.trim(),
          );
          const wRes = await fitnessPartnerComboApi.quickAssignWorkout({
            store,
            clientId,
            workoutId: existingApproved?.id || null,
            title: built.title,
            level: built.level,
            description: built.description,
            exercises: built.exercises,
          });
          quickCode = wRes.quick_access_code;
          assignedWorkoutTitle = wRes.workout_title || built.title;
        }
      }

      let assignedNutritionTitle = '';
      if (enrollIncludeNutrition) {
        const tpl =
          NUTRITION_QUICK_TEMPLATES.find((t) => t.id === mapping.nutritionTemplateId) ||
          NUTRITION_QUICK_TEMPLATES[0];
        if (canNutrition) {
          const nRes = await fitnessPartnerComboApi.quickNutritionAction({
            store,
            clientId,
            action: 'deliver_template',
            title: tpl.title,
            meals: tpl.meals,
            notes: tpl.notes,
            authorName: partnerLink?.partner_name || '',
            authorRegistration: partnerLink?.registration || '',
          });
          quickCode = nRes.quick_access_code || quickCode;
          assignedNutritionTitle = tpl.title;
        } else {
          const nRes = await fitnessPartnerComboApi.quickNutritionAction({
            store,
            clientId,
            action: 'request_partner',
            notes: `Objetivo: ${mapping.shortGoalLabel}`,
          });
          quickCode = nRes.quick_access_code || quickCode;
        }
      }

      await Promise.all([loadHubData(), onReload()]);

      const portalUrl = buildStudentPortalInviteLink(origin, store, 'treinos', quickCode);
      const partnerWa =
        enrollIncludeNutrition && partnerLink
          ? buildWhatsAppShareUrl(
              partnerLink.whatsapp,
              buildPartnerNotifyWhatsAppMessage({
                partnerName: partnerLink.partner_name,
                studentName: cleanName,
                packageTitle: 'Novo aluno · ' + mapping.shortGoalLabel,
                partnerShareCents: Math.round((24900 * partnerLink.default_split_bps) / 10000),
                goalLabel: mapping.shortGoalLabel,
                pixConfirmed: true,
              }),
            )
          : null;

      setEnrollLastResult({
        studentName: cleanName,
        studentPhone: cleanPhone,
        workoutTitle: assignedWorkoutTitle,
        nutritionTitle: assignedNutritionTitle,
        portalUrl,
        partnerWhatsappUrl: partnerWa,
      });
      setEnrollName('');
      setEnrollPhone('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a matrícula rápida.');
    } finally {
      setBusyKey('');
    }
  };

  const copyQuickPortalLink = async (client: BusinessRecord) => {
    const pre = preMap.get(client.id);
    const link = buildStudentPortalInviteLink(origin, store, 'treinos', pre?.quick_access_code);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(client.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === client.id ? '' : curr)), 2200);
    } catch {
      setError('Não foi possível copiar automaticamente neste navegador.');
    }
  };

  return (
    <section className="fo-oneclick-hub" aria-label={singleClientId ? 'Central 1-Clique deste aluno' : 'Central Rápida em 1 Clique'}>
      {!singleClientId && (
        <div className="fo-oneclick-topbar">
          <div>
            <h2>Central Rápida · 1 Clique</h2>
            <p>Aluno, treino, nutricionista e link do WhatsApp juntos na mesma tela.</p>
          </div>
          <button
            type="button"
            className="primary-button fo-super-enroll-trigger"
            aria-expanded={enrollOpen}
            onClick={() => {
              setEnrollOpen((v) => !v);
              setEnrollLastResult(null);
            }}
          >
            <UserPlus size={18} aria-hidden="true" />
            <span>{enrollOpen ? 'Fechar matrícula rápida' : 'Novo Aluno Rápido (1 clique)'}</span>
          </button>
        </div>
      )}

      {error && (
        <div className="fo-oneclick-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="secondary-button" onClick={() => setError('')}>
            Fechar
          </button>
        </div>
      )}

      {feedback && (
        <div className="fo-oneclick-success" role="status">
          <div>
            <Check size={18} aria-hidden="true" />
            <strong>{feedback.text}</strong>
          </div>
          <div className="fo-oneclick-success__actions">
            {feedback.whatsappUrl && (
              <a
                className="fo-whatsapp-button"
                href={feedback.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={17} aria-hidden="true" />
                <span>Mandar no WhatsApp agora</span>
              </a>
            )}
            <button type="button" className="secondary-button" onClick={() => setFeedback(null)}>
              Ok
            </button>
          </div>
        </div>
      )}

      {!singleClientId && enrollOpen && (
        <div className="fo-super-enroll-panel">
          {enrollLastResult ? (
            <div className="fo-stack">
              <div className="fo-intake-summary">
                <strong>Tudo pronto para {enrollLastResult.studentName}!</strong>
                <small>
                  {[
                    enrollLastResult.workoutTitle && `Treino liberado: ${enrollLastResult.workoutTitle}`,
                    enrollLastResult.nutritionTitle
                      ? `Cardápio liberado: ${enrollLastResult.nutritionTitle}`
                      : enrollIncludeNutrition
                        ? 'Pedido registrado para a nutricionista'
                        : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <div className="fo-actions">
                <a
                  className="fo-whatsapp-button"
                  href={buildWhatsAppShareUrl(
                    enrollLastResult.studentPhone,
                    buildOneClickStudentWelcomeMessage({
                      studentName: enrollLastResult.studentName,
                      workoutTitle: enrollLastResult.workoutTitle,
                      nutritionTitle: enrollLastResult.nutritionTitle,
                      portalUrl: enrollLastResult.portalUrl,
                    }),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={18} aria-hidden="true" />
                  <span>Enviar Ficha + Link no WhatsApp do Aluno</span>
                </a>
                {enrollLastResult.partnerWhatsappUrl && (
                  <a
                    className="secondary-button"
                    href={enrollLastResult.partnerWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Salad size={17} aria-hidden="true" />
                    <span>Avisar Nutricionista no WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setEnrollLastResult(null)}
                >
                  + Cadastrar outro aluno
                </button>
              </div>
            </div>
          ) : (
            <form className="fo-stack" onSubmit={submitSuperEnroll}>
              <h3>Matricular + Liberar Treino + Link no Zap</h3>
              <div className="fo-fields">
                <label>
                  Nome do aluno *
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={enrollName}
                    onChange={(e) => setEnrollName(e.target.value)}
                    placeholder="Ex.: Carlos Eduardo"
                  />
                </label>
                <label>
                  WhatsApp (opcional)
                  <input
                    type="tel"
                    maxLength={30}
                    value={enrollPhone}
                    onChange={(e) => setEnrollPhone(e.target.value)}
                    placeholder="(27) 99999-9999"
                  />
                </label>
              </div>

              <div className="fo-choice-group">
                <p className="fo-choice-group__title">Qual o objetivo principal? (já escolhe o modelo ideal)</p>
                <div className="fo-choice-grid">
                  {INTAKE_GOALS.map((goal) => (
                    <button
                      key={goal.id}
                      type="button"
                      className="fo-choice-btn"
                      aria-pressed={enrollGoal === goal.id}
                      onClick={() => setEnrollGoal(goal.id)}
                    >
                      <span>{goal.label}</span>
                      <small>{goalToQuickTemplateIds(goal.id).shortGoalLabel}</small>
                    </button>
                  ))}
                </div>
              </div>

              <label className="fo-check">
                <input
                  type="checkbox"
                  checked={enrollIncludeNutrition}
                  onChange={(e) => setEnrollIncludeNutrition(e.target.checked)}
                />
                <span>
                  {canNutrition
                    ? 'Já liberar também o cardápio prático correspondente ao objetivo'
                    : 'Já deixar pedido sinalizado para a nutricionista parceira'}
                </span>
              </label>

              <div className="fo-actions">
                <button
                  type="submit"
                  className="primary-button"
                  disabled={busyKey === 'super-enroll' || enrollName.trim().length < 2}
                >
                  <Zap size={17} aria-hidden="true" />
                  <span>
                    {busyKey === 'super-enroll'
                      ? 'Preparando tudo…'
                      : 'Concluir tudo em 1 clique'}
                  </span>
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busyKey === 'super-enroll'}
                  onClick={() => setEnrollOpen(false)}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {!singleClientId && clients.filter((c) => c.active !== false).length > 3 && (
        <label className="fo-oneclick-search">
          <span className="sr-only">Filtrar aluno na central rápida</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar aluno por nome ou telefone…"
          />
        </label>
      )}

      {activeClients.length === 0 ? (
        <div className="fo-oneclick-empty">
          <p>
            {search.trim()
              ? 'Nenhum aluno encontrado com esse filtro.'
              : 'Toque em "Novo Aluno Rápido (1 clique)" acima para matricular e já entregar o primeiro treino em segundos.'}
          </p>
        </div>
      ) : (
        <div className="fo-oneclick-list">
          {activeClients.slice(0, singleClientId ? 1 : 12).map((client) => {
            const pre = preMap.get(client.id);
            const currentWorkout = pre?.workout_id ? workoutById.get(pre.workout_id) : undefined;
            const clientOrders = orders.filter((o) => o.client_id === client.id && o.state !== 'cancelled');
            const clientCombos = combos.filter((c) => c.client_id === client.id && c.payment_state !== 'cancelled');
            const isPaid =
              clientOrders.some((o) => o.state === 'paid') ||
              clientCombos.some((c) => c.payment_state === 'paid');
            const hasPendingPayment =
              clientOrders.some((o) => o.state === 'pending') ||
              clientCombos.some((c) => c.payment_state === 'pending');

            const nutritionReady =
              pre?.nutrition_status === 'ready' ||
              clientCombos.some((c) => c.nutrition_state === 'delivered');
            const nutritionRequested =
              !nutritionReady &&
              (pre?.nutrition_status === 'requested' ||
                clientCombos.some((c) => c.nutrition_state === 'pending'));

            const portalLink = buildStudentPortalInviteLink(origin, store, 'treinos', pre?.quick_access_code);
            const studentWaUrl = buildWhatsAppShareUrl(
              typeof client.phone === 'string' ? client.phone : '',
              buildOneClickStudentWelcomeMessage({
                studentName: String(client.name || 'Aluno'),
                workoutTitle: currentWorkout?.title,
                nutritionTitle: pre?.nutrition_status === 'ready' ? pre.nutrition_title : undefined,
                portalUrl: portalLink,
              }),
            );

            const workoutPickerOpen = expandedWorkoutPicker === client.id;
            const nutritionPickerOpen = expandedNutritionPicker === client.id;

            return (
              <article className="fo-student-unified-card" key={client.id}>
                <div className="fo-student-unified-card__head">
                  <div className="fo-student-unified-card__identity">
                    <span className="fo-avatar" aria-hidden="true">
                      {String(client.name || 'A').slice(0, 1)}
                    </span>
                    <div>
                      <h3>{String(client.name || 'Aluno')}</h3>
                      {Boolean(client.phone || client.email) && (
                        <small>{[client.phone, client.email].filter(Boolean).map(String).join(' · ')}</small>
                      )}
                    </div>
                  </div>
                  <div className="fo-student-unified-card__quick-links">
                    <a
                      className="fo-whatsapp-chip"
                      href={studentWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Enviar ficha e link no WhatsApp do aluno"
                    >
                      <MessageCircle size={15} aria-hidden="true" />
                      <span>Zap do aluno</span>
                    </a>
                    <button
                      type="button"
                      className="fo-icon-chip"
                      onClick={() => void copyQuickPortalLink(client)}
                      title="Copiar link direto da ficha"
                    >
                      {copiedId === client.id ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                      <span>{copiedId === client.id ? 'Copiado' : 'Link'}</span>
                    </button>
                  </div>
                </div>

                {/* 3 Pilares na mesma visão: Treino · Nutrição · Cobrança */}
                <div className="fo-student-pillars">
                  {/* PILAR 1: TREINO */}
                  <div className={`fo-pillar ${currentWorkout || pre?.workout_id ? 'is-ready' : ''}`}>
                    <div className="fo-pillar__header">
                      <span className="fo-pillar__label">
                        <Dumbbell size={15} aria-hidden="true" /> Treino
                      </span>
                      <strong className="fo-pillar__state">
                        {currentWorkout
                          ? currentWorkout.title
                          : pre?.workout_id
                            ? 'Ficha liberada'
                            : 'Sem treino ativo'}
                      </strong>
                    </div>
                    {canTraining && (
                      <div className="fo-pillar__actions">
                        <button
                          type="button"
                          className="fo-oneclick-btn"
                          aria-expanded={workoutPickerOpen}
                          onClick={() =>
                            setExpandedWorkoutPicker(workoutPickerOpen ? null : client.id)
                          }
                        >
                          <Zap size={15} aria-hidden="true" />
                          <span>{currentWorkout || pre?.workout_id ? 'Trocar em 1 clique' : 'Liberar treino em 1 clique'}</span>
                        </button>
                        <Link
                          className="fo-detail-link"
                          to={`${officePaths.training}?person=${encodeURIComponent(client.id)}${currentWorkout ? '' : '&action=new'}`}
                        >
                          <SlidersHorizontal size={14} aria-hidden="true" />
                          <span>Personalizar</span>
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* PILAR 2: NUTRIÇÃO */}
                  <div className={`fo-pillar ${nutritionReady ? 'is-ready' : nutritionRequested ? 'is-pending' : ''}`}>
                    <div className="fo-pillar__header">
                      <span className="fo-pillar__label">
                        <Salad size={15} aria-hidden="true" /> Nutrição
                      </span>
                      <strong className="fo-pillar__state">
                        {nutritionReady
                          ? pre?.nutrition_title || 'Cardápio entregue'
                          : nutritionRequested
                            ? 'Aguardando nutricionista'
                            : 'Não solicitado'}
                      </strong>
                    </div>
                    <div className="fo-pillar__actions">
                      <button
                        type="button"
                        className="fo-oneclick-btn"
                        disabled={busyKey === `np:${client.id}`}
                        onClick={() => void triggerPartnerNutritionOneClick(client)}
                      >
                        <MessageCircle size={15} aria-hidden="true" />
                        <span>{nutritionRequested ? 'Reenviar p/ Nutri' : 'Acionar Nutri (1 clique)'}</span>
                      </button>
                      <button
                        type="button"
                        className="fo-detail-btn"
                        aria-expanded={nutritionPickerOpen}
                        onClick={() =>
                          setExpandedNutritionPicker(nutritionPickerOpen ? null : client.id)
                        }
                      >
                        <Plus size={14} aria-hidden="true" />
                        <span>Cardápio 1 clique / PDF</span>
                      </button>
                    </div>
                  </div>

                  {/* PILAR 3: PAGAMENTO / FICHA */}
                  {commercial && (
                    <div className={`fo-pillar ${isPaid ? 'is-ready' : hasPendingPayment ? 'is-pending' : ''}`}>
                      <div className="fo-pillar__header">
                        <span className="fo-pillar__label">
                          <Wallet size={15} aria-hidden="true" /> Pacote / Pix
                        </span>
                        <strong className="fo-pillar__state">
                          {isPaid
                            ? 'Pagamento em dia'
                            : hasPendingPayment
                              ? 'Pix aguardando confirmação'
                              : 'Sem cobrança ativa'}
                        </strong>
                      </div>
                      <div className="fo-pillar__actions">
                        <button
                          type="button"
                          className="fo-oneclick-btn"
                          onClick={() => onOpenQuickSaleForClient(client.id)}
                        >
                          <Zap size={15} aria-hidden="true" />
                          <span>Cobrar / Combo (3 toques)</span>
                        </button>
                        {singleClientId && onOpenIntakeTab ? (
                          <button type="button" className="fo-detail-btn" onClick={onOpenIntakeTab}>
                            <span>Ficha de cadastro</span>
                          </button>
                        ) : (
                          <Link
                            className="fo-detail-link"
                            to={`${officePaths.people}?person=${encodeURIComponent(client.id)}`}
                          >
                            <span>Ficha completa</span>
                            <ChevronRight size={14} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* GAVETA INLINE DE TREINOS EM 1 CLIQUE (Modelos prontos + Fichas já salvas pelo personal) */}
                {workoutPickerOpen && canTraining && (
                  <div className="fo-inline-drawer" role="region" aria-label={`Escolher treino em 1 clique para ${String(client.name)}`}>
                    <div className="fo-inline-drawer__section">
                      <span className="fo-inline-drawer__title">Modelos prontos da casa (1 toque já aprova e entrega):</span>
                      <div className="fo-quick-chip-grid">
                        {FITNESS_WORKOUT_TEMPLATES.map((tpl) => {
                          const key = `w:${client.id}:${tpl.id}`;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              className="fo-quick-model-btn"
                              disabled={Boolean(busyKey)}
                              onClick={() => void assignTemplateInOneClick(client, tpl.id)}
                            >
                              <strong>{busyKey === key ? 'Liberando…' : tpl.label}</strong>
                              <small>{tpl.summary}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {savedWorkoutsForQuickPick.length > 0 && (
                      <div className="fo-inline-drawer__section">
                        <span className="fo-inline-drawer__title">Suas fichas salvas (1 toque para reutilizar):</span>
                        <div className="fo-quick-chip-grid">
                          {savedWorkoutsForQuickPick.map((w) => {
                            const key = `ws:${client.id}:${w.id}`;
                            return (
                              <button
                                key={w.id}
                                type="button"
                                className="fo-quick-model-btn is-saved"
                                disabled={Boolean(busyKey)}
                                onClick={() => void assignSavedWorkoutInOneClick(client, w)}
                              >
                                <strong>{busyKey === key ? 'Liberando…' : w.title}</strong>
                                <small>
                                  {w.exercises.length} exercícios · {w.status === 'approved' ? 'Aprovada' : 'Rascunho (aprova junto)'}
                                </small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="fo-inline-drawer__footer">
                      <Link
                        className="secondary-button"
                        to={`${officePaths.training}?person=${encodeURIComponent(client.id)}&action=new`}
                      >
                        Montar ficha detalhada do zero
                      </Link>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setExpandedWorkoutPicker(null)}
                      >
                        Fechar opções
                      </button>
                    </div>
                  </div>
                )}

                {/* GAVETA INLINE DE NUTRIÇÃO EM 1 CLIQUE (Modelos prontos + Planos salvos + Anexar PDF) */}
                {nutritionPickerOpen && (
                  <div className="fo-inline-drawer" role="region" aria-label={`Opções rápidas de nutrição para ${String(client.name)}`}>
                    <div className="fo-inline-drawer__section">
                      <span className="fo-inline-drawer__title">Cardápios didáticos prontos (1 toque libera com trocas fáceis):</span>
                      <div className="fo-quick-chip-grid">
                        {NUTRITION_QUICK_TEMPLATES.map((tpl) => {
                          const key = `nt:${client.id}:${tpl.title}`;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              className="fo-quick-model-btn"
                              disabled={Boolean(busyKey)}
                              onClick={() =>
                                void deliverNutritionTemplateOneClick(client, {
                                  title: tpl.title,
                                  notes: tpl.notes,
                                  meals: tpl.meals,
                                })
                              }
                            >
                              <strong>{busyKey === key ? 'Liberando…' : tpl.label}</strong>
                              <small>{tpl.summary}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {savedNutritionForQuickPick.length > 0 && (
                      <div className="fo-inline-drawer__section">
                        <span className="fo-inline-drawer__title">Planos já salvos pela nutricionista:</span>
                        <div className="fo-quick-chip-grid">
                          {savedNutritionForQuickPick.map((plan) => {
                            const key = `nt:${client.id}:${plan.title}`;
                            return (
                              <button
                                key={plan.id}
                                type="button"
                                className="fo-quick-model-btn is-saved"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  void deliverNutritionTemplateOneClick(client, {
                                    title: plan.title,
                                    notes: plan.notes,
                                    meals: plan.meals,
                                  })
                                }
                              >
                                <strong>{busyKey === key ? 'Liberando…' : plan.title}</strong>
                                <small>{plan.meals.length} refeições cadastradas</small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="fo-inline-drawer__footer">
                      {singleClientId && onOpenNutritionDocsTab ? (
                        <button type="button" className="secondary-button" onClick={onOpenNutritionDocsTab}>
                          <FileUp size={16} aria-hidden="true" />
                          <span>Anexar PDF da nutricionista</span>
                        </button>
                      ) : (
                        <Link
                          className="secondary-button"
                          to={`${officePaths.nutrition}?person=${encodeURIComponent(client.id)}`}
                        >
                          <FileUp size={16} aria-hidden="true" />
                          <span>Anexar PDF ou editar refeição por refeição</span>
                        </Link>
                      )}
                      {partnerLink && (
                        <span className="fo-muted">
                          Parceira ativa: {partnerLink.partner_name} (divisão padrão{' '}
                          {formatMoneyCents(Math.round((24900 * partnerLink.default_split_bps) / 10000))} no combo)
                        </span>
                      )}
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setExpandedNutritionPicker(null)}
                      >
                        Fechar opções
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

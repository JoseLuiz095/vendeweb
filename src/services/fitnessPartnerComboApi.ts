import { restFetch, SupabaseHttpError } from '../lib/supabaseRest';
import {
  calculateComboSplit,
  EMPTY_STUDENT_INTAKE,
  type QuickPackageKind,
  type StudentIntakeData,
} from '../fitness/fitnessDidacticCatalog';

export type FitnessPartnerLink = {
  id: string;
  store_id: string;
  partner_store_id: string | null;
  partner_user_id: string | null;
  partner_role: 'nutrition' | 'training';
  partner_name: string;
  council: 'CRN' | 'CREF' | 'OUTRO';
  registration: string;
  whatsapp: string;
  pix_key: string;
  default_split_bps: number;
  active: boolean;
  created_at?: string;
  updated_at?: string;
};

export type FitnessComboOrder = {
  id: string;
  store_id: string;
  partner_link_id: string | null;
  partner_store_id: string | null;
  client_id: string | null;
  offer_id: string | null;
  package_kind: QuickPackageKind;
  package_title: string;
  student_name: string;
  student_phone: string;
  goal_tag: string;
  total_cents: number;
  store_share_cents: number;
  partner_share_cents: number;
  origin: 'quick_sale' | 'express_storefront';
  payment_method: 'pix' | 'cash' | 'card';
  payment_state: 'pending' | 'paid' | 'cancelled';
  payout_state: 'not_applicable' | 'pending' | 'transferred';
  training_state: 'not_included' | 'pending' | 'delivered';
  nutrition_state: 'not_included' | 'pending' | 'delivered';
  request_key: string;
  created_at?: string;
};

export type ExpressLeadOrderResponse = {
  order_id: string;
  offer_name: string;
  total_cents: number;
  store_share_cents: number;
  partner_share_cents: number;
  pix?: {
    pix_key?: string | null;
    pix_copy_paste?: string | null;
    holder_name?: string | null;
  };
  localFallback?: boolean;
};

export type DailyMealProgress = {
  date: string;
  completedMeals: string[];
  waterCups: number;
};

const enc = encodeURIComponent;

function isSchemaMissingError(error: unknown): boolean {
  if (error instanceof SupabaseHttpError) {
    if (error.status === 404) return true;
    const text = `${error.details || ''} ${error.message}`.toLowerCase();
    return (
      text.includes('pgrst202') ||
      text.includes('pgrst205') ||
      text.includes('42p01') ||
      text.includes('could not find the table') ||
      text.includes('could not find the function') ||
      text.includes('does not exist')
    );
  }
  if (error instanceof Error) {
    const text = error.message.toLowerCase();
    return (
      text.includes('supabase não configurado') ||
      text.includes('pgrst202') ||
      text.includes('pgrst205') ||
      text.includes('does not exist')
    );
  }
  return false;
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* localStorage indisponível */
  }
}

const partnerLocalKey = (store: string) => `vendeweb.fitness.partner-links.v1:${store}`;
const comboLocalKey = (store: string) => `vendeweb.fitness.combo-orders.v1:${store}`;
const intakeLocalKey = (store: string, clientId: string) => `vendeweb.fitness.intake.v1:${store}:${clientId}`;
const mealDailyKey = (store: string, scopeId: string) => `vendeweb.fitness.meal-daily.v1:${store}:${scopeId}`;
const preassignLocalKey = (store: string) => `vendeweb.fitness.preassign.v1:${store}`;

export function todayBrazilDate(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const fitnessPartnerComboApi = {
  async listPartnerLinks(store: string): Promise<{ items: FitnessPartnerLink[]; localOnly: boolean }> {
    try {
      const rows = await restFetch<FitnessPartnerLink[]>(
        `food_fitness_partner_links?select=*&or=(store_id.eq.${enc(store)},partner_store_id.eq.${enc(store)})&order=created_at.asc`,
      );
      return { items: Array.isArray(rows) ? rows : [], localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        return { items: readStorage<FitnessPartnerLink[]>(partnerLocalKey(store), []), localOnly: true };
      }
      throw error;
    }
  },

  async savePartnerLink(
    store: string,
    input: Omit<FitnessPartnerLink, 'id' | 'store_id' | 'created_at' | 'updated_at'> & { id?: string },
  ): Promise<{ item: FitnessPartnerLink; localOnly: boolean }> {
    const payload = {
      store_id: store,
      partner_store_id: input.partner_store_id?.trim() || null,
      partner_user_id: input.partner_user_id?.trim() || null,
      partner_role: input.partner_role,
      partner_name: input.partner_name.trim(),
      council: input.council,
      registration: input.registration.trim(),
      whatsapp: input.whatsapp.trim(),
      pix_key: input.pix_key.trim(),
      default_split_bps: Math.max(0, Math.min(10000, Math.round(input.default_split_bps))),
      active: input.active,
      updated_at: new Date().toISOString(),
    };

    try {
      const path = input.id
        ? `food_fitness_partner_links?id=eq.${enc(input.id)}&store_id=eq.${enc(store)}`
        : 'food_fitness_partner_links';
      const rows = await restFetch<FitnessPartnerLink[]>(path, {
        method: input.id ? 'PATCH' : 'POST',
        prefer: 'return=representation',
        body: payload,
      });
      if (!Array.isArray(rows) || !rows[0]) {
        throw new Error('Não foi possível salvar o vínculo da parceria.');
      }
      return { item: rows[0], localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const list = readStorage<FitnessPartnerLink[]>(partnerLocalKey(store), []);
        const item: FitnessPartnerLink = {
          id: input.id || crypto.randomUUID(),
          ...payload,
        };
        const next = input.id ? list.map((row) => (row.id === input.id ? item : row)) : [...list, item];
        writeStorage(partnerLocalKey(store), next);
        return { item, localOnly: true };
      }
      throw error;
    }
  },

  async listComboOrders(store: string): Promise<{ items: FitnessComboOrder[]; localOnly: boolean }> {
    try {
      const rows = await restFetch<FitnessComboOrder[]>(
        `food_fitness_combo_orders?select=*&or=(store_id.eq.${enc(store)},partner_store_id.eq.${enc(store)})&order=created_at.desc&limit=150`,
      );
      return { items: Array.isArray(rows) ? rows : [], localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        return { items: readStorage<FitnessComboOrder[]>(comboLocalKey(store), []), localOnly: true };
      }
      throw error;
    }
  },

  async createQuickSale(input: {
    store: string;
    partnerLink: FitnessPartnerLink | null;
    clientId: string | null;
    offerId?: string | null;
    packageKind: QuickPackageKind;
    packageTitle: string;
    studentName: string;
    studentPhone: string;
    goalTag?: string;
    totalCents: number;
    partnerSplitBps?: number;
    paymentMethod: 'pix' | 'cash' | 'card';
    paymentDone: boolean;
    requestKey: string;
  }): Promise<{ item: FitnessComboOrder; localOnly: boolean }> {
    const splitBps =
      input.packageKind === 'combo' && input.partnerLink
        ? input.partnerSplitBps ?? input.partnerLink.default_split_bps
        : input.packageKind === 'nutrition' && input.partnerLink?.partner_role === 'nutrition'
          ? 10000
          : 0;
    const split = calculateComboSplit(input.totalCents, splitBps);

    const payload = {
      store_id: input.store,
      partner_link_id: split.partnerShareCents > 0 || input.packageKind === 'combo' ? input.partnerLink?.id || null : null,
      partner_store_id:
        split.partnerShareCents > 0 || input.packageKind === 'combo'
          ? input.partnerLink?.partner_store_id || null
          : null,
      client_id: input.clientId,
      offer_id: input.offerId || null,
      package_kind: input.packageKind,
      package_title: input.packageTitle.trim(),
      student_name: input.studentName.trim(),
      student_phone: input.studentPhone.trim(),
      goal_tag: (input.goalTag || '').trim(),
      total_cents: split.totalCents,
      store_share_cents: split.storeShareCents,
      partner_share_cents: split.partnerShareCents,
      origin: 'quick_sale' as const,
      payment_method: input.paymentMethod,
      payment_state: input.paymentDone ? ('paid' as const) : ('pending' as const),
      payout_state: split.partnerShareCents > 0 ? ('pending' as const) : ('not_applicable' as const),
      training_state: input.packageKind === 'nutrition' ? ('not_included' as const) : ('pending' as const),
      nutrition_state: input.packageKind === 'training' ? ('not_included' as const) : ('pending' as const),
      request_key: input.requestKey,
    };

    try {
      const rows = await restFetch<FitnessComboOrder[]>(
        'food_fitness_combo_orders?on_conflict=store_id,request_key',
        {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=representation',
          body: payload,
        },
      );
      if (!Array.isArray(rows) || !rows[0]) {
        throw new Error('Não foi possível salvar a venda rápida.');
      }
      return { item: rows[0], localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const list = readStorage<FitnessComboOrder[]>(comboLocalKey(input.store), []);
        const existing = list.find((row) => row.request_key === input.requestKey);
        if (existing) return { item: existing, localOnly: true };
        const item: FitnessComboOrder = {
          id: crypto.randomUUID(),
          ...payload,
          created_at: new Date().toISOString(),
        };
        writeStorage(comboLocalKey(input.store), [item, ...list]);
        return { item, localOnly: true };
      }
      throw error;
    }
  },

  async updateComboOrderState(
    store: string,
    orderId: string,
    patch: Partial<Pick<FitnessComboOrder, 'payment_state' | 'payout_state' | 'training_state' | 'nutrition_state'>>,
  ): Promise<{ localOnly: boolean }> {
    try {
      await restFetch(`food_fitness_combo_orders?id=eq.${enc(orderId)}&store_id=eq.${enc(store)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { ...patch, updated_at: new Date().toISOString() },
      });
      return { localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const list = readStorage<FitnessComboOrder[]>(comboLocalKey(store), []);
        const next = list.map((row) => (row.id === orderId ? { ...row, ...patch } : row));
        writeStorage(comboLocalKey(store), next);
        return { localOnly: true };
      }
      throw error;
    }
  },

  async deliverComboPart(store: string, orderId: string, purpose: 'training' | 'nutrition'): Promise<{ localOnly: boolean }> {
    try {
      await restFetch('rpc/food_fitness_combo_partner_deliver_v1', {
        method: 'POST',
        body: { p_combo_order_id: orderId, p_purpose: purpose },
      });
      return { localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const patch =
          purpose === 'training' ? { training_state: 'delivered' as const } : { nutrition_state: 'delivered' as const };
        return this.updateComboOrderState(store, orderId, patch);
      }
      throw error;
    }
  },

  async createExpressOrder(input: {
    store: string;
    offerId: string;
    offerName: string;
    priceCents: number;
    studentName: string;
    studentPhone: string;
    goalTag: string;
    requestKey: string;
  }): Promise<ExpressLeadOrderResponse> {
    try {
      return await restFetch<ExpressLeadOrderResponse>('rpc/food_fitness_express_lead_order_v1', {
        method: 'POST',
        body: {
          p_store: input.store,
          p_offer_id: input.offerId,
          p_student_name: input.studentName.trim(),
          p_student_phone: input.studentPhone.trim(),
          p_goal_tag: input.goalTag.trim(),
          p_request_key: input.requestKey,
        },
      });
    } catch (error) {
      if (isSchemaMissingError(error)) {
        let pix: ExpressLeadOrderResponse['pix'] = {};
        try {
          pix = await restFetch<ExpressLeadOrderResponse['pix']>('rpc/food_fitness_pix_v1', {
            method: 'POST',
            body: { p_store: input.store },
          });
        } catch {
          pix = {};
        }
        const localOrder = await this.createQuickSale({
          store: input.store,
          partnerLink: null,
          clientId: null,
          offerId: input.offerId,
          packageKind: 'training',
          packageTitle: input.offerName,
          studentName: input.studentName,
          studentPhone: input.studentPhone,
          goalTag: input.goalTag,
          totalCents: input.priceCents,
          paymentMethod: 'pix',
          paymentDone: false,
          requestKey: input.requestKey,
        });
        return {
          order_id: localOrder.item.id,
          offer_name: input.offerName,
          total_cents: input.priceCents,
          store_share_cents: input.priceCents,
          partner_share_cents: 0,
          pix: pix || {},
          localFallback: true,
        };
      }
      throw error;
    }
  },

  async getIntake(store: string, clientId: string, token?: string): Promise<{ data: StudentIntakeData; localOnly: boolean }> {
    try {
      const rows = await restFetch<StudentIntakeData[]>(
        `food_fitness_student_intake?select=*&store_id=eq.${enc(store)}&client_id=eq.${enc(clientId)}&limit=1`,
        { token },
      );
      if (Array.isArray(rows) && rows[0]) {
        const row = rows[0];
        const normalized: StudentIntakeData = {
          primary_goal: row.primary_goal || '',
          experience_level: row.experience_level || '',
          weekly_days: row.weekly_days ?? 3,
          joint_cares: Array.isArray(row.joint_cares) ? row.joint_cares : [],
          dietary_tags: Array.isArray(row.dietary_tags) ? row.dietary_tags : [],
          routine_meals: Array.isArray(row.routine_meals) ? row.routine_meals : EMPTY_STUDENT_INTAKE.routine_meals,
          water_cups_goal: Number(row.water_cups_goal) || 8,
          short_note: row.short_note || '',
          updated_by_role: row.updated_by_role === 'student' ? 'student' : 'professional',
          updated_at: row.updated_at,
        };
        return { data: normalized, localOnly: false };
      }
      const cached = readStorage<StudentIntakeData | null>(intakeLocalKey(store, clientId), null);
      return { data: cached || { ...EMPTY_STUDENT_INTAKE }, localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const cached = readStorage<StudentIntakeData | null>(intakeLocalKey(store, clientId), null);
        return { data: cached || { ...EMPTY_STUDENT_INTAKE }, localOnly: true };
      }
      throw error;
    }
  },

  async saveIntake(
    store: string,
    clientId: string,
    intake: StudentIntakeData,
    studentUserId?: string | null,
    token?: string,
  ): Promise<{ data: StudentIntakeData; localOnly: boolean }> {
    const clean: StudentIntakeData = {
      primary_goal: intake.primary_goal,
      experience_level: intake.experience_level,
      weekly_days: intake.weekly_days,
      joint_cares: [...new Set(intake.joint_cares)],
      dietary_tags: [...new Set(intake.dietary_tags)],
      routine_meals: [...new Set(intake.routine_meals)],
      water_cups_goal: Math.max(1, Math.min(30, Math.round(intake.water_cups_goal || 8))),
      short_note: intake.short_note.trim().slice(0, 500),
      updated_by_role: intake.updated_by_role,
      updated_at: new Date().toISOString(),
    };
    writeStorage(intakeLocalKey(store, clientId), clean);

    try {
      await restFetch('food_fitness_student_intake?on_conflict=store_id,client_id', {
        method: 'POST',
        token,
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          store_id: store,
          client_id: clientId,
          student_user_id: studentUserId || null,
          ...clean,
        },
      });
      return { data: clean, localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        return { data: clean, localOnly: true };
      }
      throw error;
    }
  },

  getDailyMealProgress(store: string, scopeId = 'student'): DailyMealProgress {
    const today = todayBrazilDate();
    const saved = readStorage<DailyMealProgress | null>(mealDailyKey(store, scopeId), null);
    if (!saved || saved.date !== today) {
      return { date: today, completedMeals: [], waterCups: 0 };
    }
    return {
      date: today,
      completedMeals: Array.isArray(saved.completedMeals) ? saved.completedMeals : [],
      waterCups: Number.isFinite(saved.waterCups) ? saved.waterCups : 0,
    };
  },

  saveDailyMealProgress(store: string, progress: DailyMealProgress, scopeId = 'student'): DailyMealProgress {
    const clean: DailyMealProgress = {
      date: todayBrazilDate(),
      completedMeals: [...new Set(progress.completedMeals)],
      waterCups: Math.max(0, Math.min(30, Math.round(progress.waterCups))),
    };
    writeStorage(mealDailyKey(store, scopeId), clean);
    return clean;
  },

  async listPreassignments(
    store: string,
    token?: string,
  ): Promise<{ items: FitnessClientPreassignment[]; localOnly: boolean }> {
    try {
      const rows = await restFetch<FitnessClientPreassignment[]>(
        `food_fitness_client_preassignments?select=*&store_id=eq.${enc(store)}&order=updated_at.desc&limit=300`,
        token ? { token } : undefined,
      );
      return { items: Array.isArray(rows) ? rows : [], localOnly: false };
    } catch (error) {
      if (isSchemaMissingError(error)) {
        return {
          items: readStorage<FitnessClientPreassignment[]>(preassignLocalKey(store), []),
          localOnly: true,
        };
      }
      throw error;
    }
  },

  async quickAssignWorkout(input: {
    store: string;
    clientId: string;
    workoutId?: string | null;
    title?: string;
    level?: 'basic' | 'medium' | 'advanced';
    description?: string;
    exercises?: Array<{
      name: string;
      sets: number;
      repetitions: string;
      rest_seconds: number;
      load_or_effort: string;
      instructions: string;
      alternative: string;
      day?: string;
      media_key?: string;
    }>;
  }): Promise<QuickAssignWorkoutResult> {
    const formattedExercises = (input.exercises || []).map((ex) => ({
      name: ex.name,
      sets: ex.sets,
      repetitions: ex.repetitions,
      rest_seconds: ex.rest_seconds,
      load_or_effort: ex.load_or_effort,
      instructions: ex.instructions,
      alternative: ex.alternative,
      day: ex.day || 'A',
      media_key: ex.media_key || '',
    }));

    try {
      return await restFetch<QuickAssignWorkoutResult>('rpc/food_fitness_quick_assign_workout_v1', {
        method: 'POST',
        body: {
          p_store: input.store,
          p_client: input.clientId,
          p_workout_id: input.workoutId || null,
          p_title: input.title || '',
          p_level: input.level || 'basic',
          p_description: input.description || '',
          p_exercises: formattedExercises,
        },
      });
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const list = readStorage<FitnessClientPreassignment[]>(preassignLocalKey(input.store), []);
        const existing = list.find((item) => item.client_id === input.clientId);
        const code = existing?.quick_access_code || crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const workoutId = input.workoutId || crypto.randomUUID();
        const nextRow: FitnessClientPreassignment = {
          store_id: input.store,
          client_id: input.clientId,
          workout_id: workoutId,
          nutrition_title: existing?.nutrition_title || '',
          nutrition_meals: existing?.nutrition_meals || [],
          nutrition_notes: existing?.nutrition_notes || '',
          nutrition_restrictions: existing?.nutrition_restrictions || '',
          nutrition_valid_until: existing?.nutrition_valid_until || null,
          nutrition_author_name: existing?.nutrition_author_name || '',
          nutrition_author_registration: existing?.nutrition_author_registration || '',
          nutrition_status: existing?.nutrition_status || 'none',
          quick_access_code: code,
          updated_at: new Date().toISOString(),
        };
        const merged = existing
          ? list.map((item) => (item.client_id === input.clientId ? nextRow : item))
          : [nextRow, ...list];
        writeStorage(preassignLocalKey(input.store), merged);
        return {
          workout_id: workoutId,
          workout_title: input.title || 'Ficha atribuída',
          client_id: input.clientId,
          quick_access_code: code,
          student_linked: false,
          consent_active: false,
          localOnly: true,
        };
      }
      throw error;
    }
  },

  async quickNutritionAction(input: {
    store: string;
    clientId: string;
    action: 'request_partner' | 'deliver_template';
    title?: string;
    meals?: unknown[];
    notes?: string;
    restrictions?: string;
    validUntil?: string | null;
    authorName?: string;
    authorRegistration?: string;
  }): Promise<QuickNutritionActionResult> {
    try {
      return await restFetch<QuickNutritionActionResult>('rpc/food_fitness_quick_nutrition_action_v1', {
        method: 'POST',
        body: {
          p_store: input.store,
          p_client: input.clientId,
          p_action: input.action,
          p_title: input.title || '',
          p_meals: input.meals || [],
          p_notes: input.notes || '',
          p_restrictions: input.restrictions || '',
          p_valid_until: input.validUntil || null,
          p_author_name: input.authorName || '',
          p_author_registration: input.authorRegistration || '',
        },
      });
    } catch (error) {
      if (isSchemaMissingError(error)) {
        const list = readStorage<FitnessClientPreassignment[]>(preassignLocalKey(input.store), []);
        const existing = list.find((item) => item.client_id === input.clientId);
        const code = existing?.quick_access_code || crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const status =
          input.action === 'deliver_template'
            ? 'ready'
            : existing?.nutrition_status === 'ready'
              ? 'ready'
              : 'requested';
        const nextRow: FitnessClientPreassignment = {
          store_id: input.store,
          client_id: input.clientId,
          workout_id: existing?.workout_id || null,
          nutrition_title: input.action === 'deliver_template' ? input.title || 'Plano alimentar' : existing?.nutrition_title || '',
          nutrition_meals: input.action === 'deliver_template' ? (input.meals || []) : existing?.nutrition_meals || [],
          nutrition_notes: input.notes || existing?.nutrition_notes || '',
          nutrition_restrictions: input.restrictions || existing?.nutrition_restrictions || '',
          nutrition_valid_until: input.validUntil || existing?.nutrition_valid_until || null,
          nutrition_author_name: input.authorName || existing?.nutrition_author_name || 'Nutricionista parceira',
          nutrition_author_registration: input.authorRegistration || existing?.nutrition_author_registration || '',
          nutrition_status: status,
          quick_access_code: code,
          updated_at: new Date().toISOString(),
        };
        const merged = existing
          ? list.map((item) => (item.client_id === input.clientId ? nextRow : item))
          : [nextRow, ...list];
        writeStorage(preassignLocalKey(input.store), merged);
        return {
          client_id: input.clientId,
          nutrition_status: status,
          nutrition_title: nextRow.nutrition_title,
          quick_access_code: code,
          localOnly: true,
        };
      }
      throw error;
    }
  },

  async getPublicQuickSheet(store: string, code: string): Promise<PublicQuickSheet | null> {
    const clean = code.trim();
    if (clean.length < 6) return null;
    try {
      return await restFetch<PublicQuickSheet>('rpc/food_fitness_public_quick_sheet_v1', {
        method: 'POST',
        body: { p_store: store, p_code: clean },
      });
    } catch {
      return null;
    }
  },

  async claimPreassignment(
    store: string,
    token: string,
    code?: string | null,
  ): Promise<ClaimPreassignmentResult | null> {
    try {
      return await restFetch<ClaimPreassignmentResult>('rpc/food_fitness_claim_preassignment_v1', {
        method: 'POST',
        token,
        body: { p_store: store, p_code: (code || '').trim() },
      });
    } catch (error) {
      if (isSchemaMissingError(error)) return null;
      return null;
    }
  },
};

export type FitnessClientPreassignment = {
  store_id: string;
  client_id: string;
  workout_id: string | null;
  workout_professional_user_id?: string | null;
  nutrition_title: string;
  nutrition_meals: unknown[];
  nutrition_notes: string;
  nutrition_restrictions: string;
  nutrition_valid_until: string | null;
  nutrition_professional_user_id?: string | null;
  nutrition_author_name: string;
  nutrition_author_registration: string;
  nutrition_status: 'none' | 'requested' | 'ready';
  quick_access_code: string;
  updated_at?: string;
};

export type QuickAssignWorkoutResult = {
  workout_id: string;
  workout_title: string;
  client_id: string;
  quick_access_code: string;
  student_linked: boolean;
  consent_active: boolean;
  localOnly?: boolean;
};

export type QuickNutritionActionResult = {
  client_id: string;
  nutrition_status: 'none' | 'requested' | 'ready';
  nutrition_title?: string;
  quick_access_code: string;
  clinical_plan_id?: string | null;
  localOnly?: boolean;
};

export type PublicQuickSheet = {
  store_id: string;
  store_name: string;
  client_id: string;
  student_first_name: string;
  nutrition_status: 'none' | 'requested' | 'ready';
  workout: import('./fitnessApi').FitnessWorkout | null;
  nutrition_plan: import('./fitnessNutritionApi').NutritionPlan | null;
};

export type ClaimPreassignmentResult = {
  claimed: boolean;
  client_id?: string;
  workout_id?: string | null;
  nutrition_status?: 'none' | 'requested' | 'ready';
  nutrition_plan?: import('./fitnessNutritionApi').NutritionPlan | null;
};


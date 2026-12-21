import { restFetch, SupabaseHttpError } from '../lib/supabaseRest';

export type JointDelivery = { id: string; order_id: string; client_id: string; student_user_id?: string | null; student_name: string; offer_name: string; purpose: 'training' | 'nutrition'; professional_name: string; professional_registration: string; status: 'pending' | 'delivered' | 'cancelled'; payment_state: string; can_deliver: boolean };
export type ReviewFollowup = { id: string; title: string; due_at: string; status: string; purpose: 'training' | 'nutrition'; context_type?: 'session' | 'assessment' | 'assignment'; student_name: string; professional_name: string; client_id: string; can_complete: boolean };

export function isMissingFitnessRpcError(error: unknown): boolean {
  if (error instanceof SupabaseHttpError && error.status === 404) {
    return error.details === 'PGRST202' || /could not find the function/i.test(error.message);
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message || '');
    return /could not find the function.*food_fitness_/i.test(message);
  }
  return false;
}

export const fitnessJointApi = {
  sources: (store: string, order: string) => restFetch<{ id: string; title: string; kind: 'plan' | 'original' }[]>('rpc/food_fitness_joint_nutrition_sources_v1', { method: 'POST', body: { p_store: store, p_order: order } }),
  configure: (store: string, offer: string, professional: string | null, terms: string) => restFetch('rpc/food_fitness_offer_joint_v1', { method: 'POST', body: { p_store: store, p_offer: offer, p_professional: professional, p_terms: terms } }),
  tasks: (store: string, order?: string, token?: string) => restFetch<JointDelivery[]>('rpc/food_fitness_joint_tasks_v1', { method: 'POST', token, body: { p_store: store, p_order: order || null } }),
  deliverNutrition: (store: string, order: string, plan: string, reviewed: boolean) => restFetch('rpc/food_fitness_deliver_order_nutrition_v1', { method: 'POST', body: { p_store: store, p_order: order, p_plan: plan, p_reviewed: reviewed } }),
  schedule: (store: string, student: string, purpose: 'training' | 'nutrition', contextType: 'session' | 'assessment', context: string, due: string, review?: string) => restFetch('rpc/food_fitness_review_followup_save_v1', { method: 'POST', body: { p_store: store, p_student: student, p_kind: purpose, p_context_type: contextType, p_context: context, p_due: due, p_review: review || null } }),
  scheduleWorkoutContact: (store: string, student: string, workout: string, due: string) => restFetch('rpc/food_fitness_assignment_followup_v1', { method: 'POST', body: { p_store: store, p_student: student, p_workout: workout, p_due: due } }),
  reviews: (store: string, token?: string) => restFetch<ReviewFollowup[]>('rpc/food_fitness_review_followups_v1', { method: 'POST', token, body: { p_store: store } }),
  complete: (store: string, id: string) => restFetch('rpc/food_fitness_review_followup_complete_v1', { method: 'POST', body: { p_store: store, p_id: id } }),
};

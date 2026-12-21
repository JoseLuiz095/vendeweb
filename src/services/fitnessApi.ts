import { restFetch, SupabaseHttpError } from '../lib/supabaseRest';

export type FitnessSlot = {
  starts_at: string;
  ends_at: string;
  professional_id: string;
};

export type FitnessSlots = {
  slots: FitnessSlot[];
  cancel_policy: string;
  reschedule_policy: string;
};

export type FitnessProfessional = { user_id: string; active: boolean };
export type FitnessWindow = { id: string; professional_id: string; weekday: number; starts_local: string; ends_local: string; timezone: string; step_minutes: number; buffer_minutes: number; active: boolean };
export type FitnessBlock = { id: string; professional_id: string; starts_at: string; ends_at: string; reason: string };
export type FitnessTerm = { service_id: string; published_at: string | null; price_confirmed: boolean; cancel_policy: string; reschedule_policy: string; cancel_before_minutes: number };
export type FitnessAppointment = { id: string; service_id: string; professional_id: string; starts_at: string; ends_at: string; status: string; client_id?: string; cancel_policy?:string|null; reschedule_policy?:string|null };
export type FitnessStatus = { professionals: FitnessProfessional[]; windows: FitnessWindow[]; blocks: FitnessBlock[]; terms: FitnessTerm[]; appointments: FitnessAppointment[] };
export type FitnessExercise = { id:string; position:number; name:string; sets:number; repetitions:string; rest_seconds:number; load_or_effort:string; instructions:string; alternative:string; day?:string; primary_muscles?:string[]; secondary_muscles?:string[]; objective?:string; equipment?:string; tempo?:string; range_of_motion?:string; common_mistakes?:string; precautions?:string; professional_notes?:string; media_key?:string };
export type FitnessWorkout = { id:string; title:string; level:'basic'|'medium'|'advanced'; source:'custom'|'pilot'; status:'draft'|'approved'; description:string; approved_at:string|null; is_private_template?:boolean; professional?:{user_id:string;name:string;council:string;registration:string}; exercises:FitnessExercise[] };
export type FitnessStudent = { client_id:string; name:string; session_active?:boolean };
export type FitnessStudentAccess = { registered:boolean; store_id:string; client_id?:string; name?:string };
export type FitnessStudentSession = { authorized:boolean; reason?:'SESSION_LIMIT'|'SESSION_REVOKED'|null; released?:boolean };
export type FitnessStudentSessionAction = 'claim'|'release'|'check';

export type FitnessWindowInput = {
  store: string;
  id?: string | null;
  professional: string;
  weekday: number;
  start: string;
  end: string;
  timezone: string;
  stepMinutes: number;
  bufferMinutes: number;
};

export type FitnessBlockInput = {
  store: string;
  id?: string | null;
  professional: string;
  starts: string;
  ends: string;
  reason: string;
};

export const fitnessApi = {
  listStudentWorkouts:(store:string,token?:string)=>restFetch<FitnessWorkout[]>('rpc/food_fitness_student_workouts_v1',{method:'POST',token,body:{p_store:store}}),
  ensureOwnerTraining: (store:string) => restFetch<{created:boolean;available:boolean}>('rpc/food_fitness_ensure_owner_training', {method:'POST',body:{p_store:store}}),
  status: (store:string) => restFetch<FitnessStatus>('rpc/food_fitness_status', {
    method: 'POST', body: {p_store:store},
  }),
  setProfessional: (store:string,user:string,active:boolean) => restFetch<unknown>('rpc/food_fitness_set_professional', {
    method: 'POST', body: {p_store:store,p_user:user,p_active:active},
  }),
  saveWindow: (input: FitnessWindowInput) => restFetch<unknown>('rpc/food_fitness_save_window', {
    method: 'POST',
    body: {
      p_store: input.store,
      p_id: input.id || null,
      p_professional: input.professional,
      p_weekday: input.weekday,
      p_start: input.start,
      p_end: input.end,
      p_timezone: input.timezone,
      p_step_minutes: input.stepMinutes,
      p_buffer_minutes: input.bufferMinutes,
    },
  }),
  disableWindow: (store:string,id:string) => restFetch<unknown>('rpc/food_fitness_disable_window', {
    method:'POST',body:{p_store:store,p_id:id},
  }),
  saveBlock: (input: FitnessBlockInput) => restFetch<unknown>('rpc/food_fitness_save_block', {
    method: 'POST',
    body: {
      p_store: input.store,
      p_id: input.id || null,
      p_professional: input.professional,
      p_starts: input.starts,
      p_ends: input.ends,
      p_reason: input.reason,
    },
  }),
  deleteBlock: (store:string,id:string) => restFetch<unknown>('rpc/food_fitness_delete_block', {
    method:'POST',body:{p_store:store,p_id:id},
  }),
  publishService: (input: {store:string;service:string;cancelPolicy:string;reschedulePolicy:string;cancelBeforeMinutes:number;priceConfirmed:boolean}) => restFetch<unknown>('rpc/food_fitness_publish_service', {
    method: 'POST',
    body: {
      p_store: input.store,
      p_service: input.service,
      p_cancel_policy: input.cancelPolicy,
      p_reschedule_policy: input.reschedulePolicy,
      p_cancel_before_minutes: input.cancelBeforeMinutes,
      p_price_confirmed: input.priceConfirmed,
    },
  }),
  listSlots: (store:string, service:string, from:string, days:number) => restFetch<FitnessSlots>('rpc/food_fitness_list_slots', {
    method: 'POST', body: {p_store:store,p_service:service,p_from:from,p_days:days},
  }),
  myAppointments: (store:string, accessToken?:string) => restFetch<{appointments:FitnessAppointment[]}>('rpc/food_fitness_my_appointments', {
    method: 'POST', body: {p_store:store},...(accessToken?{token:accessToken}:{}),
  }),
  registerStudent: (store:string,name:string,phone:string,accessToken?:string) => restFetch<{store_id:string;client_id:string;professional:false}>('rpc/food_fitness_register_student', {
    method: 'POST', body: {p_store:store,p_name:name,p_phone:phone},...(accessToken?{token:accessToken}:{}),
  }),
  book: (store:string,service:string,starts:string,professional:string,termsAccepted:boolean,accessToken?:string) => restFetch<unknown>('rpc/food_fitness_book', {
    method: 'POST', body: {p_store:store,p_service:service,p_starts:starts,p_professional:professional,p_terms_accepted:termsAccepted},...(accessToken?{token:accessToken}:{}),
  }),
  reschedule: (appointment:string,starts:string,professional:string,accessToken?:string) => restFetch<unknown>('rpc/food_fitness_reschedule', {
    method: 'POST', body: {p_appointment:appointment,p_starts:starts,p_professional:professional},...(accessToken?{token:accessToken}:{}),
  }),
  cancel: (appointment:string,accessToken?:string) => restFetch<unknown>('rpc/food_fitness_cancel', {
    method: 'POST', body: {p_appointment:appointment},...(accessToken?{token:accessToken}:{}),
  }),
  listWorkouts: (store:string, accessToken?:string) => restFetch<FitnessWorkout[]>('rpc/food_fitness_list_workouts', {
    method:'POST',body:{p_store:store},...(accessToken?{token:accessToken}:{}),
  }),
  studentStatus: (store:string, accessToken:string) => restFetch<FitnessStudentAccess>('rpc/food_fitness_student_status_v1', {
    method:'POST',body:{p_store:store},token:accessToken,
  }),
  registerFitnessStudent: (store:string, name:string, accessToken:string) => restFetch<{store_id:string;client_id:string;professional:false}>('rpc/food_fitness_register_student', {
    method:'POST',body:{p_store:store,p_name:name,p_phone:''},token:accessToken,
  }),
  studentSession: (store:string, client:string, action:FitnessStudentSessionAction, accessToken:string) => restFetch<FitnessStudentSession>('rpc/food_fitness_student_session_v1', {
    method:'POST',body:{p_store:store,p_client:client,p_action:action},token:accessToken,
  }),
  releaseStudentSession: (store:string, client:string, reason:'lost_device'|'security_review'|'user_request'='lost_device') => restFetch<{revoked_count:number;student_id:string}>('rpc/food_fitness_student_session_admin_v1', {
    method:'POST',body:{p_store:store,p_client:client,p_reason:reason},
  }),
  listStudents: (store:string) => restFetch<{students:FitnessStudent[]}>('rpc/food_fitness_list_students', {
    method:'POST',body:{p_store:store},
  }),
  activeAssignments: async (store:string,client:string) => {
    const params=new URLSearchParams({select:'workout_id,superseded_at',store_id:`eq.${store}`,client_id:`eq.${client}`,active:'eq.true',order:'assigned_at.desc'});
    type Assignment = {workout_id:string;superseded_at?:string|null};
    const read=()=>restFetch<Assignment[]>(`food_fitness_workout_assignments?${params}`);
    try{return await read();}
    catch(cause){
      if(!(cause instanceof SupabaseHttpError)||!cause.message.includes('superseded_at'))throw cause;
      params.set('select','workout_id');
      return read();
    }
  },
  listStudentSessions: (store:string) => restFetch<{students:FitnessStudent[]}>('rpc/food_fitness_student_session_admin_list_v1', {
    method:'POST',body:{p_store:store},
  }),
  seedWorkouts: (store:string) => restFetch<{created_ids:string[];status:'draft'}>('rpc/food_fitness_seed_workouts', {
    method:'POST',body:{p_store:store},
  }),
  saveWorkout: (store:string,workout:FitnessWorkout) => restFetch<{id:string}>('rpc/food_fitness_save_workout', {
    method:'POST',body:{p_store:store,p_id:workout.id || null,p_level:workout.level,p_title:workout.title,p_description:workout.description,p_source:workout.source,p_exercises:workout.exercises.map(exercise=>({name:exercise.name,sets:exercise.sets,repetitions:exercise.repetitions,rest_seconds:exercise.rest_seconds,load_or_effort:exercise.load_or_effort,instructions:exercise.instructions,alternative:exercise.alternative,day:exercise.day ?? 'A',primary_muscles:exercise.primary_muscles ?? [],secondary_muscles:exercise.secondary_muscles ?? [],objective:exercise.objective ?? '',equipment:exercise.equipment ?? '',tempo:exercise.tempo ?? '',range_of_motion:exercise.range_of_motion ?? '',common_mistakes:exercise.common_mistakes ?? '',precautions:exercise.precautions ?? '',professional_notes:exercise.professional_notes ?? '',media_key:exercise.media_key ?? ''}))},
  }),
  reviseWorkout: (store:string,workout:string) => restFetch<{id:string}>('rpc/food_fitness_workout_revision_v1',{method:'POST',body:{p_store:store,p_workout:workout}}),
  saveWorkoutTemplate: (store:string,workout:string,title:string) => restFetch<{id:string}>('rpc/food_fitness_workout_template_save_v1',{
    method:'POST',body:{p_store:store,p_workout:workout,p_title:title},
  }),
  approveWorkout: (store:string,workout:string) => restFetch<unknown>('rpc/food_fitness_approve_workout', {
    method:'POST',body:{p_store:store,p_workout:workout},
  }),
  assignWorkout: (store:string,workout:string,client:string) => restFetch<unknown>('rpc/food_fitness_assign_workout', {
    method:'POST',body:{p_store:store,p_workout:workout,p_client:client},
  }),
};

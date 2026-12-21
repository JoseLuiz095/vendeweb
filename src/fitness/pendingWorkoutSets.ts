import type { SetResult } from '../services/fitnessFollowupApi';

const prefix = 'foodservice.fitness.pending-set.v1:';
export type PendingWorkoutSet = {
  id: string;
  workout: string;
  day: string;
  session: string;
  item: Omit<SetResult, 'recorded_at'>;
  removedAt: string | null;
  needsAttention: boolean;
};

export const pendingWorkoutScope = (store: string, student: string) => `${store}:${student}:`;

export function clearPendingWorkoutSets(scope?: string, keepScope = false) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) && (!scope || key.startsWith(prefix + scope) !== keepScope)) {
        localStorage.removeItem(key);
      }
    }
  } catch { /* Storage may be disabled. */ }
}

export function readPendingWorkoutSets(scope: string, workout: string, day: string): PendingWorkoutSet[] {
  try {
    return Object.keys(localStorage).filter(key => key.startsWith(prefix + scope + workout + ':' + day + ':'))
      .map(key => JSON.parse(localStorage.getItem(key) || 'null') as PendingWorkoutSet | null)
      .filter((entry): entry is PendingWorkoutSet => entry !== null);
  } catch { return []; }
}

export function writePendingWorkoutSet(scope: string, entry: PendingWorkoutSet, remove = false) {
  const key = prefix + scope + [entry.workout, entry.day, entry.session, entry.item.exercise_id, entry.item.set_number, entry.id].join(':');
  if (remove) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(entry));
}

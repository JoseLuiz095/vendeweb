import { getBusinessSegment, getStoreOnboardingStatus } from '../segments/businessSegments';
import type { PlatformEventLog } from '../services/interactionTelemetry';
import type { PlatformStoreSummary } from '../types';
import { daysUntilBillingDate } from './billingStatus';

export type StoreHealthLevel = 'healthy' | 'attention' | 'critical';

export type StoreHealthAssessment = {
  storeId: string;
  storeName: string;
  segmentLabel: string;
  level: StoreHealthLevel;
  score: number;
  issues: string[];
  recentErrorCount: number;
};

const daysUntil = (value?: string) =>
  value ? Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000) : Number.POSITIVE_INFINITY;

export function assessStoreHealth(
  store: PlatformStoreSummary,
  recentErrors: PlatformEventLog[],
  demoWarningDays = 7,
): StoreHealthAssessment {
  const issues: string[] = [];
  let score = 100;
  const storeErrors = recentErrors.filter((event) => event.result === 'error' && event.storeId === store.id);
  const onboarding = getStoreOnboardingStatus(store);

  if (store.accessStatus === 'suspended') {
    issues.push(store.suspensionReason || 'Acesso suspenso');
    score -= 40;
  }

  if (onboarding.pending) {
    issues.push(onboarding.reason);
    score -= store.adminUserCount === 0 ? 35 : 20;
  }

  if (
    store.planCode !== 'DEMO' &&
    store.billingMode !== 'complimentary' &&
    store.subscriptionStatus !== 'cancelled' &&
    store.nextDueDate
  ) {
    const dueDays = daysUntilBillingDate(store.nextDueDate);
    if (dueDays != null && dueDays < 0) {
      issues.push(`Mensalidade atrasada há ${Math.abs(dueDays)} dia(s)`);
      score -= 30;
    }
  }

  if (store.planCode === 'DEMO' && store.subscriptionStatus === 'trial' && store.expiresAt) {
    const remaining = daysUntil(store.expiresAt);
    if (remaining <= 0) {
      issues.push('Demonstração vencida');
      score -= 35;
    } else if (remaining <= demoWarningDays) {
      issues.push(`Demo vence em ${remaining} dia(s)`);
      score -= 15;
    }
  }

  if (storeErrors.length >= 5) {
    issues.push(`${storeErrors.length} falhas técnicas recentes`);
    score -= 25;
  } else if (storeErrors.length > 0) {
    issues.push(`${storeErrors.length} falha(s) técnica(s) recente(s)`);
    score -= 10;
  }

  const boundedScore = Math.max(0, Math.min(100, score));
  const level: StoreHealthLevel =
    boundedScore < 60 ? 'critical' : boundedScore < 85 || issues.length > 0 ? 'attention' : 'healthy';

  return {
    storeId: store.id,
    storeName: store.name,
    segmentLabel: getBusinessSegment(store.businessSegment).label,
    level,
    score: boundedScore,
    issues,
    recentErrorCount: storeErrors.length,
  };
}

export function assessPlatformHealth(
  stores: PlatformStoreSummary[],
  recentErrors: PlatformEventLog[],
  demoWarningDays = 7,
): {
  assessments: StoreHealthAssessment[];
  healthyCount: number;
  attentionCount: number;
  criticalCount: number;
  averageScore: number;
} {
  const assessments = stores
    .map((store) => assessStoreHealth(store, recentErrors, demoWarningDays))
    .sort((a, b) => a.score - b.score || b.recentErrorCount - a.recentErrorCount || a.storeName.localeCompare(b.storeName, 'pt-BR'));

  const healthyCount = assessments.filter((item) => item.level === 'healthy').length;
  const attentionCount = assessments.filter((item) => item.level === 'attention').length;
  const criticalCount = assessments.filter((item) => item.level === 'critical').length;
  const averageScore = assessments.length
    ? Math.round(assessments.reduce((sum, item) => sum + item.score, 0) / assessments.length)
    : 100;

  return { assessments, healthyCount, attentionCount, criticalCount, averageScore };
}

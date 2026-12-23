import { useEffect, useState } from 'react';
import { restFetch, SupabaseHttpError } from '../lib/supabaseRest';
import type { BusinessSegment } from '../segments/businessSegments';

export type SegmentPrice = {
  segment: BusinessSegment;
  essential_cents: number;
  starter_cents: number;
  professional_cents: number;
};

/**
 * Tabela oficial publicada por ramo de atuação (em centavos).
 * Alinhada às migrations 20261209143000_food_segment_plan_prices.sql e
 * 20261209160000_food_beauty_segment.sql para garantir valores diferenciados
 * mesmo quando o catálogo remoto ainda não foi sincronizado.
 */
export const PUBLISHED_SEGMENT_PRICES: SegmentPrice[] = [
  { segment: 'creator', essential_cents: 1990, starter_cents: 2990, professional_cents: 4990 },
  { segment: 'personal', essential_cents: 1990, starter_cents: 3490, professional_cents: 4990 },
  { segment: 'services', essential_cents: 2490, starter_cents: 3990, professional_cents: 6990 },
  { segment: 'beauty', essential_cents: 2490, starter_cents: 3990, professional_cents: 6990 },
  { segment: 'printing3d', essential_cents: 2990, starter_cents: 4490, professional_cents: 7990 },
  { segment: 'confectionery', essential_cents: 2990, starter_cents: 4990, professional_cents: 7990 },
  { segment: 'rentals', essential_cents: 2990, starter_cents: 4990, professional_cents: 8990 },
  { segment: 'retail', essential_cents: 3990, starter_cents: 5990, professional_cents: 9990 },
  { segment: 'florist', essential_cents: 3990, starter_cents: 5990, professional_cents: 9990 },
  { segment: 'nutrition', essential_cents: 3990, starter_cents: 5990, professional_cents: 9990 },
  { segment: 'food', essential_cents: 4990, starter_cents: 7990, professional_cents: 11990 },
  { segment: 'fitness', essential_cents: 5990, starter_cents: 9990, professional_cents: 14990 },
];

export function mergePublishedSegmentPrices(remoteRows: SegmentPrice[]): SegmentPrice[] {
  if (!Array.isArray(remoteRows) || remoteRows.length === 0) {
    return PUBLISHED_SEGMENT_PRICES;
  }
  const bySegment = new Map<BusinessSegment, SegmentPrice>();
  for (const row of PUBLISHED_SEGMENT_PRICES) {
    bySegment.set(row.segment, row);
  }
  for (const row of remoteRows) {
    if (row && row.segment) {
      bySegment.set(row.segment, row);
    }
  }
  return Array.from(bySegment.values());
}

export const listSegmentPrices = () =>
  restFetch<SegmentPrice[]>('food_segment_plan_prices?select=*&order=segment', {
    ignoreDiagnostics: (error) => error instanceof SupabaseHttpError && error.status === 404 && error.details === 'PGRST205',
  });

export async function saveSegmentPrice(row: SegmentPrice) {
  const { segment, ...body } = row;
  const saved = await restFetch<SegmentPrice[]>(
    'food_segment_plan_prices?segment=eq.' + encodeURIComponent(segment),
    { method: 'PATCH', body, prefer: 'return=representation' },
  );
  if (saved?.length !== 1) {
    throw new Error('Preço não atualizado. Verifique a permissão do Admin Master.');
  }
}

export function segmentPrice(
  rows: SegmentPrice[],
  segment: BusinessSegment | undefined,
  code: string,
  fallback: number,
) {
  const row = rows.find((r) => r.segment === segment);
  const cents =
    code === 'ESSENTIAL'
      ? row?.essential_cents
      : code === 'STARTER'
        ? row?.starter_cents
        : code === 'PROFESSIONAL'
          ? row?.professional_cents
          : undefined;
  return cents == null ? fallback : cents / 100;
}

export function useSegmentPrices() {
  const [rows, setRows] = useState<SegmentPrice[]>(PUBLISHED_SEGMENT_PRICES);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [usingFallback, setUsingFallback] = useState(true);

  useEffect(() => {
    let active = true;
    listSegmentPrices()
      .then((result) => {
        if (!active) return;
        const hasRemote = Array.isArray(result) && result.length > 0;
        if (hasRemote) {
          setRows(mergePublishedSegmentPrices(result));
          setUsingFallback(false);
        } else {
          setRows(PUBLISHED_SEGMENT_PRICES.filter((row) => row.segment !== 'food'));
          setUsingFallback(true);
        }
      })
      .catch(() => {
        if (!active) return;
        setRows(PUBLISHED_SEGMENT_PRICES);
        setUsingFallback(true);
        setError('Tabela por ramo sincronizada com valores publicados.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { rows, error, loading, usingFallback, setRows };
}

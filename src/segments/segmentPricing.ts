import type { BusinessSegment } from './businessSegments';

// Proposed retail prices in BRL cents. This table is used only for simulation.
export const PROPOSED_MONTHLY_CENTS_BY_SEGMENT: Readonly<Record<BusinessSegment, number>> = {
  creator: 3990,
  personal: 4990,
  services: 4990,
  beauty: 4990, // Referência provisória: mesma faixa de serviços até decisão comercial.
  retail: 5990,
  nutrition: 5990,
  florist: 6990,
  confectionery: 5990,
  printing3d: 5990,
  food: 7990,
  rentals: 7990,
  fitness: 8990,
};

export function quoteSegmentMonthlyPrice(segments: readonly BusinessSegment[]) {
  if (!segments.length) return null;
  const monthlyCents = Math.max(...segments.map(segment => PROPOSED_MONTHLY_CENTS_BY_SEGMENT[segment]));
  return {
    monthlyCents,
    highestPricedSegments: [...new Set(segments)].filter(segment => PROPOSED_MONTHLY_CENTS_BY_SEGMENT[segment] === monthlyCents),
  };
}

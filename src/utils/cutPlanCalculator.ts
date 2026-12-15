export type GlassQuoteInput = {
  widthMm: number;
  heightMm: number;
  quantity: number;
  pricePerM2: number;
  minAreaM2?: number;
  lapidacaoPerMeter?: number;
  bisotePerMeter?: number;
  holesCount?: number;
  holeUnitPrice?: number;
  cutoutsCount?: number;
  cutoutUnitPrice?: number;
  temperaPerM2?: number;
  accessoriesTotal?: number;
};

export type GlassQuoteResult = {
  realAreaM2: number;
  billedAreaM2: number;
  totalBilledAreaM2: number;
  perimeterMeters: number;
  glassSubtotal: number;
  beneficiamentoSubtotal: number;
  accessoriesTotal: number;
  unitTotal: number;
  grandTotal: number;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const round4 = (value: number) => Math.round((value + Number.EPSILON) * 10000) / 10000;

export function calculateGlassQuote(input: GlassQuoteInput): GlassQuoteResult {
  const widthM = Math.max(1, input.widthMm) / 1000;
  const heightM = Math.max(1, input.heightMm) / 1000;
  const quantity = Math.max(1, Math.trunc(input.quantity || 1));
  const minAreaM2 = Math.max(0, input.minAreaM2 ?? 0.25);

  const realAreaM2 = round4(widthM * heightM);
  const billedAreaM2 = round4(Math.max(realAreaM2, minAreaM2));
  const totalBilledAreaM2 = round4(billedAreaM2 * quantity);
  const perimeterMeters = round4(2 * (widthM + heightM));

  const glassPerUnit = billedAreaM2 * Math.max(0, input.pricePerM2);
  const lapidacao = perimeterMeters * Math.max(0, input.lapidacaoPerMeter || 0);
  const bisote = perimeterMeters * Math.max(0, input.bisotePerMeter || 0);
  const holes = Math.max(0, input.holesCount || 0) * Math.max(0, input.holeUnitPrice || 0);
  const cutouts = Math.max(0, input.cutoutsCount || 0) * Math.max(0, input.cutoutUnitPrice || 0);
  const tempera = billedAreaM2 * Math.max(0, input.temperaPerM2 || 0);

  const glassSubtotal = round2(glassPerUnit * quantity);
  const beneficiamentoSubtotal = round2((lapidacao + bisote + holes + cutouts + tempera) * quantity);
  const accessoriesTotal = round2(Math.max(0, input.accessoriesTotal || 0));
  const grandTotal = round2(glassSubtotal + beneficiamentoSubtotal + accessoriesTotal);
  const unitTotal = round2(grandTotal / quantity);

  return {
    realAreaM2,
    billedAreaM2,
    totalBilledAreaM2,
    perimeterMeters,
    glassSubtotal,
    beneficiamentoSubtotal,
    accessoriesTotal,
    unitTotal,
    grandTotal,
  };
}

export type EsquadriaTypologyId =
  | 'sliding_window_2'
  | 'sliding_door_2'
  | 'sliding_window_4'
  | 'maxim_ar'
  | 'hinged_door'
  | 'shower_box'
  | 'gate_frame';

export type EsquadriaTypology = {
  id: EsquadriaTypologyId;
  label: string;
  description: string;
  hasGlass: boolean;
};

export const ESQUADRIA_TYPOLOGIES: EsquadriaTypology[] = [
  { id: 'sliding_window_2', label: 'Janela de correr 2 folhas', description: 'Marco completo + 2 folhas móveis com vidro', hasGlass: true },
  { id: 'sliding_door_2', label: 'Porta de correr 2 folhas', description: 'Trilho superior/inferior + 2 folhas de porta com vidro', hasGlass: true },
  { id: 'sliding_window_4', label: 'Janela de correr 4 folhas', description: '2 folhas fixas + 2 folhas móveis centrais', hasGlass: true },
  { id: 'maxim_ar', label: 'Janela Maxim-ar', description: 'Quadro externo + folha basculante', hasGlass: true },
  { id: 'hinged_door', label: 'Porta de giro 1 folha', description: 'Batente + folha única reforçada', hasGlass: true },
  { id: 'shower_box', label: 'Box de banheiro frontal', description: 'Trilho superior/inferior + perfil U + vidro temperado', hasGlass: true },
  { id: 'gate_frame', label: 'Portão / Grade estrutural', description: 'Quadro externo + travessas internas', hasGlass: false },
];

export type CutPieceSpec = {
  profileName: string;
  lengthMm: number;
  label: string;
};

export type CutBarPlan = {
  barIndex: number;
  cutsMm: number[];
  usedMm: number;
  wasteMm: number;
  utilizationPercent: number;
};

export type ProfileCutSummary = {
  profileName: string;
  barLengthMm: number;
  barsNeeded: number;
  totalLinearMeters: number;
  totalWasteMm: number;
  utilizationPercent: number;
  bars: CutBarPlan[];
};

export type EsquadriaQuoteInput = {
  typology: EsquadriaTypologyId;
  widthMm: number;
  heightMm: number;
  quantity: number;
  barLengthMm?: number;
  kerfMm?: number;
  profilePricePerMeter: number;
  profileKgPerMeter?: number;
  glassPricePerM2: number;
  accessoriesPerUnit: number;
  laborPerUnit: number;
  marginPercent: number;
};

export type EsquadriaQuoteResult = {
  typologyLabel: string;
  totalLinearMeters: number;
  totalWeightKg: number;
  glassAreaM2: number;
  profilesCost: number;
  glassCost: number;
  accessoriesCost: number;
  laborCost: number;
  baseCost: number;
  finalPrice: number;
  cutPlanByProfile: ProfileCutSummary[];
  shoppingList: Array<{ profileName: string; barsNeeded: number; barLengthMm: number }>;
};

/**
 * Empacotamento 1D First-Fit Decreasing (FFD) para minimizar sobra de barras.
 */
export function pack1DBars(lengthsMm: number[], barLengthMm = 6000, kerfMm = 3): CutBarPlan[] {
  const safeBar = Math.max(500, Math.trunc(barLengthMm));
  const safeKerf = Math.max(0, Math.trunc(kerfMm));
  const sorted = [...lengthsMm]
    .map((len) => Math.max(1, Math.min(safeBar, Math.round(len))))
    .sort((a, b) => b - a);

  const bins: Array<{ cuts: number[]; used: number }> = [];

  for (const cut of sorted) {
    let placed = false;
    for (const bin of bins) {
      const extraKerf = bin.cuts.length > 0 ? safeKerf : 0;
      if (bin.used + extraKerf + cut <= safeBar) {
        bin.cuts.push(cut);
        bin.used += extraKerf + cut;
        placed = true;
        break;
      }
    }
    if (!placed) {
      bins.push({ cuts: [cut], used: cut });
    }
  }

  return bins.map((bin, index) => {
    const wasteMm = Math.max(0, safeBar - bin.used);
    return {
      barIndex: index + 1,
      cutsMm: bin.cuts,
      usedMm: bin.used,
      wasteMm,
      utilizationPercent: round2((bin.used / safeBar) * 100),
    };
  });
}

function buildTypologyPieces(typology: EsquadriaTypologyId, w: number, h: number): CutPieceSpec[] {
  const halfW = Math.round(w / 2);
  const quarterW = Math.round(w / 4);
  switch (typology) {
    case 'sliding_window_2':
    case 'sliding_door_2':
      return [
        { profileName: 'Marco / Trilho', lengthMm: w, label: 'Trilho sup.' },
        { profileName: 'Marco / Trilho', lengthMm: w, label: 'Trilho inf.' },
        { profileName: 'Marco / Trilho', lengthMm: h, label: 'Lateral esq.' },
        { profileName: 'Marco / Trilho', lengthMm: h, label: 'Lateral dir.' },
        { profileName: 'Folha', lengthMm: h - 30, label: 'Montante folha 1A' },
        { profileName: 'Folha', lengthMm: h - 30, label: 'Montante folha 1B' },
        { profileName: 'Folha', lengthMm: h - 30, label: 'Montante folha 2A' },
        { profileName: 'Folha', lengthMm: h - 30, label: 'Montante folha 2B' },
        { profileName: 'Folha', lengthMm: halfW, label: 'Travessa sup. 1' },
        { profileName: 'Folha', lengthMm: halfW, label: 'Travessa inf. 1' },
        { profileName: 'Folha', lengthMm: halfW, label: 'Travessa sup. 2' },
        { profileName: 'Folha', lengthMm: halfW, label: 'Travessa inf. 2' },
      ];
    case 'sliding_window_4':
      return [
        { profileName: 'Marco / Trilho', lengthMm: w, label: 'Trilho sup.' },
        { profileName: 'Marco / Trilho', lengthMm: w, label: 'Trilho inf.' },
        { profileName: 'Marco / Trilho', lengthMm: h, label: 'Lateral esq.' },
        { profileName: 'Marco / Trilho', lengthMm: h, label: 'Lateral dir.' },
        ...Array.from({ length: 8 }, (_, idx) => ({ profileName: 'Folha', lengthMm: h - 30, label: `Montante ${idx + 1}` })),
        ...Array.from({ length: 8 }, (_, idx) => ({ profileName: 'Folha', lengthMm: quarterW, label: `Travessa ${idx + 1}` })),
      ];
    case 'maxim_ar':
    case 'hinged_door':
      return [
        { profileName: 'Marco / Batente', lengthMm: w, label: 'Cabeceira' },
        { profileName: 'Marco / Batente', lengthMm: h, label: 'Lateral esq.' },
        { profileName: 'Marco / Batente', lengthMm: h, label: 'Lateral dir.' },
        ...(typology === 'maxim_ar' ? [{ profileName: 'Marco / Batente', lengthMm: w, label: 'Soleira' }] : []),
        { profileName: 'Folha', lengthMm: h - 25, label: 'Montante A' },
        { profileName: 'Folha', lengthMm: h - 25, label: 'Montante B' },
        { profileName: 'Folha', lengthMm: w - 40, label: 'Travessa sup.' },
        { profileName: 'Folha', lengthMm: w - 40, label: 'Travessa inf.' },
      ];
    case 'shower_box':
      return [
        { profileName: 'Trilho Box', lengthMm: w, label: 'Trilho sup.' },
        { profileName: 'Trilho Box', lengthMm: w, label: 'Trilho inf.' },
        { profileName: 'Perfil U', lengthMm: h, label: 'Perfil U parede 1' },
        { profileName: 'Perfil U', lengthMm: h, label: 'Perfil U parede 2' },
      ];
    case 'gate_frame':
      return [
        { profileName: 'Perfil Estrutural', lengthMm: w, label: 'Travessa sup.' },
        { profileName: 'Perfil Estrutural', lengthMm: w, label: 'Travessa inf.' },
        { profileName: 'Perfil Estrutural', lengthMm: w, label: 'Travessa central' },
        { profileName: 'Perfil Estrutural', lengthMm: h, label: 'Lateral esq.' },
        { profileName: 'Perfil Estrutural', lengthMm: h, label: 'Lateral dir.' },
        { profileName: 'Perfil Estrutural', lengthMm: h, label: 'Montante central' },
      ];
  }
}

export function calculateEsquadriaQuote(input: EsquadriaQuoteInput): EsquadriaQuoteResult {
  const widthMm = Math.max(200, Math.round(input.widthMm));
  const heightMm = Math.max(200, Math.round(input.heightMm));
  const quantity = Math.max(1, Math.trunc(input.quantity || 1));
  const barLengthMm = Math.max(1000, Math.trunc(input.barLengthMm ?? 6000));
  const kerfMm = Math.max(0, Math.trunc(input.kerfMm ?? 3));

  const spec = ESQUADRIA_TYPOLOGIES.find((t) => t.id === input.typology) || ESQUADRIA_TYPOLOGIES[0];
  const singlePieces = buildTypologyPieces(input.typology, widthMm, heightMm);

  const grouped = new Map<string, number[]>();
  for (let q = 0; q < quantity; q += 1) {
    for (const piece of singlePieces) {
      const list = grouped.get(piece.profileName) || [];
      list.push(piece.lengthMm);
      grouped.set(piece.profileName, list);
    }
  }

  const cutPlanByProfile: ProfileCutSummary[] = [];
  let totalLinearMeters = 0;

  for (const [profileName, lengths] of grouped.entries()) {
    const bars = pack1DBars(lengths, barLengthMm, kerfMm);
    const linearM = round2(lengths.reduce((sum, l) => sum + l, 0) / 1000);
    const totalWasteMm = bars.reduce((sum, b) => sum + b.wasteMm, 0);
    const totalCapacity = bars.length * barLengthMm;
    const usedTotal = totalCapacity - totalWasteMm;

    totalLinearMeters = round2(totalLinearMeters + linearM);
    cutPlanByProfile.push({
      profileName,
      barLengthMm,
      barsNeeded: bars.length,
      totalLinearMeters: linearM,
      totalWasteMm,
      utilizationPercent: totalCapacity > 0 ? round2((usedTotal / totalCapacity) * 100) : 0,
      bars,
    });
  }

  const kgPerMeter = Math.max(0, input.profileKgPerMeter ?? 1.15);
  const totalWeightKg = round2(totalLinearMeters * kgPerMeter);
  const glassAreaM2 = spec.hasGlass ? round4((widthMm / 1000) * (heightMm / 1000) * quantity) : 0;

  const profilesCost = round2(totalLinearMeters * Math.max(0, input.profilePricePerMeter));
  const glassCost = round2(glassAreaM2 * Math.max(0, input.glassPricePerM2));
  const accessoriesCost = round2(quantity * Math.max(0, input.accessoriesPerUnit));
  const laborCost = round2(quantity * Math.max(0, input.laborPerUnit));
  const baseCost = round2(profilesCost + glassCost + accessoriesCost + laborCost);
  const marginMultiplier = 1 + Math.max(0, input.marginPercent || 0) / 100;
  const finalPrice = round2(baseCost * marginMultiplier);

  return {
    typologyLabel: spec.label,
    totalLinearMeters,
    totalWeightKg,
    glassAreaM2,
    profilesCost,
    glassCost,
    accessoriesCost,
    laborCost,
    baseCost,
    finalPrice,
    cutPlanByProfile,
    shoppingList: cutPlanByProfile.map((p) => ({
      profileName: p.profileName,
      barsNeeded: p.barsNeeded,
      barLengthMm: p.barLengthMm,
    })),
  };
}

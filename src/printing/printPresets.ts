import { calculatePrintPrice, printProfit } from '../modules/calculator';
import type { PrintCosts } from '../modules/types';

export type PrinterPreset = {
  id: string;
  label: string;
  watts: number;
  machineCentsHour: number;
  note: string;
};

export type FilamentPreset = {
  id: string;
  label: string;
  rollPriceReais: number;
  rollGrams: number;
  centsPerGram: number;
  colorHex: string;
  note: string;
};

export type ChannelFeePreset = {
  id: string;
  label: string;
  paymentFeeBps: number;
  note: string;
};

export const PRINTER_PRESETS: PrinterPreset[] = [
  { id: 'bambu-a1-mini', label: 'Bambu Lab A1 mini', watts: 95, machineCentsHour: 220, note: '95 W · R$ 2,20/h depreciação' },
  { id: 'bambu-a1', label: 'Bambu Lab A1', watts: 130, machineCentsHour: 260, note: '130 W · R$ 2,60/h depreciação' },
  { id: 'bambu-p1s', label: 'Bambu Lab P1S / P1P', watts: 145, machineCentsHour: 350, note: '145 W · R$ 3,50/h depreciação' },
  { id: 'bambu-x1c', label: 'Bambu Lab X1C / H2D', watts: 170, machineCentsHour: 520, note: '170 W · R$ 5,20/h depreciação' },
  { id: 'creality-k1', label: 'Creality K1 / K1C', watts: 180, machineCentsHour: 320, note: '180 W · R$ 3,20/h depreciação' },
  { id: 'creality-ender3', label: 'Creality Ender 3 / V3', watts: 140, machineCentsHour: 180, note: '140 W · R$ 1,80/h depreciação' },
  { id: 'prusa-mk4s', label: 'Prusa MK4S / Core One', watts: 120, machineCentsHour: 380, note: '120 W · R$ 3,80/h depreciação' },
  { id: 'msla-resin', label: 'Resina MSLA (8K/12K)', watts: 75, machineCentsHour: 300, note: '75 W · R$ 3,00/h filme FEP/tela' },
];

export const FILAMENT_PRESETS: FilamentPreset[] = [
  { id: 'pla-std', label: 'PLA Padrão', rollPriceReais: 110, rollGrams: 1000, centsPerGram: 11, colorHex: '#4e51ad', note: 'Ref. R$ 110/kg' },
  { id: 'pla-silk', label: 'PLA Silk / Matte / Plus', rollPriceReais: 145, rollGrams: 1000, centsPerGram: 14.5, colorHex: '#7e5bef', note: 'Ref. R$ 145/kg' },
  { id: 'petg', label: 'PETG', rollPriceReais: 125, rollGrams: 1000, centsPerGram: 12.5, colorHex: '#0d9488', note: 'Ref. R$ 125/kg' },
  { id: 'abs-asa', label: 'ABS / ASA', rollPriceReais: 140, rollGrams: 1000, centsPerGram: 14, colorHex: '#d97706', note: 'Ref. R$ 140/kg' },
  { id: 'tpu', label: 'TPU Flexível', rollPriceReais: 180, rollGrams: 1000, centsPerGram: 18, colorHex: '#dc2626', note: 'Ref. R$ 180/kg' },
  { id: 'resin-std', label: 'Resina Standard', rollPriceReais: 220, rollGrams: 1000, centsPerGram: 22, colorHex: '#2563eb', note: 'Ref. R$ 220/kg' },
];

export const CHANNEL_FEE_PRESETS: ChannelFeePreset[] = [
  { id: 'pix-loja', label: 'Pix / Loja própria (0%)', paymentFeeBps: 0, note: 'Venda direta VendeWeb' },
  { id: 'cartao-link', label: 'Cartão / Link (~5%)', paymentFeeBps: 499, note: 'Taxa média 4,99%' },
  { id: 'marketplace-16', label: 'Shopee / ML Clássico (16%)', paymentFeeBps: 1600, note: 'Comissão padrão' },
  { id: 'marketplace-20', label: 'ML Premium / Elo7 (20%)', paymentFeeBps: 2000, note: 'Comissão premium' },
];

export const MARGIN_PRESETS = [
  { bps: 2500, label: '25% · Atacado / Giro' },
  { bps: 3500, label: '35% · Padrão Oficina' },
  { bps: 5000, label: '50% · Valor Agregado' },
  { bps: 6000, label: '60% · Peça Exclusiva' },
] as const;

export type CostCompositionSlice = {
  id: 'filament' | 'machine' | 'labor' | 'fees' | 'profit';
  label: string;
  cents: number;
  percent: number;
  color: string;
};

export function costCompositionSlices(costs: PrintCosts, saleCents: number): CostCompositionSlice[] {
  const breakdown = calculatePrintPrice(costs);
  const profit = printProfit(costs, saleCents);
  const machineAndEnergyCents = Math.round(breakdown.energyCents + breakdown.machineCents + breakdown.lossCents);
  const laborAndPackCents = Math.round(
    costs.labor_cents + costs.finishing_cents + breakdown.packagingCents + breakdown.otherCents + breakdown.fixedFeeCents,
  );
  const filamentCents = Math.round(breakdown.filamentCents);
  const feesCents = Math.round(profit.feesCents);
  const profitCents = Math.round(profit.profitCents);

  const denominator = saleCents > 0
    ? Math.max(saleCents, filamentCents + machineAndEnergyCents + laborAndPackCents + feesCents)
    : Math.max(1, filamentCents + machineAndEnergyCents + laborAndPackCents + feesCents);

  const pct = (cents: number) => Math.max(0, Math.round((cents / denominator) * 1000) / 10);

  return [
    { id: 'filament', label: 'Filamento', cents: filamentCents, percent: pct(filamentCents), color: '#4e51ad' },
    { id: 'machine', label: 'Máquina, energia e perdas', cents: machineAndEnergyCents, percent: pct(machineAndEnergyCents), color: '#0ea5e9' },
    { id: 'labor', label: 'Trabalho, acabamento e embalagem', cents: laborAndPackCents, percent: pct(laborAndPackCents), color: '#f59e0b' },
    { id: 'fees', label: 'Taxas e impostos', cents: feesCents, percent: pct(feesCents), color: '#64748b' },
    {
      id: 'profit',
      label: profitCents < 0 ? 'Prejuízo estimado' : 'Lucro estimado',
      cents: profitCents,
      percent: profitCents < 0 ? 0 : pct(profitCents),
      color: profitCents < 0 ? '#dc2626' : '#16a34a',
    },
  ];
}

export type BatchMetricRow = {
  quantity: number;
  gramsTotal: number;
  hoursTotal: number;
  costTotalCents: number;
  revenueTotalCents: number;
  profitTotalCents: number;
};

export function calculateBatchMetrics(
  costs: PrintCosts,
  saleCents: number,
  quantities = [1, 5, 10, 25],
): { rows: BatchMetricRow[]; profitPerHourCents: number | null } {
  const breakdown = calculatePrintPrice(costs);
  const profit = printProfit(costs, saleCents);
  const profitPerHourCents =
    costs.hours > 0 && Number.isFinite(costs.hours) ? Math.round(profit.profitCents / costs.hours) : null;

  const rows = quantities
    .filter((q) => Number.isInteger(q) && q > 0)
    .map((quantity) => ({
      quantity,
      gramsTotal: Math.round(costs.grams * quantity * 100) / 100,
      hoursTotal: Math.round(costs.hours * quantity * 100) / 100,
      costTotalCents: breakdown.baseCents * quantity,
      revenueTotalCents: saleCents * quantity,
      profitTotalCents: profit.profitCents * quantity,
    }));

  return { rows, profitPerHourCents };
}

export function calculateBreakEvenUnits(unitProfitCents: number, monthlyFixedCents: number): number | null {
  if (!Number.isFinite(unitProfitCents) || unitProfitCents <= 0) return null;
  if (!Number.isFinite(monthlyFixedCents) || monthlyFixedCents <= 0) return null;
  return Math.ceil(monthlyFixedCents / unitProfitCents);
}

export function draftProductDescription(input: {
  name?: string;
  material?: string;
  hours?: number;
  madeToOrder?: boolean;
  productionDays?: number;
}): string {
  const name = (input.name || '').trim() || 'Peça impressa em 3D';
  const material = (input.material || '').trim() || 'filamento de alta qualidade';
  const lines = [
    `${name}, produzido em impressão 3D sob medida com ${material}.`,
    'Acabamento revisado peça a peça antes do envio.',
  ];
  if (input.madeToOrder) {
    const days = Math.max(1, Math.trunc(input.productionDays || 2));
    lines.push(`Produção sob encomenda com prazo estimado de ${days} dia(s) útil(eis).`);
  } else {
    lines.push('Pronta entrega com envio rápido conforme disponibilidade do catálogo.');
  }
  lines.push('Consulte disponibilidade de cores e personalização antes de finalizar seu pedido.');
  return lines.join('\n\n');
}

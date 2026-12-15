import { calculatePrintPrice, printProfit, type averagePrintBatch, calculatePrintBatch } from '../modules/calculator';
import type { PrintCosts } from '../modules/types';

export type PrinterPreset = {
  id: string;
  label: string;
  watts: number;
  machineCentsHour: number;
  purchaseReais?: number;
  usefulHours?: number;
  note: string;
  sourceUrl?: string;
  priceUrl?: string;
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

// Market price examples (Brazil, Dec/2026); useful life and maintenance are scenarios, not OEM ratings.
const printer = (id: string, label: string, watts: number, purchaseReais: number, energyNote: string, sourceUrl: string, priceUrl: string): PrinterPreset => ({
  id, label, watts, purchaseReais, usefulHours: 5000,
  machineCentsHour: Math.round(purchaseReais * 100 / 5000),
  note: `${energyNote} · Reposição de referência: R$ ${purchaseReais.toLocaleString('pt-BR')} ÷ 5.000 h (sem manutenção); cenário cauteloso: 3.000 h + 10% de manutenção, R$ ${(purchaseReais * 1.1 / 3000).toFixed(2)}/h. Vida útil e manutenção são hipóteses editáveis.`,
  sourceUrl, priceUrl,
});
const bambuEnergy = 'https://wiki.bambulab.com/en/general/power-consumption';
const bambuPrices = 'https://www.filamentonews.com.br/artigos/preco-impressora-3d-brasil-tabela/';
const crealityPrices = 'https://biotronica3d.com.br/';
export const PRINTER_PRESETS: PrinterPreset[] = [
  printer('kobra-x', 'Anycubic Kobra X', 121, 3629, '121 W observados em teste independente sem material identificado; base de estimativa, não média por filamento', 'https://www.chip.de/test-kaufberatung/drucker-multifunktionsgeraete/anycubic-kobra-x-im-test_18ee22a3-893d-4c3b-8212-2d5287c37c07.html', 'https://www.anycubicofficial.com.br/products/kobra-x-3d-printer'),
  printer('bambu-a1-mini', 'Bambu Lab A1 mini', 80, 2087.10, '80 W PLA; 75 W PETG na referência Bambu', bambuEnergy, bambuPrices),
  printer('bambu-a1', 'Bambu Lab A1', 95, 2915.10, '95 W PLA; 200 W ABS na referência Bambu. PETG: estimativa térmica de 140 W, sem média oficial específica; ajuste pela medição', bambuEnergy, bambuPrices),
  printer('bambu-p1s', 'Bambu Lab P1S', 105, 4228.65, '105 W em PLA na referência Bambu', bambuEnergy, bambuPrices),
  printer('bambu-p1p', 'Bambu Lab P1P', 110, 6999, '110 W em PLA na referência Bambu; preço de anúncio, disponibilidade variável', bambuEnergy, 'https://sintetize3d.lojaintegrada.com.br/bambu-lab-22668300'),
  printer('bambu-x1c', 'Bambu Lab X1 Carbon', 105, 6928.65, '105 W em PLA na referência Bambu', bambuEnergy, bambuPrices),
  printer('bambu-h2d', 'Bambu Lab H2D', 197, 19529.90, '197 W PLA; 150 W PETG na referência Bambu; preço exemplo combo AMS', bambuEnergy, 'https://www.kabum.com.br/'),
  printer('creality-k1', 'Creality K1', 110, 3987, '110 W médios em relato de medição PLA/PETG', 'https://www.help3d.it/creality-k1-e-k1c-la-recensione-completa/', crealityPrices),
  printer('creality-k1c', 'Creality K1C', 200, 4790, '200 W cenário dentro da faixa 150–250 W de testes; ajuste pela medição', 'https://www.thephonograph.net/creality-k1c-review/', crealityPrices),
  printer('creality-ender3', 'Creality Ender-3 V3 SE', 120, 1399, '120 W estimados em impressão; ajuste pela medição', 'https://www.crealityus.com/blog/creality-power-consumption-and-engraving-projects-ender-3-v3-se-k2-plus-335.html', bambuPrices),
  printer('creality-ender3-v3', 'Creality Ender-3 V3', 135, 2709, '135 W hipótese baseada em modelos próximos, sem média confirmada', 'https://www.creality.com/products/ender-3-v3-3d-printer', crealityPrices),
  printer('creality-ender3-ke', 'Creality Ender-3 V3 KE', 120, 2199, '120 W estimados em impressão; ajuste pela medição', 'https://extruda3d.com.br/calculadora-impressao-3d/creality', bambuPrices),
  printer('prusa-mk4s', 'Prusa MK4S', 80, 6489.90, '80 W PLA / 120 W ABS, especificação Prusa', 'https://www.prusa3d.com/product/original-prusa-mk4s-3d-printer/', 'https://www.lojavivitavariedades.com/impressora-3d-prusa-mk4s'),
  printer('prusa-core-one', 'Prusa CORE One', 90, 8990, '90 W cenário PLA baseado na especificação CORE One+; confirme modelo e consumo', 'https://www.prusa3d.com/product/prusa-core-one/', 'https://ayamaker.com/impressoras/origem/importada'),
  { id: 'msla-resin', label: 'Resina MSLA (8K/12K) — manual', watts: 75, machineCentsHour: 0, usefulHours: 5000, note: 'Categoria, não modelo. 75 W é hipótese inicial; informe modelo, consumo médio, preço, tela e filme FEP. Sem reserva automática por falta de modelo confirmado.' },
];

export const FILAMENT_PRESETS: FilamentPreset[] = [
  { id: 'pla-std', label: 'PLA Padrão', rollPriceReais: 85, rollGrams: 1000, centsPerGram: 8.5, colorHex: '#4e51ad', note: 'Ref. R$ 85/kg' },
  { id: 'pla-silk', label: 'PLA Silk / Matte / Plus', rollPriceReais: 115, rollGrams: 1000, centsPerGram: 11.5, colorHex: '#7e5bef', note: 'Ref. R$ 115/kg' },
  { id: 'petg', label: 'PETG', rollPriceReais: 95, rollGrams: 1000, centsPerGram: 9.5, colorHex: '#0d9488', note: 'Ref. R$ 95/kg' },
  { id: 'abs-asa', label: 'ABS / ASA', rollPriceReais: 105, rollGrams: 1000, centsPerGram: 10.5, colorHex: '#d97706', note: 'Ref. R$ 105/kg' },
  { id: 'tpu', label: 'TPU Flexível', rollPriceReais: 140, rollGrams: 1000, centsPerGram: 14, colorHex: '#dc2626', note: 'Ref. R$ 140/kg' },
  { id: 'resin-std', label: 'Resina Standard', rollPriceReais: 160, rollGrams: 1000, centsPerGram: 16, colorHex: '#2563eb', note: 'Ref. R$ 160/kg' },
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

/** Shared visual palette for the cost bar, cards and corresponding input fields. */
export const PRINT_COST_COLORS = {
  filament: '#4e51ad',
  machine: '#0ea5e9',
  labor: '#f59e0b',
  fees: '#64748b',
  profit: '#16a34a',
  loss: '#dc2626',
} as const;

export function costCompositionSlices(costs: PrintCosts, saleCents: number, average?: ReturnType<typeof averagePrintBatch>): CostCompositionSlice[] {
  const breakdown = calculatePrintPrice(costs);
  const profit = average ?? printProfit(costs, saleCents);
  const rawMachine = breakdown.energyCents + breakdown.machineCents + breakdown.lossCents;
  const rawLabor = costs.labor_cents + costs.finishing_cents + breakdown.packagingCents + breakdown.otherCents + breakdown.fixedFeeCents;
  const rawTotal = breakdown.filamentCents + rawMachine + rawLabor;
  // Reconcile the composition with the rounded total, without rounding each component independently.
  const scale = rawTotal > 0 ? (average?.baseCents ?? breakdown.baseCents) / rawTotal : 0;
  const machineAndEnergyCents = rawMachine * scale;
  const laborAndPackCents = rawLabor * scale;
  const filamentCents = breakdown.filamentCents * scale;
  const feesCents = profit.feesCents;
  const profitCents = profit.profitCents;

  const denominator = saleCents > 0
    ? Math.max(saleCents, filamentCents + machineAndEnergyCents + laborAndPackCents + feesCents)
    : Math.max(1, filamentCents + machineAndEnergyCents + laborAndPackCents + feesCents);

  const pct = (cents: number) => Math.max(0, Math.round((cents / denominator) * 1000) / 10);

  return [
    { id: 'filament', label: 'Filamento', cents: filamentCents, percent: pct(filamentCents), color: PRINT_COST_COLORS.filament },
    { id: 'machine', label: 'Máquina, energia e perdas', cents: machineAndEnergyCents, percent: pct(machineAndEnergyCents), color: PRINT_COST_COLORS.machine },
    { id: 'labor', label: 'Trabalho, acabamento e embalagem', cents: laborAndPackCents, percent: pct(laborAndPackCents), color: PRINT_COST_COLORS.labor },
    { id: 'fees', label: 'Taxas e impostos', cents: feesCents, percent: pct(feesCents), color: PRINT_COST_COLORS.fees },
    {
      id: 'profit',
      label: profitCents < 0 ? 'Prejuízo estimado' : 'Lucro estimado',
      cents: profitCents,
      percent: profitCents < 0 ? 0 : pct(profitCents),
      color: profitCents < 0 ? PRINT_COST_COLORS.loss : PRINT_COST_COLORS.profit,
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
  const single = calculatePrintBatch(costs, 1, saleCents);
  const profitPerHourCents = single.hoursTotal > 0 ? Math.round(single.profitTotalCents / single.hoursTotal) : null;
  const rows = quantities
    .filter((q) => Number.isInteger(q) && q > 0 && q <= 100000)
    .map(quantity => calculatePrintBatch(costs, quantity, saleCents));

  return { rows, profitPerHourCents };
}

export function calculateBreakEvenUnits(unitProfitCents: number, monthlyFixedCents: number): number | null {
  if (!Number.isFinite(unitProfitCents) || unitProfitCents <= 0) return null;
  if (!Number.isFinite(monthlyFixedCents) || monthlyFixedCents <= 0) return null;
  return Math.ceil(monthlyFixedCents / unitProfitCents);
}

export type PrintFulfillmentMode = 'made_to_order' | 'in_stock' | 'hybrid';

export type FulfillmentModeMeta = {
  id: PrintFulfillmentMode;
  label: string;
  shortBadge: string;
  summary: string;
  ruleDetail: string;
};

export const FULFILLMENT_MODE_OPTIONS: FulfillmentModeMeta[] = [
  {
    id: 'made_to_order',
    label: 'Sob encomenda',
    shortBadge: 'Sob encomenda',
    summary: 'Imprime após o pedido',
    ruleDetail:
      'Não trava vendas por saldo físico. O cliente vê o prazo estimado de produção e escolhe especificações (cor, material ou escala).',
  },
  {
    id: 'in_stock',
    label: 'Pronta entrega (estoque)',
    shortBadge: 'Pronta entrega',
    summary: 'Peças já impressas',
    ruleDetail:
      'Controla unidades prontas na prateleira. Cada pedido reserva e desconta do saldo automaticamente; quando zerar, pausa a compra imediata.',
  },
  {
    id: 'hybrid',
    label: 'Estoque + encomenda',
    shortBadge: 'Estoque + encomenda',
    summary: 'Pronta entrega e produz se zerar',
    ruleDetail:
      'Vende primeiro do saldo pronto em estoque. Se zerar, continua aceitando pedidos sob encomenda com o prazo de produção configurado.',
  },
];

export function resolveFulfillmentMode(input: {
  madeToOrder?: boolean;
  trackStock?: boolean;
}): PrintFulfillmentMode {
  if (input.trackStock && input.madeToOrder) return 'hybrid';
  if (input.trackStock && !input.madeToOrder) return 'in_stock';
  return 'made_to_order';
}

export function fulfillmentFieldsForMode(
  mode: PrintFulfillmentMode,
  productionDaysInput: number,
  stockQuantityInput: number,
): {
  madeToOrder: boolean;
  trackStock: boolean;
  productionDays: number;
  stockQuantity: number | undefined;
  stockStatus: 'available' | 'low_stock';
} {
  const parsedDays = Math.max(1, Math.min(365, Math.trunc(Number(productionDaysInput) || 2)));
  const parsedStock = Math.max(0, Math.min(100000, Math.trunc(Number(stockQuantityInput) || 0)));

  if (mode === 'in_stock') {
    return {
      madeToOrder: false,
      trackStock: true,
      productionDays: 0,
      stockQuantity: parsedStock,
      stockStatus: parsedStock > 0 ? 'available' : 'low_stock',
    };
  }

  if (mode === 'hybrid') {
    return {
      madeToOrder: true,
      trackStock: true,
      productionDays: parsedDays,
      stockQuantity: parsedStock,
      stockStatus: parsedStock > 0 ? 'available' : 'low_stock',
    };
  }

  return {
    madeToOrder: true,
    trackStock: false,
    productionDays: parsedDays,
    stockQuantity: undefined,
    stockStatus: 'available',
  };
}

export type PrintSpecPreset = {
  id: 'color' | 'material' | 'scale' | 'finish';
  buttonLabel: string;
  name: string;
  kind: 'variant' | 'choice' | 'addon';
  minChoices: number;
  maxChoices: number;
  description: string;
  items: Array<{ name: string; description?: string; priceDelta: number }>;
};

export const isPrintingColorGroup = (group: { active: boolean; name: string }) =>
  group.active && ['cor', 'cores', 'cor da peça', 'cor do filamento'].includes(group.name.trim().toLowerCase());

export const PRINT_SPEC_PRESETS: PrintSpecPreset[] = [
  {
    id: 'color',
    buttonLabel: 'Cor da peça',
    name: 'Cor',
    kind: 'choice',
    minChoices: 1,
    maxChoices: 1,
    description: 'Escolha a cor desejada para a impressão.',
    items: [
      { name: 'Preto', priceDelta: 0 },
      { name: 'Branco', priceDelta: 0 },
      { name: 'Cinza', priceDelta: 0 },
      { name: 'Outra cor (combinar)', priceDelta: 0 },
    ],
  },
  {
    id: 'material',
    buttonLabel: 'Material',
    name: 'Material',
    kind: 'variant',
    minChoices: 1,
    maxChoices: 1,
    description: 'Escolha o material conforme o uso da peça.',
    items: [
      { name: 'PLA (uso interno / decoração)', priceDelta: 0 },
      { name: 'PETG (maior resistência)', priceDelta: 5 },
      { name: 'PLA Silk (acabamento acetinado)', priceDelta: 4 },
    ],
  },
  {
    id: 'scale',
    buttonLabel: 'Tamanho / escala',
    name: 'Tamanho / escala',
    kind: 'variant',
    minChoices: 1,
    maxChoices: 1,
    description: 'Escolha a proporção da peça.',
    items: [
      { name: 'Padrão (100%)', priceDelta: 0 },
      { name: 'Ampliado (130%)', priceDelta: 15 },
    ],
  },
  {
    id: 'finish',
    buttonLabel: 'Acabamento / gravação',
    name: 'Personalização e acabamento',
    kind: 'addon',
    minChoices: 0,
    maxChoices: 2,
    description: 'Adicionais opcionais de acabamento ou personalização.',
    items: [
      { name: 'Nome ou texto personalizado', priceDelta: 8 },
      { name: 'Lixamento + primer', priceDelta: 12 },
    ],
  },
];

const KNOWN_COLOR_WORDS = [
  'Preto',
  'Branco',
  'Cinza',
  'Prata',
  'Azul',
  'Vermelho',
  'Verde',
  'Amarelo',
  'Laranja',
  'Rosa',
  'Roxo',
  'Dourado',
  'Bronze',
  'Bege',
  'Marrom',
  'Transparente',
];

export function extractSuggestedColorNames(itemNames: string[]): string[] {
  const found = new Set<string>();
  for (const raw of itemNames) {
    const lower = raw.toLocaleLowerCase('pt-BR');
    for (const color of KNOWN_COLOR_WORDS) {
      if (lower.includes(color.toLocaleLowerCase('pt-BR'))) {
        found.add(color);
      }
    }
  }
  return Array.from(found).slice(0, 6);
}

export function splitHoursAndMinutes(totalHours: number): { wholeHours: number; minutes: number } {
  if (!Number.isFinite(totalHours) || totalHours <= 0) return { wholeHours: 0, minutes: 0 };
  const totalMinutes = Math.round(totalHours * 60);
  return {
    wholeHours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

export function combineHoursAndMinutes(wholeHours: number, minutes: number): number {
  const safeH = Math.max(0, Math.trunc(Number.isFinite(wholeHours) ? wholeHours : 0));
  const safeM = Math.max(0, Math.min(599, Math.round(Number.isFinite(minutes) ? minutes : 0)));
  return Math.round(((safeH * 60 + safeM) / 60) * 1000) / 1000;
}

export function formatDurationHuman(totalHours: number): string {
  if (!Number.isFinite(totalHours) || totalHours <= 0) return '0 min';
  const { wholeHours, minutes } = splitHoursAndMinutes(totalHours);
  if (wholeHours === 0) return `${minutes} min`;
  if (minutes === 0) return `${wholeHours}h`;
  return `${wholeHours}h ${minutes}min`;
}

export function draftProductDescription(input: {
  name?: string;
  material?: string;
  hours?: number;
  madeToOrder?: boolean;
  productionDays?: number;
  fulfillmentMode?: PrintFulfillmentMode;
  stockQuantity?: number;
  dimensions?: string;
  specNames?: string[];
}): string {
  const name = (input.name || '').trim() || 'Peça impressa em 3D';
  const material = (input.material || '').trim() || 'filamento de alta qualidade';
  const dimensions = (input.dimensions || '').trim();
  const mode =
    input.fulfillmentMode ?? (input.madeToOrder === false ? 'in_stock' : 'made_to_order');

  const lines = [
    `${name}, produzido em impressão 3D com ${material}${dimensions ? ` (${dimensions})` : ''}.`,
    'Acabamento revisado peça a peça antes do envio.',
  ];
  if (mode === 'in_stock') {
    lines.push('Pronta entrega com envio rápido conforme o saldo disponível no catálogo.');
  } else if (mode === 'hybrid') {
    const days = Math.max(1, Math.trunc(input.productionDays || 2));
    lines.push(
      `Envio imediato enquanto houver unidades prontas em estoque; caso esgote, produzimos sob encomenda em até ${days} dia(s) útil(eis).`,
    );
  } else {
    const days = Math.max(1, Math.trunc(input.productionDays || 2));
    lines.push(`Produção sob encomenda com prazo estimado de ${days} dia(s) útil(eis).`);
  }
  if (input.specNames && input.specNames.length > 0) {
    lines.push(`Opções disponíveis na página: ${input.specNames.join(', ')}.`);
  } else {
    lines.push('Consulte disponibilidade de cores e personalização antes de finalizar seu pedido.');
  }
  return lines.join('\n\n');
}

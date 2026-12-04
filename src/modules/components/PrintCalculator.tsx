import '../../discovery/catalog-discovery.css';
import { InfoHint } from '../../components/ui/InfoHint';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Coins, ExternalLink, Layers3, Printer, ShoppingBag, Store, TrendingUp, Zap } from 'lucide-react';
import PrintImportPanel from './PrintImportPanel';
import { inventoryCostPerGram, missingQuoteInputs, spoolCostPerGram } from '../../printing/quotePreparation';
import { itemsForPartner, splitUnitProfit } from '../../printing/partnership';
import { partnershipApi, type PartnershipData } from '../../printing/partnershipApi';
import {
  CHANNEL_FEE_PRESETS,
  FILAMENT_PRESETS,
  MARGIN_PRESETS,
  PRINTER_PRESETS,
  calculateBatchMetrics,
  calculateBreakEvenUnits,
  costCompositionSlices,
} from '../../printing/printPresets';
import type { InventoryItem } from '../../types';
import { calculatePrintPrice, defaultPrintCosts, moduleMoney, printProfit } from '../calculator';
import type { PrintSource } from '../printing3d';
import type { PrintCosts } from '../types';

export type PrintCalculatorSnapshot = {
  costs: PrintCosts;
  finalCents: number | null;
  suggestedCents: number | null;
  baseCents: number | null;
  profitCents: number | null;
  reviewed: boolean;
  valid: boolean;
  urgent: boolean;
};

const fields: { key: keyof PrintCosts; label: string; factor?: number }[] = [
  { key: 'grams', label: 'Filamento (g)' }, { key: 'cents_per_gram', label: 'Custo do filamento por grama (R$)', factor: 100 },
  { key: 'watts', label: 'Potência (W)' }, { key: 'energy_cents_kwh', label: 'Energia (R$/kWh)', factor: 100 },
  { key: 'hours', label: 'Tempo de máquina (h)' }, { key: 'machine_cents_hour', label: 'Máquina (R$/h)', factor: 100 },
  { key: 'labor_cents', label: 'Mão de obra por unidade (R$)', factor: 100 }, { key: 'finishing_cents', label: 'Acabamento (R$)', factor: 100 },
  { key: 'loss_bps', label: 'Risco adicional de perdas (%)', factor: 100 },
  { key: 'packaging_cents', label: 'Embalagem por unidade (R$)', factor: 100 }, { key: 'other_cents', label: 'Outros custos por unidade (R$)', factor: 100 },
  { key: 'fixed_fee_cents', label: 'Taxa fixa alocada por unidade (R$)', factor: 100 },
  { key: 'payment_fee_bps', label: 'Taxa do pagamento (%)', factor: 100 }, { key: 'tax_bps', label: 'Impostos sobre venda (%)', factor: 100 },
  { key: 'margin_bps', label: 'Margem sobre venda (%)', factor: 100 },
];

const groups = [
  { title: '1. Material e impressão', keys: ['grams', 'cents_per_gram', 'hours', 'machine_cents_hour'] },
  { title: '2. Energia e trabalho', keys: ['watts', 'energy_cents_kwh', 'labor_cents', 'finishing_cents'] },
  { title: '3. Taxas, perdas e embalagem', keys: ['loss_bps', 'packaging_cents', 'other_cents', 'fixed_fee_cents', 'payment_fee_bps', 'tax_bps'] },
  { title: '4. Sua margem de lucro', keys: ['margin_bps'] },
];
const extraFields = new Set(['loss_bps', 'packaging_cents', 'other_cents', 'fixed_fee_cents', 'payment_fee_bps', 'tax_bps']);

export default function PrintCalculator({
  urgencyBps,
  onApply,
  initialCosts,
  onSaveDefaults,
  extended = false,
  items = [],
  allowImport = false,
  initialUnknown = [],
  applyLabel = 'Usar no orçamento',
  initialMaterialId = '',
  storeId,
  onImportedSource,
  onSnapshotChange,
}: {
  applyLabel?: string;
  initialUnknown?: string[];
  items?: InventoryItem[];
  allowImport?: boolean;
  urgencyBps: number;
  initialCosts?: Partial<PrintCosts>;
  extended?: boolean;
  onSaveDefaults?: (costs: PrintCosts) => Promise<boolean>;
  onApply: (costs: PrintCosts, finalCents: number, urgent: boolean) => void;
  initialMaterialId?: string;
  storeId?: string;
  onImportedSource?: (info: { filename: string; plateName: string; source: PrintSource }) => void;
  onSnapshotChange?: (state: PrintCalculatorSnapshot) => void;
}) {
  const initialMaterial = initialMaterialId
    ? items.find((i) => i.id === initialMaterialId && i.active && inventoryCostPerGram(i) !== null)
    : undefined;
  const initialMaterialCost = initialMaterial ? inventoryCostPerGram(initialMaterial) : null;

  const [costs, setCosts] = useState<PrintCosts>(() => ({
    ...defaultPrintCosts,
    ...initialCosts,
    ...(initialMaterialCost !== null ? { cents_per_gram: initialMaterialCost } : {}),
  }));
  const [known, setKnown] = useState(() => {
    const base = initialCosts
      ? ['grams', 'hours', 'cents_per_gram'].filter(
          (k) => !initialUnknown.includes(k) && Number.isFinite(initialCosts[k as keyof PrintCosts]),
        )
      : [];
    const set = new Set(base);
    if (initialMaterialCost !== null) set.add('cents_per_gram');
    return set;
  });
  const [sources, setSources] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map(({ key }) => {
        if (key === 'cents_per_gram' && initialMaterial && initialMaterialCost !== null) {
          return [key, `Estoque: ${initialMaterial.name} · custo médio registrado`];
        }
        return [
          key,
          initialCosts && Object.hasOwn(initialCosts, key) && !initialUnknown.includes(key)
            ? 'Referência do orçamento / padrão da loja'
            : ['grams', 'hours', 'cents_per_gram'].includes(key)
              ? 'Não informado'
              : 'Exemplo inicial — revise antes de usar',
        ];
      }),
    ),
  );
  const [reviewed, setReviewed] = useState(false);
  const [units, setUnits] = useState(1);
  const [rollPrice, setRollPrice] = useState('');
  const [rollGrams, setRollGrams] = useState('1000');
  const [inputError, setInputError] = useState('');
  const [imported, setImported] = useState<{ grams: number | null; hours: number | null; label: string }>();
  const [selectedPrinterId, setSelectedPrinterId] = useState('');
  const [selectedFilamentPresetId, setSelectedFilamentPresetId] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [breakEvenReais, setBreakEvenReais] = useState('45');
  const [partnership, setPartnership] = useState<PartnershipData>();
  const [selectedPartnerId, setSelectedPartnerId] = useState('');

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    void partnershipApi
      .load(storeId)
      .then((res) => {
        if (!active) return;
        setPartnership(res);
        if (res.settings.enabled && res.partners.length > 0 && !selectedPartnerId) {
          const first = res.partners.find((p) => p.active) || res.partners[0];
          setSelectedPartnerId(first.id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [storeId]);

  const activePartners = useMemo(
    () => (partnership?.settings.enabled ? partnership.partners.filter((p) => p.active) : []),
    [partnership],
  );
  const partnerItems = useMemo(() => {
    if (!partnership?.settings.enabled || !selectedPartnerId) return items;
    return itemsForPartner(items, partnership.owners, selectedPartnerId);
  }, [items, partnership, selectedPartnerId]);

  const change = (key: keyof PrintCosts, value: number, source = 'Informado pelo lojista') => {
    setCosts((c) => ({ ...c, [key]: value }));
    setKnown((k) => new Set(k).add(key));
    setSources((s) => ({ ...s, [key]: source }));
    setReviewed(false);
    setFinal('');
    setSaved('');
  };

  const applyPrinterPreset = (presetId: string) => {
    const preset = PRINTER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPrinterId(preset.id);
    setCosts((c) => ({ ...c, watts: preset.watts, machine_cents_hour: preset.machineCentsHour }));
    setSources((s) => ({
      ...s,
      watts: `Preset ${preset.label} — revise`,
      machine_cents_hour: `Preset ${preset.label} — revise`,
    }));
    setReviewed(false);
    setFinal('');
    setSaved('');
  };

  const applyFilamentPreset = (presetId: string) => {
    const preset = FILAMENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedFilamentPresetId(preset.id);
    change('cents_per_gram', preset.centsPerGram, `Referência ${preset.label} (${preset.note}) — revise pelo seu rolo`);
  };

  const applyChannelPreset = (presetId: string) => {
    const preset = CHANNEL_FEE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedChannelId(preset.id);
    change('payment_fee_bps', preset.paymentFeeBps, `Canal ${preset.label} — revise`);
  };

  const appliedMaterialRef = useRef(initialMaterial ? initialMaterial.id : '');
  useEffect(() => {
    if (!initialMaterialId || initialMaterialId === appliedMaterialRef.current) return;
    const found = items.find((i) => i.id === initialMaterialId && i.active && inventoryCostPerGram(i) !== null);
    if (!found) return;
    const value = inventoryCostPerGram(found);
    if (value === null) return;
    appliedMaterialRef.current = found.id;
    setSelectedFilamentPresetId('');
    change('cents_per_gram', value, 'Estoque: ' + found.name + ' · custo médio registrado');
  }, [initialMaterialId, items]);

  const missing = missingQuoteInputs(costs, known);
  const applyImport = (grams: number | null, hours: number | null, count: number, label: string) => {
    setCosts((c) => ({ ...c, grams: (grams ?? 0) / count, hours: (hours ?? 0) / count }));
    setKnown((k) => {
      const next = new Set(k);
      for (const [key, value] of [
        ['grams', grams],
        ['hours', hours],
      ] as const) {
        if (value === null) next.delete(key);
        else next.add(key);
      }
      return next;
    });
    setSources((s) => ({
      ...s,
      grams: grams === null ? 'Ausente no arquivo' : label,
      hours: hours === null ? 'Ausente no arquivo' : label,
    }));
    setReviewed(false);
    setFinal('');
  };
  const [detailed, setDetailed] = useState(false);
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [final, setFinal] = useState('');
  const finalCents = final === '' ? null : Math.round(Number(final) * 100);
  const validFinal = finalCents === null || (Number.isSafeInteger(finalCents) && finalCents >= 0 && finalCents <= 100_000_000);
  const result = useMemo(() => {
    try {
      return { price: missing.length ? null : calculatePrintPrice(costs, urgent ? urgencyBps : 0), error: '' };
    } catch (error) {
      return { price: null, error: (error as Error).message };
    }
  }, [costs, urgent, urgencyBps, missing.join()]);
  const chosenCents = finalCents ?? result.price?.suggestedCents;
  const validChosen = chosenCents !== undefined && Number.isSafeInteger(chosenCents) && chosenCents >= 0 && chosenCents <= 100_000_000;

  const visualInsights = useMemo(() => {
    if (!result.price || !validFinal) return null;
    const sale = final === '' ? result.price.suggestedCents : finalCents!;
    try {
      const profit = printProfit(costs, sale);
      const slices = costCompositionSlices(costs, sale);
      const batch = calculateBatchMetrics(costs, sale, [1, 5, 10, 25]);
      return { sale, profit, slices, batch };
    } catch {
      return null;
    }
  }, [costs, final, finalCents, result.price, validFinal]);

  const onSnapshotChangeRef = useRef(onSnapshotChange);
  onSnapshotChangeRef.current = onSnapshotChange;
  useEffect(() => {
    const valid = Boolean(
      result.price &&
        validChosen &&
        validFinal &&
        !missing.length &&
        (!imported || (Number.isInteger(units) && units >= 1 && units <= 100000)),
    );
    onSnapshotChangeRef.current?.({
      costs,
      finalCents: chosenCents ?? null,
      suggestedCents: result.price?.suggestedCents ?? null,
      baseCents: result.price?.baseCents ?? null,
      profitCents: visualInsights?.profit.profitCents ?? null,
      reviewed,
      valid,
      urgent,
    });
  }, [
    costs,
    chosenCents,
    result.price,
    visualInsights?.profit.profitCents,
    reviewed,
    validChosen,
    validFinal,
    missing.length,
    imported,
    units,
    urgent,
  ]);

  const breakEvenCents =
    breakEvenReais !== '' && Number.isFinite(Number(breakEvenReais)) && Number(breakEvenReais) > 0
      ? Math.round(Number(breakEvenReais) * 100)
      : 0;
  const breakEvenUnits =
    visualInsights && breakEvenCents > 0
      ? calculateBreakEvenUnits(visualInsights.profit.profitCents, breakEvenCents)
      : null;

  return (
    <section className="module-card">
      <h2>Calculadora de impressão 3D</h2>
      <InfoHint label="Sobre Calculadora de impressão 3D">
        Custos por unidade. Margem sobre o preço de venda. A urgência depende de aceite da loja.
      </InfoHint>
      <p>Estimativa aproximada por peça. Inclua suportes e purga no peso. Revise antes de usar.</p>
      {activePartners.length > 0 && (
        <fieldset className="print-cost-group">
          <legend>
            <Printer size={16} aria-hidden="true" /> 1. Impressora e sócio
          </legend>
          <div className="p3-preset-chips" role="group" aria-label="Sócio e impressora">
            {activePartners.map((p) => (
              <button
                key={p.id}
                type="button"
                className="p3-preset-chip"
                aria-pressed={selectedPartnerId === p.id}
                onClick={() => {
                  setSelectedPartnerId(p.id);
                  if (p.printer_watts > 0 || p.machine_cents_hour > 0) {
                    setCosts((c) => ({
                      ...c,
                      ...(p.printer_watts > 0 ? { watts: p.printer_watts } : {}),
                      ...(p.machine_cents_hour > 0 ? { machine_cents_hour: p.machine_cents_hour } : {}),
                    }));
                  }
                }}
              >
                {p.name} · {p.printer_label || 'Impressora'}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {allowImport && (
        <fieldset className="print-cost-group">
          <legend>
            <Layers3 size={16} aria-hidden="true" /> {activePartners.length > 0 ? '2. Importar projeto' : '1. Importar projeto'}
          </legend>
          <div className="p3-row">
            <a
              className="secondary-button"
              href="https://makerworld.com/en"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={15} aria-hidden="true" />
              Abrir MakerWorld
            </a>
            <label>
              Quantidade na mesa
              <input
                type="number"
                min="1"
                max="100000"
                value={units}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setUnits(n);
                  if (imported && Number.isInteger(n) && n > 0 && n <= 100000) applyImport(imported.grams, imported.hours, n, imported.label);
                  else setReviewed(false);
                }}
              />
            </label>
          </div>
          <PrintImportPanel
            onApply={(_, source, plateName) => {
              if (!Number.isInteger(units) || units < 1 || units > 100000) {
                setInputError('Informe a quantidade de peças da mesa.');
                return;
              }
              const next = {
                grams: source.estimated_grams ?? null,
                hours: source.estimated_hours ?? null,
                label: source.filename + ' · mesa ' + source.plate + ' · estimativa do fatiador',
              };
              setImported(next);
              applyImport(next.grams, next.hours, units, next.label);
              setInputError('');
              onImportedSource?.({ filename: source.filename, plateName, source });
            }}
          />
          <p>Baixe o .3mf ou .gcode no MakerWorld e solte aqui. Peso e tempo preenchem sozinhos.</p>
        </fieldset>
      )}
      <details className="print-cost-group">
        <summary>Avançado: custo pelo rolo ou estoque</summary>
        {partnerItems.length > 0 && (
          <label>
            Usar custo médio de um filamento
            <select
              defaultValue={initialMaterial?.id || ''}
              onChange={(e) => {
                const item = partnerItems.find((i) => i.id === e.target.value);
                if (item) {
                  const value = inventoryCostPerGram(item);
                  if (value !== null) {
                    setSelectedFilamentPresetId('');
                    change('cents_per_gram', value, 'Estoque: ' + item.name + ' · custo médio registrado');
                  }
                }
              }}
            >
              <option value="">Selecione o material</option>
              {partnerItems
                .filter((i) => i.active && inventoryCostPerGram(i) !== null)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <div className="module-grid">
          <label>
            Preço pago no rolo (R$)
            <input type="number" min="0" step=".01" value={rollPrice} onChange={(e) => setRollPrice(e.target.value)} />
          </label>
          <label>
            Peso líquido do filamento no rolo (g)
            <input type="number" min=".001" step="any" value={rollGrams} onChange={(e) => setRollGrams(e.target.value)} />
          </label>
        </div>
        <button
          type="button"
          className="button"
          disabled={rollPrice === ''}
          onClick={() => {
            try {
              setSelectedFilamentPresetId('');
              change('cents_per_gram', spoolCostPerGram(Number(rollPrice), Number(rollGrams)), 'Preço do rolo informado ÷ peso líquido');
              setInputError('');
            } catch (e) {
              setInputError((e as Error).message);
            }
          }}
        >
          Usar custo deste rolo
        </button>
        <p>Em projetos com várias cores, informe o custo médio ponderado ou confira o custo de cada material na preparação do lote.</p>
      </details>

      <details className="print-cost-group p3-presets-box">
        <summary>
          <Zap size={16} aria-hidden="true" /> Avançado: atalhos de impressora, material e canal
        </summary>
        <div className="p3-preset-section">
          <span className="p3-preset-label">
            <Printer size={14} aria-hidden="true" /> Impressora (potência + depreciação/hora)
          </span>
          <div className="p3-preset-chips" role="group" aria-label="Atalhos de impressora">
            {PRINTER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="p3-preset-chip"
                aria-pressed={selectedPrinterId === preset.id}
                title={preset.note}
                onClick={() => applyPrinterPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="p3-preset-section">
          <span className="p3-preset-label">
            <Layers3 size={14} aria-hidden="true" /> Referência rápida de material (se não usar o estoque)
          </span>
          <div className="p3-preset-chips" role="group" aria-label="Referências de material">
            {FILAMENT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="p3-preset-chip"
                aria-pressed={selectedFilamentPresetId === preset.id}
                title={preset.note}
                onClick={() => applyFilamentPreset(preset.id)}
              >
                <span className="p3-color-dot" style={{ backgroundColor: preset.colorHex }} aria-hidden="true" />
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="p3-preset-section">
          <span className="p3-preset-label">
            <Store size={14} aria-hidden="true" /> Canal de venda (taxa de pagamento)
          </span>
          <div className="p3-preset-chips" role="group" aria-label="Canais de venda">
            {CHANNEL_FEE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="p3-preset-chip"
                aria-pressed={selectedChannelId === preset.id}
                title={preset.note}
                onClick={() => applyChannelPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="p3-preset-section">
          <span className="p3-preset-label">
            <TrendingUp size={14} aria-hidden="true" /> Margem desejada sobre venda
          </span>
          <div className="p3-preset-chips" role="group" aria-label="Atalhos de margem">
            {MARGIN_PRESETS.map((preset) => (
              <button
                key={preset.bps}
                type="button"
                className="p3-preset-chip"
                aria-pressed={costs.margin_bps === preset.bps}
                onClick={() => change('margin_bps', preset.bps, `Atalho de margem (${preset.bps / 100}%)`)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </details>

      {inputError && <p role="alert">{inputError}</p>}
      <dl className="print-cost-breakdown" aria-label="Origem dos dados">
        {[
          ['grams', 'Peso'],
          ['hours', 'Tempo'],
          ['cents_per_gram', 'Filamento'],
        ].map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{sources[key]}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Ver origem dos demais custos</summary>
        <dl className="print-cost-breakdown">
          {fields
            .filter((f) => !['grams', 'hours', 'cents_per_gram'].includes(f.key))
            .map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{sources[f.key]}</dd>
              </div>
            ))}
        </dl>
      </details>
      {missing.length > 0 && (
        <p role="status" className="print-alert">
          Dados insuficientes: {missing.join(', ')}. Importe um arquivo fatiado ou informe os dados revisados.
        </p>
      )}
      <div role="group" aria-label="Modo da calculadora" className="print-calculator-modes">
        <button type="button" className="button" aria-pressed={!detailed} onClick={() => setDetailed(false)}>
          Cálculo básico
        </button>
        <button type="button" className="button" aria-pressed={detailed} onClick={() => setDetailed(true)}>
          Detalhar custos
        </button>
      </div>
      <p role="note">
        {detailed
          ? 'Revise energia, máquina, trabalho, acabamento e demais custos da sua operação. Rateie os custos do pedido pela quantidade.'
          : 'Inclui os demais padrões de custo atuais. Detalhe os custos para estimar melhor sua margem. Valores iniciais são exemplos.'}
      </p>
      {(detailed ? groups : [{ title: 'Estimativa rápida', keys: ['grams', 'cents_per_gram', 'hours', 'margin_bps'] }]).map((group) => {
        const visible = fields.filter(
          (f) =>
            group.keys.includes(f.key) &&
            (extended || !extraFields.has(f.key)) &&
            (detailed || ['grams', 'cents_per_gram', 'hours', 'margin_bps'].includes(f.key)),
        );
        return visible.length ? (
          <fieldset className="print-cost-group" key={group.title}>
            <legend>{detailed ? group.title : group.title.replace(/^\d+\.\s*/, '')}</legend>
            <div className="module-grid">
              {visible.map(({ key, label, factor = 1 }) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={['grams', 'hours', 'cents_per_gram'].includes(key) && !known.has(key) ? '' : (costs[key] ?? 0) / factor}
                    onChange={(e) => {
                      change(key, Number(e.target.value) * factor);
                      if (e.target.value === '')
                        setKnown((k) => {
                          const n = new Set(k);
                          n.delete(key);
                          return n;
                        });
                    }}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ) : null;
      })}
      <label className="module-check">
        <input
          type="checkbox"
          checked={urgent}
          onChange={(e) => {
            setUrgent(e.target.checked);
            setReviewed(false);
          }}
        />
        Urgência ({urgencyBps / 100}%)
      </label>
      {result.error && <p role="alert">{result.error}</p>}
      {result.price && (
        <>
          <p>
            Custo: <strong>{moduleMoney(result.price.baseCents)}</strong> · Preço sugerido por unidade:{' '}
            <strong>{moduleMoney(result.price.suggestedCents)}</strong>
          </p>
          <details>
            <summary>Composição do custo e do preço</summary>
            <dl className="print-cost-breakdown">
              {[
                ['Filamento', result.price.filamentCents],
                ['Energia', result.price.energyCents],
                ['Máquina: depreciação e manutenção', result.price.machineCents],
                ['Perdas adicionais', result.price.lossCents],
                ['Mão de obra', costs.labor_cents],
                ['Acabamento', costs.finishing_cents],
                ['Embalagem', result.price.packagingCents],
                ['Outros', result.price.otherCents],
                ['Taxa fixa alocada', result.price.fixedFeeCents],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{moduleMoney(Number(value))}</dd>
                </div>
              ))}
            </dl>
            <p>
              Preço = custo ÷ (1 − margem − taxas − impostos), com adicional de urgência quando escolhido. Margem sobre venda difere de
              acréscimo sobre custo. Evite incluir energia duas vezes na hora de máquina.
            </p>
          </details>
        </>
      )}
      <label>
        <ShoppingBag size={14} aria-hidden="true" /> Acessórios compartilhados por peça (sacola, argola… R$)
        <input
          type="number"
          min="0"
          step="0.01"
          value={((costs.packaging_cents ?? 0) / 100).toString()}
          onChange={(e) => change('packaging_cents', Math.round(Number(e.target.value || 0) * 100), 'Acessórios compartilhados')}
        />
      </label>
      <label>
        <Coins size={14} aria-hidden="true" /> Preço final por unidade (R$)
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder={result.price ? (result.price.suggestedCents / 100).toFixed(2) : ''}
          value={final}
          onChange={(e) => {
            setFinal(e.target.value);
            setReviewed(false);
          }}
        />
      </label>
      {!validFinal && <p role="alert">Informe um preço final entre R$ 0 e R$ 1.000.000.</p>}
      {result.price && validFinal && visualInsights && (
        <>
          <div className="p3-calc-kpis" aria-label="Resumo visual do preço">
            <article>
              <span>Custo base</span>
              <strong>{moduleMoney(result.price.baseCents)}</strong>
            </article>
            <article>
              <span>Venda / un.</span>
              <strong>{moduleMoney(visualInsights.sale)}</strong>
            </article>
            <article className={visualInsights.profit.profitCents < 0 ? 'is-loss' : 'is-profit'}>
              <span>Lucro / un.</span>
              <strong>{moduleMoney(visualInsights.profit.profitCents)}</strong>
            </article>
            <article>
              <span>Retorno / hora</span>
              <strong>
                {visualInsights.batch.profitPerHourCents !== null ? `${moduleMoney(visualInsights.batch.profitPerHourCents)}/h` : '—'}
              </strong>
            </article>
          </div>

          <div className="p3-composition-bar" aria-label="Distribuição visual do preço">
            <div className="p3-composition-track">
              {visualInsights.slices
                .filter((slice) => slice.percent > 0)
                .map((slice) => (
                  <span
                    key={slice.id}
                    style={{ width: `${slice.percent}%`, backgroundColor: slice.color }}
                    title={`${slice.label}: ${moduleMoney(slice.cents)} (${slice.percent}%)`}
                  />
                ))}
            </div>
            <ul className="p3-composition-legend">
              {visualInsights.slices.map((slice) => (
                <li key={slice.id}>
                  <span className="p3-color-dot" style={{ backgroundColor: slice.color }} aria-hidden="true" />
                  <span>{slice.label}</span>
                  <strong>{moduleMoney(slice.cents)}</strong>
                </li>
              ))}
            </ul>
          </div>

          <p aria-label="Resultado estimado">
            {visualInsights.profit.profitCents < 0 && (
              <strong className="print-loss-warning" role="status">
                Este preço fica abaixo dos custos informados. Revise antes de enviar ao cliente.{' '}
              </strong>
            )}
            Taxas e impostos estimados: {moduleMoney(visualInsights.profit.feesCents)} · Resultado estimado por unidade:{' '}
            <strong>{moduleMoney(visualInsights.profit.profitCents)}</strong>
            {visualInsights.profit.marginBps !== null &&
              ` (${(visualInsights.profit.marginBps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% da venda)`}
            . Depende dos custos informados; não comprova lucro real.
          </p>
          {activePartners.length > 0 && partnership && (
            <p aria-label="Divisão do lucro por peça">
              Divisão do lucro:{' '}
              {(() => {
                const split = splitUnitProfit(
                  visualInsights.profit.profitCents,
                  activePartners,
                  partnership.settings.company_reserve_bps,
                );
                return [
                  `Empresa ${moduleMoney(split.reserveCents)}`,
                  ...split.partners.map((p) => `${p.name} ${moduleMoney(p.cents)}`),
                ].join(' · ');
              })()}
            </p>
          )}

          <details className="p3-batch-details">
            <summary>Simular lote (1 a 25 peças) e ponto de equilíbrio</summary>
            <div className="p3-batch-table-wrap">
              <table className="p3-batch-table">
                <thead>
                  <tr>
                    <th>Qtd.</th>
                    <th>Filamento</th>
                    <th>Tempo</th>
                    <th>Receita</th>
                    <th>Lucro est.</th>
                  </tr>
                </thead>
                <tbody>
                  {visualInsights.batch.rows.map((row) => (
                    <tr key={row.quantity}>
                      <td>{row.quantity}×</td>
                      <td>{row.gramsTotal.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g</td>
                      <td>{row.hoursTotal.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h</td>
                      <td>{moduleMoney(row.revenueTotalCents)}</td>
                      <td className={row.profitTotalCents < 0 ? 'is-loss-text' : 'is-profit-text'}>
                        {moduleMoney(row.profitTotalCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p3-breakeven-box">
              <label>
                Investimento ou assinatura mensal (R$)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={breakEvenReais}
                  onChange={(e) => setBreakEvenReais(e.target.value)}
                />
              </label>
              <p>
                {breakEvenUnits !== null
                  ? `Com o lucro atual por unidade, ${breakEvenUnits} peça(s) pagam esse valor.`
                  : 'Informe um lucro unitário positivo para calcular quantas peças cobrem o investimento.'}
              </p>
            </div>
          </details>
        </>
      )}
      {onSaveDefaults && detailed && (
        <>
          <button
            type="button"
            className="button"
            disabled={!result.price || saving}
            onClick={async () => {
              setSaving(true);
              setSaved('');
              try {
                if (await onSaveDefaults(costs)) setSaved('Padrões salvos nesta loja para os próximos orçamentos.');
              } catch (e) {
                setInputError((e as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            Salvar padrões de custo da loja
          </button>
          {saved && <p role="status">{saved}</p>}
        </>
      )}
      <label className="module-check">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
        Conferi peso, tempo, fontes e todos os custos desta estimativa.
      </label>
      <button
        type="button"
        className="button button-primary"
        disabled={
          !result.price ||
          !validChosen ||
          !reviewed ||
          (imported && (!Number.isInteger(units) || units < 1 || units > 100000)) ||
          !validFinal
        }
        onClick={() =>
          reviewed &&
          validChosen &&
          validFinal &&
          !missing.length &&
          result.price &&
          onApply(costs, final === '' ? result.price.suggestedCents : finalCents!, urgent)
        }
      >
        {applyLabel}
      </button>
    </section>
  );
}

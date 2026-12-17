import { useState } from 'react';
import type { ProjectFilament } from '../modules/printImport';

export default function PrintProfileTotals({ filaments, units, fixedUnits, changeUnits, defaultCentsPerGram, onApply }: {
  filaments: ProjectFilament[];
  units: number;
  fixedUnits: boolean;
  changeUnits: (units: number) => void;
  defaultCentsPerGram?: number;
  onApply: (values: { grams: number; hours: number; centsPerGram?: number }) => void;
}) {
  const [weight, setWeight] = useState('');
  const [time, setTime] = useState('');
  const [byColor, setByColor] = useState(false);
  const [weights, setWeights] = useState<Record<number, string>>({});
  const [prices, setPrices] = useState<Record<number, string>>({});
  const hasPrices = filaments.some(({ slot }) => prices[slot]?.trim());
  const slots = filaments.map(({ slot }) => ({
    weight: weights[slot],
    centsPerGram: prices[slot]?.trim() ? Number(prices[slot]) / 10 : defaultCentsPerGram,
  }));
  const total = byColor ? slots.reduce((sum, slot) => sum + Number(slot.weight || 0), 0) : Number(weight);
  const hourValue = Number(time);
  const validColors = slots.every(slot => slot.weight?.trim() && Number(slot.weight) >= 0 &&
    (!hasPrices || Number(slot.weight) === 0 || (Number.isFinite(slot.centsPerGram) &&
      slot.centsPerGram! >= 0 && slot.centsPerGram! <= 1_000_000)));
  const gramsValid = total > 0 && total <= 1_000_000 && (!byColor || validColors);
  const valid = gramsValid && hourValue > 0 && hourValue <= 1_000_000 && Number.isInteger(units) && units >= 1 && units <= 100_000;
  const centsPerGram = byColor && hasPrices && gramsValid
    ? slots.reduce((sum, slot) => sum + Number(slot.weight || 0) * (slot.centsPerGram ?? 0), 0) / total
    : undefined;

  return <fieldset className="print-cost-group">
    <legend>Totais do perfil de impressão</legend>
    <p>Use o peso total da mesa, incluindo todas as cores, purga e suportes, e o tempo do mesmo perfil.</p>
    {filaments.length > 1 && <label className="module-check">
      <input type="checkbox" checked={byColor} onChange={event => setByColor(event.target.checked)} /> Informar peso e custo por cor
    </label>}
    {byColor && <>
      <small>Copie os pesos do mesmo fatiamento. Use 0 g para filamentos sem consumo. Se o preço por cor ficar em branco, vale o preço do filamento selecionado.</small>
      {filaments.map(({ slot, type, color }) => <fieldset key={slot} className="p3-profile-color">
        <legend>{color && <span aria-hidden="true" style={{ backgroundColor: color }} />} Filamento {slot} · {type || color || 'Cor do projeto'}</legend>
        <div className="p3-import-plate-row">
          <label>Peso do filamento {slot} (g)<input type="number" min="0" max="1000000" step="any" value={weights[slot] ?? ''}
            onChange={event => setWeights(previous => ({ ...previous, [slot]: event.target.value }))} /></label>
          <label>Preço do filamento {slot} (R$/kg)<input type="number" min="0" step="any" value={prices[slot] ?? ''}
            onChange={event => setPrices(previous => ({ ...previous, [slot]: event.target.value }))} /></label>
        </div>
      </fieldset>)}
      <p role="status">Peso total das cores <strong>{total.toLocaleString('pt-BR')} g</strong>
        {centsPerGram !== undefined && <> · Custo do filamento <strong>{(total * centsPerGram / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></>}
      </p>
    </>}
    <div className="p3-import-plate-row">
      {!byColor && <label>Peso total da mesa (g)<input type="number" min="0.01" max="1000000" step="any" value={weight}
        onChange={event => setWeight(event.target.value)} /></label>}
      <label>Tempo total da mesa (h)<input type="number" min="0.001" max="1000000" step="any" value={time}
        onChange={event => setTime(event.target.value)} /></label>
      <label>Peças vendáveis produzidas na mesa<input type="number" min="1" max="100000" value={units} readOnly={fixedUnits}
        onChange={event => changeUnits(Number(event.target.value))} /></label>
    </div>
    <small>Partes e cores de uma única peça montada contam como uma unidade.</small>
    <button type="button" className="secondary-button" disabled={!valid} onClick={() => onApply({ grams: total, hours: hourValue, centsPerGram })}>
      Aplicar os totais da mesa
    </button>
  </fieldset>;
}

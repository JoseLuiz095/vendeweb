import { useId, useState } from 'react';
import {
  moduleMoney, compareBatchScenarios, MAX_PRINT_SCENARIOS, MAX_SCENARIO_QUANTITY, simulateBatchSales,
  type PrintBatchScenario,
} from '../modules/calculator';
import { formatDurationHuman } from './printPresets';

const decimal = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const marginText = (value: number | null) => value === null ? 'sem margem calculável' : `${decimal(value)}% da venda`;

export default function PrintBatchComparison({
  scenarios, onChange, capture, canCapture, canEnterTotals, defaultPrice, onSave, onUse, saveBusy, fixedPrice,
}: {
  scenarios: PrintBatchScenario[];
  onChange: (scenarios: PrintBatchScenario[]) => void;
  capture: (manual?: { quantity: number; grams: number; hours: number }) => PrintBatchScenario;
  canCapture: boolean;
  canEnterTotals: boolean;
  defaultPrice: number | null;
  onSave?: () => void;
  onUse?: (scenario: PrintBatchScenario, unitPrice: number | null) => void;
  saveBusy?: boolean;
  fixedPrice?: boolean;
}) {
  const id = useId();
  const [price, setPrice] = useState('');
  const [target, setTarget] = useState('1');
  const [manualQty, setManualQty] = useState('');
  const [weight, setWeight] = useState('');
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const unitPrice = fixedPrice || price === '' ? defaultPrice : Math.round(Number(price) * 100);
  const validPrice = unitPrice !== null && Number.isSafeInteger(unitPrice) && unitPrice >= 0 && unitPrice <= 100_000_000;
  const { options, recommended } = compareBatchScenarios(scenarios, validPrice ? unitPrice : 0);
  const targetQuantity = Number(target);
  const simulation = validPrice ? simulateBatchSales(options, targetQuantity, unitPrice) : undefined;
  const partialSale = validPrice && recommended && Number.isInteger(targetQuantity) &&
    targetQuantity > 0 && targetQuantity < recommended.quantity
    ? targetQuantity * unitPrice - Math.round(targetQuantity * unitPrice * recommended.feesBps / 10_000) - recommended.costTotalCents
    : undefined;
  const baseline = options.find(option => option.quantity === 1);
  const hoursNumber = Number(hours);
  const minutesNumber = Number(minutes);
  const manualReady = canEnterTotals && manualQty !== '' && weight !== '' && (hours !== '' || minutes !== '') &&
    Number.isInteger(hoursNumber) && Number.isInteger(minutesNumber) && hoursNumber >= 0 && minutesNumber >= 0 && minutesNumber <= 59;
  const update = (manual?: { quantity: number; grams: number; hours: number }) => {
    setError('');
    setStatus('');
    try {
      const scenario = capture(manual);
      const next = [...scenarios.filter(item => item.quantity !== scenario.quantity), scenario].sort((a, b) => a.quantity - b.quantity);
      if (next.length > MAX_PRINT_SCENARIOS) throw new Error(`Compare até ${MAX_PRINT_SCENARIOS} mesas por produto.`);
      onChange(next);
      setStatus(`Mesa de ${scenario.quantity} peça(s) registrada na comparação.`);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Não foi possível registrar a mesa.');
    }
  };

  return <details className="print-cost-group p3-batch-comparison" open={scenarios.length > 0 || undefined}>
    <summary id={id}>Comparar quantidades por mesa</summary>
    <section aria-labelledby={id}>
      <p>Registre o peso total e o tempo de cada mesa que você fatiou ou imprimiu. Use a mesma peça, configuração e taxas para comparar. Repetir uma quantidade atualiza a mesa correspondente.</p>
      {fixedPrice && validPrice ? <p>Preço do catálogo <strong>{moduleMoney(unitPrice)}</strong> por peça</p> :
        <label>Preço de venda para comparar (R$)
          <input type="number" min="0" max="1000000" step=".01" value={price}
            placeholder={defaultPrice === null ? '' : String(defaultPrice / 100)}
            onChange={event => setPrice(event.target.value)} />
        </label>}
      <button type="button" className="secondary-button" disabled={!canCapture || saveBusy} onClick={() => update()}>
        Adicionar mesa do cálculo atual
      </button>
      <details className="p3-batch-manual">
        <summary>Informar outra mesa</summary>
        <div className="p3-batch-comparison-grid">
          <label>Peças da mesa<input type="number" min="1" max={MAX_SCENARIO_QUANTITY} step="1" value={manualQty} onChange={event => setManualQty(event.target.value)} /></label>
          <label>Peso total da previsão (g)<input type="number" min=".01" step="any" value={weight} onChange={event => setWeight(event.target.value)} /></label>
          <label>Horas da previsão<input type="number" min="0" step="1" value={hours} onChange={event => setHours(event.target.value)} /></label>
          <label>Minutos da previsão<input type="number" min="0" max="59" step="1" value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
        </div>
        {!canEnterTotals && <small>Defina o custo do filamento e confira a potência no cálculo antes de comparar.</small>}
        <button type="button" className="secondary-button" disabled={!manualReady || saveBusy}
          onClick={() => update({ quantity: Number(manualQty), grams: Number(weight), hours: hoursNumber + minutesNumber / 60 })}>
          Adicionar mesa à comparação
        </button>
      </details>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {options.length > 0 && <>
        {validPrice && options.length > 1 && recommended && <div className="p3-batch-result">
          <strong>{recommended.profitTotalCents > 0 ? 'Recomendação entre as mesas registradas' : 'Nenhuma mesa registrada dá lucro a esse preço'}</strong>
          <p>{recommended.quantity} peça(s) por mesa · {moduleMoney(recommended.costPerUnit)} de custo por peça · {marginText(recommended.margin)}.</p>
          {baseline && baseline.quantity !== recommended.quantity && baseline.costPerUnit > 0 && baseline.costPerUnit > recommended.costPerUnit &&
            <p>Economia de {decimal((1 - recommended.costPerUnit / baseline.costPerUnit) * 100)}% por peça em relação à mesa de 1.</p>}
        </div>}
        {options.length === 1 && <p>Registre outra quantidade para receber uma recomendação.</p>}
        {!validPrice && <p>Informe o preço por peça para comparar lucro e prejuízo.</p>}
        <ul className="p3-batch-options">
          {options.map(option => <li key={option.quantity}>
            <strong>{option.quantity} peça(s)</strong>
            <span>{decimal(option.gramsTotal)} g · {formatDurationHuman(option.hoursTotal)}</span>
            <span>{moduleMoney(option.costTotalCents)} na mesa · {moduleMoney(option.costPerUnit)} por peça</span>
            {validPrice && <span>{option.profitTotalCents < 0 ? 'Prejuízo' : 'Lucro estimado'} {moduleMoney(Math.abs(option.profitTotalCents))} · {marginText(option.margin)}</span>}
            {onUse && <button type="button" className="secondary-button" disabled={saveBusy}
              aria-label={`Usar mesa de ${option.quantity} peça(s) no cálculo`}
              onClick={() => {
                const selected = scenarios.find(item => item.quantity === option.quantity);
                if (selected) {
                  onUse(selected, validPrice ? unitPrice : null);
                  setStatus(`Mesa de ${selected.quantity} peça(s) aplicada ao custo unitário.`);
                }
              }}>Usar no cálculo</button>}
            <button type="button" className="secondary-button" disabled={saveBusy} aria-label={`Remover mesa de ${option.quantity} peça(s)`}
              onClick={() => { setStatus(''); onChange(scenarios.filter(item => item.quantity !== option.quantity)); }}>Remover</button>
          </li>)}
        </ul>
        <label>Peças a produzir para o pedido<input type="number" min="1" max={MAX_SCENARIO_QUANTITY} step="1" value={target} onChange={event => setTarget(event.target.value)} /></label>
        {validPrice && <div className="p3-batch-result" role="status">
          {simulation ? <>
            <strong>{simulation.profit < 0 ? 'Prejuízo estimado' : 'Lucro estimado'} {moduleMoney(Math.abs(simulation.profit))} · {marginText(simulation.margin)}</strong>
            <p>Custo {moduleMoney(simulation.cost)} · {formatDurationHuman(simulation.hours)} de máquina.</p>
            <p>{[...simulation.runs].sort(([a], [b]) => b - a)
              .map(([size, runs]) => `${runs} × mesa de ${size}`).join(' + ')}</p>
          </> : <p>Sem uma combinação de mesas registradas para essa quantidade. Compare uma mesa menor ou registre uma com essa quantidade.</p>}
        </div>}
        {recommended && options.length > 1 && partialSale !== undefined && <p>
          Ao produzir {recommended.quantity} e vender {targetQuantity} agora, ficam {recommended.quantity - targetQuantity} em estoque.
          Saldo imediato após pagar a mesa {moduleMoney(partialSale)}.
        </p>}
      </>}
      {onSave && <button type="button" className="primary-button" disabled={saveBusy} onClick={onSave}>Salvar comparação no produto</button>}
    </section>
  </details>;
}

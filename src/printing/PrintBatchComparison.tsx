import { useId, useMemo, useState } from 'react';
import {
  moduleMoney, compareBatchScenarios, MAX_PRINT_SCENARIOS, MAX_SCENARIO_QUANTITY, planPrintProduction, validScenarioQuantity,
  type PrintBatchScenario, type PrintProductionPlan,
} from '../modules/calculator';
import { formatDurationHuman } from './printPresets';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

const decimal = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const marginText = (value: number | null) => value === null ? 'sem margem calculável' : `${decimal(value)}% da venda`;

export default function PrintBatchComparison({
  scenarios, onChange, capture, canCapture, canEnterTotals, defaultPrice, onSave, onUse, saveBusy, fixedPrice, availableStock,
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
  availableStock?: number;
}) {
  const id = useId();
  const [price, setPrice] = useState('');
  const [target, setTarget] = useState('');
  const [timeLimit, setTimeLimit] = useState('');
  const [stock, setStock] = useState('');
  const [surplus, setSurplus] = useState('');
  const [manualQty, setManualQty] = useState('');
  const [weight, setWeight] = useState('');
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const unitPrice = fixedPrice || price === '' ? defaultPrice : Math.round(Number(price) * 100);
  const validPrice = unitPrice !== null && Number.isSafeInteger(unitPrice) && unitPrice >= 0 && unitPrice <= 100_000_000;
  const { options } = useMemo(() => compareBatchScenarios(scenarios, validPrice ? unitPrice : 0),
    [scenarios, unitPrice, validPrice]);
  const targetQuantity = Number(target);
  const validDemand = validScenarioQuantity(targetQuantity);
  const stockQuantity = stock === '' ? availableStock ?? 0 : Number(stock);
  const maxSurplus = Number(surplus);
  const maxHours = timeLimit === '' ? undefined : Number(timeLimit);
  const plan = useMemo(() => validPrice && validDemand ? planPrintProduction(options, {
    demand: targetQuantity, price: unitPrice, availableStock: stockQuantity, surplusLimit: maxSurplus, availableHours: maxHours,
  }) : undefined, [options, validPrice, validDemand, targetQuantity, unitPrice, stockQuantity, maxSurplus, maxHours]);
  const otherFees = options.some(option => option.feesBps !== options[0]?.feesBps);
  const suggestedPlan = plan?.best;
  const fasterPlan = suggestedPlan && plan.fastest && plan.fastest.hours < suggestedPlan.hours
    ? plan.fastest : undefined;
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

  return <SmoothCollapse className="print-cost-group p3-batch-comparison" variant="bare" open={scenarios.length > 0 || undefined} title={<span id={id}>Comparar quantidades por mesa</span>}>
    <section aria-labelledby={id}>
      <p>Registre o peso total e o tempo de cada mesa que você fatiou ou imprimiu. Use a mesma peça, configuração e taxas para comparar. A margem da mesa inteira presume vender todas as peças. O plano abaixo considera a demanda prevista e inclui o custo das sobras.</p>
      {fixedPrice && validPrice ? <p>Preço do catálogo <strong>{moduleMoney(unitPrice)}</strong> por peça</p> :
        <label>Preço de venda para comparar (R$)
          <input type="number" min="0" max="1000000" step=".01" value={price}
            placeholder={defaultPrice === null ? '' : String(defaultPrice / 100)}
            onChange={event => setPrice(event.target.value)} />
        </label>}
      <button type="button" className="secondary-button" disabled={!canCapture || saveBusy} onClick={() => update()}>
        Adicionar mesa do cálculo atual
      </button>
      <SmoothCollapse className="p3-batch-manual" variant="bare" title="Informar outra mesa">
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
      </SmoothCollapse>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {options.length > 0 && <>
        {!validPrice && <p>Informe o preço por peça para comparar lucro e prejuízo.</p>}
        <ul className="p3-batch-options">
          {options.map(option => <li key={option.quantity}>
            <strong>{option.quantity} peça(s)</strong>
            <span>{decimal(option.gramsTotal)} g · {formatDurationHuman(option.hoursTotal)}</span>
            <span>{moduleMoney(option.costTotalCents)} na mesa · {moduleMoney(option.costPerUnit)} por peça</span>
            {validPrice && <span>Receita prevista {moduleMoney(option.revenueTotalCents)} · {option.profitTotalCents < 0 ? 'Prejuízo' : 'Lucro estimado'} {moduleMoney(Math.abs(option.profitTotalCents))} · {marginText(option.margin)}</span>}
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
        <div className="p3-batch-comparison-grid">
          <label>Demanda prevista (peças)<input type="number" min="1" max={MAX_SCENARIO_QUANTITY} step="1" value={target} onChange={event => setTarget(event.target.value)} /></label>
          <label>Estoque livre (peças)<input type="number" min="0" step="1" value={stock} placeholder={String(availableStock ?? 0)}
            onChange={event => setStock(event.target.value)} /></label>
          <label>Horas de máquina disponíveis<input type="number" min="0" step="any" value={timeLimit} placeholder="Sem limite"
            onChange={event => setTimeLimit(event.target.value)} /></label>
          <label>Sobras que aceita produzir<input type="number" min="0" max={MAX_SCENARIO_QUANTITY} step="1" value={surplus} placeholder="0"
            onChange={event => setSurplus(event.target.value)} /></label>
        </div>
        {otherFees && <small>As taxas variam. O cálculo só combina mesas com a mesma taxa de venda.</small>}
        {!validDemand && <p>Informe a demanda prevista para receber um plano de produção.</p>}
        {validPrice && validDemand && !plan && <p role="status">Confira estoque, limite de horas e quantidade de sobras.</p>}
        {plan && <div className="p3-batch-result" role="status">
          {plan.stockUsed > 0 && <p>Separe {plan.stockUsed} peça(s) do estoque livre. A previsão considera a receita e o custo das peças novas.</p>}
          {plan.needed === 0 ? <strong>O estoque cobre toda a demanda.</strong> : suggestedPlan ? <>
            <strong>{suggestedPlan.profit > 0 ? 'Plano com maior lucro para esta demanda' :
              suggestedPlan.profit === 0 ? 'Melhor plano cobre os custos, sem lucro' : 'Nenhum plano completo dá lucro neste preço'}</strong>
            <ProductionResult plan={suggestedPlan} />
            {fasterPlan && <p>Alternativa mais rápida em {formatDurationHuman(fasterPlan.hours)} ·
              {fasterPlan.profit >= 0 ? ' lucro' : ' prejuízo'} {moduleMoney(Math.abs(fasterPlan.profit))} · {describeRuns(fasterPlan)}.</p>}
          </> : <>
            <strong>As mesas registradas não cobrem a demanda com esses limites.</strong>
            {plan.partial && <p>Melhor resultado parcial para {plan.partial.sold} de {plan.needed} peça(s) novas ·
              {plan.partial.profit >= 0 ? ' lucro' : ' prejuízo'} {moduleMoney(Math.abs(plan.partial.profit))} em {formatDurationHuman(plan.partial.hours)}.</p>}
            <p>Se {plan.needed} peça(s) couberem na mesa, fatie essa quantidade para compará-la. Também vale registrar mesas menores que possam ser combinadas.</p>
          </>}
        </div>}
      </>}
      {onSave && <button type="button" className="primary-button" disabled={saveBusy} onClick={onSave}>Salvar comparação no produto</button>}
    </section>
  </SmoothCollapse>;
}


const describeRuns = (plan: PrintProductionPlan) => [...plan.runs].sort(([a], [b]) => b - a)
  .map(([size, runs]) => `${runs} × mesa de ${size}`).join(' + ');

function ProductionResult({ plan }: { plan: PrintProductionPlan }) {
  return <>
    <p>{describeRuns(plan)} · {formatDurationHuman(plan.hours)} de máquina</p>
    <p>{plan.sold} peça(s) novas para a demanda{plan.surplus > 0 && ` · ${plan.surplus} sobra(m) sem receita nesta previsão`}</p>
    <p>Receita prevista das peças novas {moduleMoney(plan.revenue)}</p>
    <p>Custo total {moduleMoney(plan.cost)} · {plan.profit < 0 ? 'Prejuízo estimado' : 'Lucro estimado'} {moduleMoney(Math.abs(plan.profit))} · {marginText(plan.margin)}</p>
    <p>Custo de produção por peça {moduleMoney(plan.cost / plan.produced)} · Por hora de máquina {moduleMoney(plan.cost / plan.hours)}</p>
    <p>Resultado por hora {moduleMoney(plan.profitPerHour)} · {plan.breakEvenPrice === null ? 'Preço de equilíbrio fora da faixa' :
      `Cobre os custos a partir de ${moduleMoney(plan.breakEvenPrice)} por peça vendida`}</p>
    {plan.surplus > 0 && <p>{plan.breakEvenSales === null ? 'Vender toda a produção a este preço ainda deixa prejuízo.' :
      `São necessárias ${plan.breakEvenSales} venda(s) dessa produção para pagar a mesa.`}</p>}
  </>;
}

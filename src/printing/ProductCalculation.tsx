import { useEffect, useState } from 'react';
import { Clock, Scale, Calculator, Layers } from 'lucide-react';
import { calculateAllocatedPrintPrice, allocatePrintCosts, printQuantityFields, type PrintQuantityField } from '../modules/calculator';
import type { PrintCosts } from '../modules/types';
import { currency } from '../utils/format';
import { externalModelsApi } from './externalModels';
import { SupabaseHttpError } from '../lib/supabaseRest';
import { productProjectsApi, type ProductCostInput, type ProductCostRevision } from './productProjects';
import './product-calculation.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

type SavedCalculation = { calculation: ProductCostInput; revision?: ProductCostRevision };
type CalculationState = { key: string; loading: boolean; error?: string; saved?: SavedCalculation };
export function useProductCalculation(storeId: string, productId?: string) {
  const key = JSON.stringify([storeId, productId]);
  const [state, setState] = useState<CalculationState>({key, loading: Boolean(productId)});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setState({key, loading: Boolean(productId)});
    if (productId) void (async () => {
      try {
        const revision = await productProjectsApi.latestRevision(storeId, productId);
        if (!active) return;
        if (revision) {
          const {inputs, basis, quantity, cycles, urgency_bps} = revision;
          setState({key, loading: false, saved: {revision, calculation: {inputs, basis, quantity, cycles, urgency_bps}}});
          return;
        }
        const source = await externalModelsApi.get(storeId, productId);
        if (active) setState({key, loading: false, saved: source?.costs ? {
          calculation: {inputs: source.costs, basis: {}, quantity: 1, cycles: 1, urgency_bps: 0},
        } : undefined});
      } catch (error) {
        if (active) setState({key, loading: false, error: error instanceof SupabaseHttpError && error.status === 401
          ? 'Sua sessão expirou ou não pôde ser validada. Entre novamente para carregar os dados de impressão. As alterações nesta tela ainda não salvas serão perdidas ao sair.'
          : 'Não foi possível consultar os dados de impressão. Tente novamente.'});
      }
    })();
    return () => { active = false; };
  }, [key, storeId, productId, retry]);
  return {...(state.key === key ? state : {key, loading: Boolean(productId)}), reload: () => setRetry(n => n + 1)};
}

const basisLabels = {piece: 'por peça', batch: 'por lote', cycle: 'por ciclo'};
const number = (value: number) => Number.isFinite(value) ? value.toLocaleString('pt-BR', {maximumFractionDigits: 3}) : 'Não informado';
export function printDuration(hours: number) {
  if (!Number.isFinite(hours) || hours < 0) return 'Não informado';
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}min`;
}
export function calculationPrice(data: ProductCostInput) {
  if (!Number.isFinite(data.inputs.grams) || data.inputs.grams <= 0 || !Number.isFinite(data.inputs.hours) || data.inputs.hours <= 0)
    throw new Error('Informe o peso e o tempo de impressão maiores que zero.');
  const urgency = data.urgency_bps ?? 0;
  if (!Number.isInteger(urgency)) throw new Error('Informe a urgência com até duas casas decimais.');
  return calculateAllocatedPrintPrice(data.inputs, data.quantity, data.basis, data.cycles, urgency);
}
const fields: {key: keyof PrintCosts; label: string; factor?: number}[] = [
  {key: 'grams', label: 'Filamento (g)'},
  {key: 'hours', label: 'Tempo de impressão (h)'},
  {key: 'cents_per_gram', label: 'Filamento (R$/g)', factor: 100},
  {key: 'watts', label: 'Potência (W)'},
  {key: 'energy_cents_kwh', label: 'Energia (R$/kWh)', factor: 100},
  {key: 'machine_cents_hour', label: 'Máquina (R$/h)', factor: 100},
  {key: 'labor_cents', label: 'Mão de obra (R$)', factor: 100},
  {key: 'finishing_cents', label: 'Acabamento (R$)', factor: 100},
  {key: 'packaging_cents', label: 'Embalagem (R$)', factor: 100},
  {key: 'other_cents', label: 'Outros custos (R$)', factor: 100},
  {key: 'fixed_fee_cents', label: 'Taxa fixa (R$)', factor: 100},
  {key: 'loss_bps', label: 'Perdas (%)', factor: 100},
  {key: 'margin_bps', label: 'Margem (%)', factor: 100},
  {key: 'payment_fee_bps', label: 'Taxa de pagamento (%)', factor: 100},
  {key: 'tax_bps', label: 'Impostos (%)', factor: 100},
];
const additionalFields = new Set<keyof PrintCosts>(['packaging_cents', 'other_cents', 'fixed_fee_cents', 'loss_bps', 'payment_fee_bps', 'tax_bps']);
const hasBasis = (key: keyof PrintCosts): key is PrintQuantityField => printQuantityFields.includes(key as PrintQuantityField);

export function CalculationSummary({data, revision}: {data: ProductCostInput; revision?: ProductCostRevision}) {
  const {inputs, basis, quantity, cycles} = data;
  let batch: PrintCosts | undefined;
  let price: ReturnType<typeof calculationPrice> | undefined;
  try { batch = allocatePrintCosts(inputs, quantity, basis, cycles, 'batch'); price = calculationPrice(data); } catch { /* incomplete legacy calculation */ }
  return <div className="p3-product-calculation-summary">
    <div><Clock size={19} aria-hidden="true"/><small>Tempo de impressão</small><strong>{printDuration(inputs.hours)}</strong><span>{basisLabels[basis.hours || 'piece']}{batch && quantity > 1 ? ' · lote: ' + printDuration(batch.hours) : ''}</span></div>
    <div><Scale size={19} aria-hidden="true"/><small>Filamento</small><strong>{number(inputs.grams)} g</strong><span>{basisLabels[basis.grams || 'piece']}{batch && quantity > 1 ? ' · lote: ' + number(batch.grams) + ' g' : ''}</span></div>
    <div><Layers size={19} aria-hidden="true"/><small>Produção</small><strong>{quantity} peça(s)</strong><span>{cycles} ciclo(s)</span></div>
    <div><Calculator size={19} aria-hidden="true"/><small>Custo / peça</small><strong>{price ? currency.format(price.baseCents / 100) : 'Não calculado'}</strong><span>{price ? 'Sugerido: ' + currency.format(price.suggestedCents / 100) : 'Dados insuficientes'}</span></div>
    {revision && <small className="p3-calculation-date">Última revisão: {new Date(revision.created_at).toLocaleString('pt-BR')}</small>}
  </div>;
}

export function CalculationParameters({data}: {data: ProductCostInput}) {
  return <dl className="p3-calculation-parameters">
    {fields.map(({key,label,factor}) => <div key={key}><dt>{label}{hasBasis(key) ? ' · ' + basisLabels[data.basis[key] || 'piece'] : ''}</dt><dd>{data.inputs[key] === undefined ? 'Não informado' : number(data.inputs[key]! / (factor || 1))}</dd></div>)}
    <div><dt>Urgência (%)</dt><dd>{number((data.urgency_bps || 0) / 100)}</dd></div>
  </dl>;
}

const blankCalculation = (): ProductCostInput => ({inputs: {
  grams: NaN, hours: NaN, cents_per_gram: NaN, watts: NaN, energy_cents_kwh: NaN,
  machine_cents_hour: NaN, labor_cents: 0, finishing_cents: 0, margin_bps: NaN,
}, basis: {}, quantity: 1, cycles: 1, urgency_bps: 0});

export function ProductCalculationEditor({state, draft, onChange, onUsePrice}: {
  state: ReturnType<typeof useProductCalculation>; draft?: ProductCostInput;
  onChange: (value: ProductCostInput | undefined) => void; onUsePrice: (price: number) => void;
}) {
  const [additionalOpen, setAdditionalOpen] = useState(false);
  const data = draft || state.saved?.calculation;
  let price: ReturnType<typeof calculationPrice> | undefined;
  if (data) try { price = calculationPrice(data); } catch { /* show validation on save */ }
  return <section className="p3-product-calculation" aria-label="Dados de impressão e custos" onInvalidCapture={() => setAdditionalOpen(true)}>
    <h3>Impressão e custos</h3>
    {state.loading ? <p role="status">Carregando cálculo salvo…</p> : state.error ? <p role="alert">{state.error} <button type="button" className="secondary-button" onClick={state.reload}>Tentar novamente</button></p> : <>
      {data ? <CalculationSummary data={data} revision={!draft ? state.saved?.revision : undefined}/> : <p>Nenhum cálculo registrado. Os dados de impressão ainda não foram informados.</p>}
      {state.saved && !state.saved.revision && !draft && <p>Referência do modelo importado, por peça.</p>}
      {draft ? <>
        <p>Altere apenas o necessário. O preço de venda só muda se você editar o preço ou usar o valor sugerido.</p>
        <div className="p3-calculation-fields">
          {fields.filter(field => !additionalFields.has(field.key)).map(({key,label,factor}) => <div key={key}>
            <label>{label}<input type="number" min="0" step="any" required={key in blankCalculation().inputs} value={Number.isFinite(draft.inputs[key]) ? draft.inputs[key]! / (factor || 1) : ''} onChange={event => { const inputs = {...draft.inputs}; if (event.target.value === '' && !(key in blankCalculation().inputs)) delete inputs[key]; else inputs[key] = event.target.valueAsNumber * (factor || 1); onChange({...draft, inputs}); }}/></label>
            {hasBasis(key) && <label>Base de {label}<select aria-label={`Base de ${label}`} value={draft.basis[key] || 'piece'} onChange={event => onChange({...draft, basis: {...draft.basis, [key]: event.target.value as 'piece'|'batch'|'cycle'}})}>{Object.entries(basisLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
          </div>)}
          <label>Peças no lote<input type="number" required min="1" max="100000" step="1" value={Number.isFinite(draft.quantity) ? draft.quantity : ''} onChange={e=>onChange({...draft,quantity:e.target.valueAsNumber})}/></label>
          <label>Ciclos de impressão<input type="number" required min="1" max={draft.quantity || 1} step="1" value={Number.isFinite(draft.cycles) ? draft.cycles : ''} onChange={e=>onChange({...draft,cycles:e.target.valueAsNumber})}/></label>
          <label>Urgência (%)<input type="number" required min="0" max="100" step="any" value={Number.isFinite(draft.urgency_bps) ? draft.urgency_bps!/100 : ''} onChange={e=>onChange({...draft,urgency_bps:Math.round(e.target.valueAsNumber*100)})}/></label>
        </div>
        <SmoothCollapse className="p3-calculation-additional" variant="bare" open={additionalOpen} onOpenChange={setAdditionalOpen} keepMounted title="Custos adicionais e taxas"><div className="p3-calculation-fields">
          {fields.filter(field => additionalFields.has(field.key)).map(({key,label,factor}) => <div key={key}>
            <label>{label}<input type="number" min="0" step="any" required={key in blankCalculation().inputs} value={Number.isFinite(draft.inputs[key]) ? draft.inputs[key]! / (factor || 1) : ''} onChange={event => { const inputs = {...draft.inputs}; if (event.target.value === '' && !(key in blankCalculation().inputs)) delete inputs[key]; else inputs[key] = event.target.valueAsNumber * (factor || 1); onChange({...draft, inputs}); }}/></label>
            {hasBasis(key) && <label>Base de {label}<select aria-label={`Base de ${label}`} value={draft.basis[key] || 'piece'} onChange={event => onChange({...draft, basis: {...draft.basis, [key]: event.target.value as 'piece'|'batch'|'cycle'}})}>{Object.entries(basisLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
          </div>)}
        </div></SmoothCollapse>
        <div className="p3-row"><button type="button" className="secondary-button" disabled={!price} onClick={()=>price && onUsePrice(price.suggestedCents/100)}>Usar preço sugerido</button><button type="button" className="secondary-button" onClick={()=>onChange(undefined)}>Descartar mudanças do cálculo</button></div>
      </> : <button type="button" className="secondary-button" onClick={()=>onChange(data ? structuredClone(data) : blankCalculation())}>{data ? 'Editar cálculo' : 'Informar cálculo'}</button>}
    </>}
  </section>;
}

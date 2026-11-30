import '../../discovery/catalog-discovery.css';
import { InfoHint } from '../../components/ui/InfoHint';
import { useMemo, useState } from 'react';
import { calculatePrintPrice, defaultPrintCosts, moduleMoney, printProfit } from '../calculator';
import type { PrintCosts } from '../types';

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
  { title: '1. Material e impressão', keys: ['grams','cents_per_gram','hours','machine_cents_hour'] },
  { title: '2. Energia e trabalho', keys: ['watts','energy_cents_kwh','labor_cents','finishing_cents'] },
  { title: '3. Taxas, perdas e embalagem', keys: ['loss_bps','packaging_cents','other_cents','fixed_fee_cents','payment_fee_bps','tax_bps'] },
  { title: '4. Sua margem de lucro', keys: ['margin_bps'] },
];
const extraFields = new Set(['loss_bps','packaging_cents','other_cents','fixed_fee_cents','payment_fee_bps','tax_bps']);
export default function PrintCalculator({ urgencyBps, onApply, initialCosts, onSaveDefaults, extended=false }: { urgencyBps: number; initialCosts?: PrintCosts; extended?:boolean; onSaveDefaults?: (costs: PrintCosts) => Promise<boolean>; onApply: (costs: PrintCosts, finalCents: number, urgent: boolean) => void }) {
  const [costs, setCosts] = useState({...defaultPrintCosts,...initialCosts});
  const [detailed,setDetailed]=useState(false);
  const [saved,setSaved]=useState('');
  const [saving,setSaving]=useState(false);
  const [urgent, setUrgent] = useState(false);
  const [final, setFinal] = useState('');
  const result = useMemo(() => {
    try { return { price: calculatePrintPrice(costs, urgent ? urgencyBps : 0), error: '' }; }
    catch (error) { return { price: null, error: (error as Error).message }; }
  }, [costs, urgent, urgencyBps]);
  return <section className="module-card"><h2>Calculadora de impressão 3D</h2><InfoHint label="Sobre Calculadora de impressão 3D">Custos por unidade. Margem sobre o preço de venda. A urgência depende de aceite da loja.</InfoHint>
    <p>Comece com peso, preço do filamento, tempo e margem desejada. Inclua suportes e purga no peso.</p>
    <div role="group" aria-label="Modo da calculadora" className="print-calculator-modes"><button type="button" className="button" aria-pressed={!detailed} onClick={()=>setDetailed(false)}>Cálculo básico</button><button type="button" className="button" aria-pressed={detailed} onClick={()=>setDetailed(true)}>Detalhar custos</button></div>
    <p role="note">{detailed?'Revise energia, máquina, trabalho, acabamento e demais custos da sua operação. Rateie os custos do pedido pela quantidade.':'A estimativa também considera os demais padrões de custo atuais. Para uma estimativa de margem mais precisa, escolha “Detalhar custos” e confira esses valores. Os valores iniciais são exemplos e não comprovam lucro real.'}</p>
    {groups.map(group => { const visible = fields.filter(f => group.keys.includes(f.key) && (extended || !extraFields.has(f.key)) && (detailed || ['grams','cents_per_gram','hours','margin_bps'].includes(f.key))); return visible.length ? <fieldset className="print-cost-group" key={group.title}><legend>{detailed?group.title:group.title.replace(/^\d+\.\s*/,'')}</legend><div className="module-grid">{visible.map(({key,label,factor=1})=><label key={key}>{label}<input type="number" min="0" step="0.01" value={(costs[key]??0)/factor} onChange={e=>{setCosts({...costs,[key]:Number(e.target.value)*factor});setSaved('');}}/></label>)}</div></fieldset> : null; })}
    <label className="module-check"><input type="checkbox" checked={urgent} onChange={e => setUrgent(e.target.checked)} />Urgência ({urgencyBps / 100}%)</label>
    {result.error && <p role="alert">{result.error}</p>}
    {result.price && <><p>Custo: <strong>{moduleMoney(result.price.baseCents)}</strong> · Preço sugerido por unidade: <strong>{moduleMoney(result.price.suggestedCents)}</strong></p><details><summary>Composição do custo e do preço</summary><dl className="print-cost-breakdown">{[['Filamento',result.price.filamentCents],['Energia',result.price.energyCents],['Máquina: depreciação e manutenção',result.price.machineCents],['Perdas adicionais',result.price.lossCents],['Mão de obra',costs.labor_cents],['Acabamento',costs.finishing_cents],['Embalagem',result.price.packagingCents],['Outros',result.price.otherCents],['Taxa fixa alocada',result.price.fixedFeeCents]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{moduleMoney(Number(value))}</dd></div>)}</dl><p>Preço = custo ÷ (1 − margem − taxas − impostos), com adicional de urgência quando escolhido. Margem sobre venda difere de acréscimo sobre custo. Evite incluir energia duas vezes na hora de máquina.</p></details></>}
    <label>Preço final por unidade (R$)<input type="number" min="0" step="0.01" placeholder={result.price ? (result.price.suggestedCents / 100).toFixed(2) : ''} value={final} onChange={e => setFinal(e.target.value)} /></label>
    {result.price && (final === '' || Number.isFinite(Number(final)) && Number(final)>=0) && (()=>{const sale=final===''?result.price.suggestedCents:Math.round(Number(final)*100);const profit=printProfit(costs,sale);return <p aria-label="Resultado estimado">{profit.profitCents<0&&<strong className="print-loss-warning" role="status">Este preço fica abaixo dos custos informados. Revise antes de enviar ao cliente. </strong>}Taxas e impostos estimados: {moduleMoney(profit.feesCents)} · Resultado estimado por unidade: <strong>{moduleMoney(profit.profitCents)}</strong>{profit.marginBps!==null&&` (${(profit.marginBps/100).toLocaleString('pt-BR',{maximumFractionDigits:2})}% da venda)`}. Depende dos custos informados; não comprova lucro real.</p>;})()}
    {onSaveDefaults&&detailed&&<><button type="button" className="button" disabled={!result.price||saving} onClick={async()=>{setSaving(true);setSaved('');try{if(await onSaveDefaults(costs))setSaved('Padrões salvos nesta loja para os próximos orçamentos.');}finally{setSaving(false);}}}>Salvar padrões de custo da loja</button>{saved&&<p role="status">{saved}</p>}</>}
    <button type="button" className="button button-primary" disabled={!result.price || (final !== '' && (!Number.isFinite(Number(final)) || Number(final) < 0))}
      onClick={() => result.price && onApply(costs, final === '' ? result.price.suggestedCents : Math.round(Number(final) * 100), urgent)}>Usar no orçamento</button>
  </section>;
}

import '../../discovery/catalog-discovery.css';
import { InfoHint } from '../../components/ui/InfoHint';
import { useMemo, useState } from 'react';
import PrintImportPanel from './PrintImportPanel';
import {inventoryCostPerGram,missingQuoteInputs,spoolCostPerGram} from '../../printing/quotePreparation';
import type {InventoryItem} from '../../types';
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
export default function PrintCalculator({ urgencyBps, onApply, initialCosts, onSaveDefaults, extended=false, items=[], allowImport=false, initialUnknown=[], applyLabel="Usar no orçamento" }: { applyLabel?:string; initialUnknown?:string[]; items?: InventoryItem[]; allowImport?:boolean; urgencyBps: number; initialCosts?: Partial<PrintCosts>; extended?:boolean; onSaveDefaults?: (costs: PrintCosts) => Promise<boolean>; onApply: (costs: PrintCosts, finalCents: number, urgent: boolean) => void }) {
  const [costs, setCosts] = useState({...defaultPrintCosts,...initialCosts});
  const [known,setKnown]=useState(new Set(initialCosts?['grams','hours','cents_per_gram'].filter(k=>!initialUnknown.includes(k)&&Number.isFinite(initialCosts[k as keyof PrintCosts])):[]));
  const [sources,setSources]=useState<Record<string,string>>(()=>Object.fromEntries(fields.map(({key})=>[key,initialCosts&&Object.hasOwn(initialCosts,key)&&!initialUnknown.includes(key)?'Referência do orçamento / padrão da loja':['grams','hours','cents_per_gram'].includes(key)?'Não informado':'Exemplo inicial — revise antes de usar'])));
  const [reviewed,setReviewed]=useState(false),[units,setUnits]=useState(1),[rollPrice,setRollPrice]=useState(''),[rollGrams,setRollGrams]=useState('1000'),[inputError,setInputError]=useState('');
  const [imported,setImported]=useState<{grams:number|null;hours:number|null;label:string}>();
  const change=(key:keyof PrintCosts,value:number,source='Informado pelo lojista')=>{setCosts(c=>({...c,[key]:value}));setKnown(k=>new Set(k).add(key));setSources(s=>({...s,[key]:source}));setReviewed(false);setFinal('');setSaved('');};
  const missing=missingQuoteInputs(costs,known);
  const applyImport=(grams:number|null,hours:number|null,count:number,label:string)=>{setCosts(c=>({...c,grams:(grams??0)/count,hours:(hours??0)/count}));setKnown(k=>{const next=new Set(k);for(const [key,value] of [['grams',grams],['hours',hours]] as const){if(value===null)next.delete(key);else next.add(key);}return next;});setSources(s=>({...s,grams:grams===null?'Ausente no arquivo':label,hours:hours===null?'Ausente no arquivo':label}));setReviewed(false);setFinal('');};
  const [detailed,setDetailed]=useState(false);
  const [saved,setSaved]=useState('');
  const [saving,setSaving]=useState(false);
  const [urgent, setUrgent] = useState(false);
  const [final, setFinal] = useState('');
  const finalCents=final===''?null:Math.round(Number(final)*100);
  const validFinal=finalCents===null||Number.isSafeInteger(finalCents)&&finalCents>=0&&finalCents<=100_000_000;
  const result = useMemo(() => {
    try { return { price: missing.length?null:calculatePrintPrice(costs, urgent ? urgencyBps : 0), error: '' }; }
    catch (error) { return { price: null, error: (error as Error).message }; }
  }, [costs, urgent, urgencyBps, missing.join()]);
  const chosenCents=finalCents??result.price?.suggestedCents;
  const validChosen=chosenCents!==undefined&&Number.isSafeInteger(chosenCents)&&chosenCents>=0&&chosenCents<=100_000_000;
  return <section className="module-card"><h2>Calculadora de impressão 3D</h2><InfoHint label="Sobre Calculadora de impressão 3D">Custos por unidade. Margem sobre o preço de venda. A urgência depende de aceite da loja.</InfoHint>
    <p>Estimativa aproximada por peça. Inclua suportes e purga no peso. Revise antes de usar.</p>
    {allowImport&&<details className="print-cost-group"><summary>1. Preencher pelo arquivo do projeto</summary><label>Peças produzidas na mesa<input type="number" min="1" max="100000" value={units} onChange={e=>{const n=Number(e.target.value);setUnits(n);if(imported&&Number.isInteger(n)&&n>0&&n<=100000)applyImport(imported.grams,imported.hours,n,imported.label);else setReviewed(false);}}/></label><PrintImportPanel onApply={(_,source)=>{if(!Number.isInteger(units)||units<1||units>100000){setInputError('Informe a quantidade de peças da mesa.');return;}const next={grams:source.estimated_grams??null,hours:source.estimated_hours??null,label:source.filename+' · mesa '+source.plate+' · estimativa do fatiador'};setImported(next);applyImport(next.grams,next.hours,units,next.label);setInputError('');}}/><p>Os totais da mesa são divididos pela quantidade acima. Trocar a quantidade refaz o rateio.</p></details>}
    <details className="print-cost-group"><summary>2. Calcular o custo pelo rolo ou estoque</summary>{items.length>0&&<label>Usar custo médio de um filamento<select defaultValue="" onChange={e=>{const item=items.find(i=>i.id===e.target.value);if(item){const value=inventoryCostPerGram(item);if(value!==null)change('cents_per_gram',value,'Estoque: '+item.name+' · custo médio registrado');}}}><option value="">Selecione o material</option>{items.filter(i=>i.active&&inventoryCostPerGram(i)!==null).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}<div className="module-grid"><label>Preço pago no rolo (R$)<input type="number" min="0" step=".01" value={rollPrice} onChange={e=>setRollPrice(e.target.value)}/></label><label>Peso líquido do filamento no rolo (g)<input type="number" min=".001" step="any" value={rollGrams} onChange={e=>setRollGrams(e.target.value)}/></label></div><button type="button" className="button" disabled={rollPrice===''} onClick={()=>{try{change('cents_per_gram',spoolCostPerGram(Number(rollPrice),Number(rollGrams)),'Preço do rolo informado ÷ peso líquido');setInputError('');}catch(e){setInputError((e as Error).message);}}}>Usar custo deste rolo</button><p>Em projetos com várias cores, informe o custo médio ponderado ou confira o custo de cada material na preparação do lote.</p></details>{inputError&&<p role="alert">{inputError}</p>}
    <dl className="print-cost-breakdown" aria-label="Origem dos dados">{[['grams','Peso'],['hours','Tempo'],['cents_per_gram','Filamento']].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{sources[key]}</dd></div>)}</dl>
    <details><summary>Ver origem dos demais custos</summary><dl className="print-cost-breakdown">{fields.filter(f=>!['grams','hours','cents_per_gram'].includes(f.key)).map(f=><div key={f.key}><dt>{f.label}</dt><dd>{sources[f.key]}</dd></div>)}</dl></details>
    {missing.length>0&&<p role="status" className="print-alert">Dados insuficientes: {missing.join(', ')}. Importe um arquivo fatiado ou informe os dados revisados.</p>}
    <div role="group" aria-label="Modo da calculadora" className="print-calculator-modes"><button type="button" className="button" aria-pressed={!detailed} onClick={()=>setDetailed(false)}>Cálculo básico</button><button type="button" className="button" aria-pressed={detailed} onClick={()=>setDetailed(true)}>Detalhar custos</button></div>
    <p role="note">{detailed?'Revise energia, máquina, trabalho, acabamento e demais custos da sua operação. Rateie os custos do pedido pela quantidade.':'Inclui os demais padrões de custo atuais. Detalhe os custos para estimar melhor sua margem. Valores iniciais são exemplos.'}</p>
    {(detailed?groups:[{title:'Estimativa rápida',keys:['grams','cents_per_gram','hours','margin_bps']}]).map(group => { const visible = fields.filter(f => group.keys.includes(f.key) && (extended || !extraFields.has(f.key)) && (detailed || ['grams','cents_per_gram','hours','margin_bps'].includes(f.key))); return visible.length ? <fieldset className="print-cost-group" key={group.title}><legend>{detailed?group.title:group.title.replace(/^\d+\.\s*/,'')}</legend><div className="module-grid">{visible.map(({key,label,factor=1})=><label key={key}>{label}<input type="number" min="0" step="0.01" value={['grams','hours','cents_per_gram'].includes(key)&&!known.has(key)?'':(costs[key]??0)/factor} onChange={e=>{change(key,Number(e.target.value)*factor);if(e.target.value==='')setKnown(k=>{const n=new Set(k);n.delete(key);return n;});}}/></label>)}</div></fieldset> : null; })}
    <label className="module-check"><input type="checkbox" checked={urgent} onChange={e => {setUrgent(e.target.checked);setReviewed(false);}} />Urgência ({urgencyBps / 100}%)</label>
    {result.error && <p role="alert">{result.error}</p>}
    {result.price && <><p>Custo: <strong>{moduleMoney(result.price.baseCents)}</strong> · Preço sugerido por unidade: <strong>{moduleMoney(result.price.suggestedCents)}</strong></p><details><summary>Composição do custo e do preço</summary><dl className="print-cost-breakdown">{[['Filamento',result.price.filamentCents],['Energia',result.price.energyCents],['Máquina: depreciação e manutenção',result.price.machineCents],['Perdas adicionais',result.price.lossCents],['Mão de obra',costs.labor_cents],['Acabamento',costs.finishing_cents],['Embalagem',result.price.packagingCents],['Outros',result.price.otherCents],['Taxa fixa alocada',result.price.fixedFeeCents]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{moduleMoney(Number(value))}</dd></div>)}</dl><p>Preço = custo ÷ (1 − margem − taxas − impostos), com adicional de urgência quando escolhido. Margem sobre venda difere de acréscimo sobre custo. Evite incluir energia duas vezes na hora de máquina.</p></details></>}
    <label>Preço final por unidade (R$)<input type="number" min="0" step="0.01" placeholder={result.price ? (result.price.suggestedCents / 100).toFixed(2) : ''} value={final} onChange={e => {setFinal(e.target.value);setReviewed(false);}} /></label>
    {!validFinal&&<p role="alert">Informe um preço final entre R$ 0 e R$ 1.000.000.</p>}
    {result.price && validFinal && (()=>{const sale=final===''?result.price.suggestedCents:finalCents!;const profit=printProfit(costs,sale);return <p aria-label="Resultado estimado">{profit.profitCents<0&&<strong className="print-loss-warning" role="status">Este preço fica abaixo dos custos informados. Revise antes de enviar ao cliente. </strong>}Taxas e impostos estimados: {moduleMoney(profit.feesCents)} · Resultado estimado por unidade: <strong>{moduleMoney(profit.profitCents)}</strong>{profit.marginBps!==null&&` (${(profit.marginBps/100).toLocaleString('pt-BR',{maximumFractionDigits:2})}% da venda)`}. Depende dos custos informados; não comprova lucro real.</p>;})()}
    {onSaveDefaults&&detailed&&<><button type="button" className="button" disabled={!result.price||saving} onClick={async()=>{setSaving(true);setSaved('');try{if(await onSaveDefaults(costs))setSaved('Padrões salvos nesta loja para os próximos orçamentos.');}catch(e){setInputError((e as Error).message);}finally{setSaving(false);}}}>Salvar padrões de custo da loja</button>{saved&&<p role="status">{saved}</p>}</>}
    <label className="module-check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>Conferi peso, tempo, fontes e todos os custos desta estimativa.</label>
    <button type="button" className="button button-primary" disabled={!result.price || !validChosen || !reviewed || (imported&&(!Number.isInteger(units)||units<1||units>100000)) || !validFinal}
      onClick={() => reviewed && validChosen && validFinal && !missing.length && result.price && onApply(costs, final === '' ? result.price.suggestedCents : finalCents!, urgent)}>{applyLabel}</button>
  </section>;
}



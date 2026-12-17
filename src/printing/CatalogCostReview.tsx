import { useRef, useState } from 'react';
import { calculateAllocatedPrintPrice } from '../modules/calculator';
import { importPrintFile, MissingSliceInfoError } from '../modules/printImport';
import type { Product } from '../types';
import { currency } from '../utils/format';
import { createId } from '../utils/id';
import PrintingDialog from './PrintingDialog';
import { productProjectsApi, type ProductCostInput } from './productProjects';

type Finding = { product: Product; message: string; proposal?: { calculation: ProductCostInput; price: number; revisionId: string; requestId: string } };
const priceOf = (product: Product) => Math.round(product.price * 100);

async function inspect(product: Product): Promise<Finding> {
  const [files, revisions] = await Promise.all([
    productProjectsApi.files(product.storeId, product.id),
    productProjectsApi.revisions(product.storeId, product.id),
  ]);
  const latest = revisions[0];
  const file = files[0];
  if (files.length !== 1 || !file || !/\.(3mf|gcode)$/i.test(file.filename)) {
    return { product, message: 'Escolha um arquivo fatiado no projeto para revisar.' };
  }
  if (!latest || latest.quantity !== 1 || latest.cycles !== 1) {
    return { product, message: 'Confira custos, quantidade de peças e ciclos no projeto.' };
  }
  let data;
  try { data = await importPrintFile(await productProjectsApi.getFile(file)); }
  catch (error) {
    if (error instanceof MissingSliceInfoError) return { product, message: 'O 3MF não contém totais de fatiamento.' };
    throw error;
  }
  const plate = data.plates[0];
  if (data.plates.length !== 1 || !plate || !plate.grams || !plate.hours ||
      new Set(plate.filaments.map(filament => filament.type.trim().toLowerCase())).size > 1) {
    return { product, message: 'Confira mesa, peso, tempo e materiais no projeto.' };
  }
  const { grams, hours } = plate;
  if (latest.inputs.grams === grams && latest.inputs.hours === hours) {
    return { product, message: 'Peso e tempo salvos coincidem com o arquivo.' };
  }
  const calculation = { inputs: { ...latest.inputs, grams, hours }, basis: { ...latest.basis, grams: 'batch' as const, hours: 'batch' as const },
    quantity: latest.quantity, cycles: latest.cycles, urgency_bps: latest.urgency_bps };
  const price = calculateAllocatedPrintPrice(calculation.inputs, calculation.quantity, calculation.basis, calculation.cycles, calculation.urgency_bps).suggestedCents;
  const message = `${file.filename} · ${latest.inputs.grams} → ${grams} g · ${latest.inputs.hours} → ${hours} h`;
  if (product.promotionalPrice != null && price < Math.round(product.promotionalPrice * 100)) {
    return { product, message: `${message}. Revise também o preço promocional.` };
  }
  return { product, message, proposal: { calculation, price, revisionId: latest.id, requestId: createId() } };
}

export default function CatalogCostReview({ products, close, saved }: {
  products: Product[]; close: () => void; saved: () => Promise<void>;
}) {
  const [findings,setFindings]=useState<Finding[]>([]);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function scan() {
    if (lock.current) return;
    lock.current=true;
    setBusy(true);
    setFindings([]);
    try {
      for (const product of products) {
        const finding = await inspect(product).catch(() => ({ product, message: 'Não foi possível validar este arquivo e seu histórico.' }));
        setFindings(current=>[...current,finding]);
      }
    } finally { lock.current=false; setBusy(false); }
  }
  async function apply(finding: Finding) {
    const {product,proposal}=finding;
    if (!proposal||lock.current) return;
    lock.current=true;
    setBusy(true);
    let message: string;
    try {
      const [latest] = await productProjectsApi.revisions(product.storeId,product.id);
      if (latest?.id !== proposal.revisionId && latest?.id !== proposal.requestId) {
        throw new Error('O histórico deste produto mudou. Analise novamente.');
      }
      const result=await productProjectsApi.saveCost(product.storeId,product.id,proposal.calculation,proposal.price,priceOf(product),true,proposal.requestId);
      message=`Revisão registrada. Preço atualizado para ${currency.format(result.price_cents/100)}.`;
    } catch (error) {
      setFindings(current=>current.map(item=>item===finding?{...item,message:error instanceof Error ? error.message : 'Falha ao salvar a revisão.'}:item));
      return;
    } finally { lock.current=false; setBusy(false); }
    setFindings(current=>current.map(item=>item===finding?{product,message}:item));
    void saved().catch(()=>{});
  }
  return <PrintingDialog title="Revisar custos dos projetos salvos" busy={busy} close={close}>
    <p>A análise compara o último custo com o arquivo. Confira se a mesa produz uma unidade vendável e se a tarifa salva corresponde aos filamentos do perfil.</p>
    <button type="button" className="primary-button" disabled={busy||!products.length} onClick={()=>void scan()}>Analisar arquivos do catálogo</button>
    {busy&&<p role="status">Processando revisão…</p>}
    {findings.map(finding=><article className="print-cost-group" key={finding.product.id}>
      <strong>{finding.product.name}</strong><p>{finding.message}</p>
      {finding.proposal&&<><p>{currency.format(finding.product.price)} → {currency.format(finding.proposal.price/100)}</p>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>void apply(finding)}>Salvar revisão e preço sugerido</button></>}
    </article>)}
  </PrintingDialog>;
}

import type { PrintJob } from '../printing3d';
import type { InventoryItem } from '../../types';
import { planPrintMaterials } from '../printPlanning';

export default function PrintMaterialPlanning({ jobs, items }: { jobs: PrintJob[]; items: InventoryItem[] }) {
  const { materials, unresolved } = planPrintMaterials(jobs, items);
  const number = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return <section className="module-card" aria-label="Materiais para a fila"><h2>Filamento para os próximos trabalhos</h2>
    <p>Compare o saldo com a soma de todos os lotes aguardando ou em impressão. Este planejamento não reserva nem debita material.</p>
    {unresolved > 0 && <p role="status" className="print-alert">Há {unresolved} previsões sem material associado ou com unidade incompatível. Complete a preparação para conferir a demanda total.</p>}
    <div className="print-material-grid">{materials.map(({ item, required, missing, remaining, jobs, invalid }) => <article className={`print-material-demand${missing > 0 || invalid ? ' print-demand-short' : ''}`} key={item.id}>
      <h3>{item.name}</h3><span>{jobs} {jobs === 1 ? 'trabalho' : 'trabalhos'}</span>
      <dl><div><dt>Saldo atual</dt><dd>{number(item.currentQuantity)} {item.unit}</dd></div><div><dt>Previsto na fila</dt><dd>{number(required)} {item.unit}{invalid && ' + previsão incompleta'}</dd></div><div><dt>{missing > 0 ? 'Falta comprar / conferir' : 'Saldo após a fila'}</dt><dd>{number(missing > 0 ? missing : remaining)} {item.unit}</dd></div></dl>
      <p>{invalid ? 'Confira a unidade antes de comprar.' : missing > 0 ? 'Reponha ou ajuste a fila antes de iniciar todos os lotes.' : 'Saldo suficiente para as previsões informadas.'}</p>
    </article>)}</div>{!materials.length && <p>Prepare os materiais dos trabalhos para visualizar a necessidade de reposição.</p>}
  </section>;
}

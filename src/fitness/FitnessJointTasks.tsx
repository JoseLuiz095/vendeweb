import { useEffect, useRef, useState } from 'react';
import { fitnessJointApi, isMissingFitnessRpcError, type JointDelivery } from '../services/fitnessJointApi';

export function FitnessJointTasks({ store, order, token, nutrition = false, showEmpty = false }: { store: string; order?: string; token?: string; nutrition?: boolean; showEmpty?: boolean }) {
  const scope = useRef('');
  scope.current = store + ':' + (order || '') + ':' + (token || '');
  const [rows, setRows] = useState<JointDelivery[]>([]);
  const [sources, setSources] = useState<Record<string, { id: string; title: string; kind: 'plan' | 'original' }[]>>({});
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setRows([]);
    setSources({});
    setUnavailable(false);
    setError('');
    setNotice('');
    void fitnessJointApi.tasks(store, order, token)
      .then(async tasks => {
        if (!Array.isArray(tasks)) throw new Error('Resposta das entregas inválida.');
        const entries = nutrition
          ? await Promise.all(tasks.filter(t => t.purpose === 'nutrition' && t.can_deliver).map(async t => [t.order_id, await fitnessJointApi.sources(store, t.order_id)] as const))
          : [];
        if (live) {
          setRows(tasks);
          setSources(Object.fromEntries(entries));
        }
      })
      .catch(e => {
        if (!live) return;
        if (isMissingFitnessRpcError(e)) setUnavailable(true);
        else setError(e instanceof Error ? e.message : 'Não foi possível consultar as entregas conjuntas.');
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [store, order, token, nutrition, revision]);

  const visibleRows=nutrition?rows.filter(t=>t.purpose==='nutrition'):rows;
  if (!showEmpty&&(unavailable||!loading&&!error&&!visibleRows.length)) return null;

  return <section className="fo-panel fo-stack" aria-label="Entregas do acompanhamento conjunto">
    <h3>{nutrition?'Planos para entregar':'Entregas de treinamento e Nutrição'}</h3>
    <p>Uma contratação, etapas próprias. Recebimento e autorização profissional continuam separados.</p>
    {loading ? <p role="status">Consultando etapas…</p>
      : error ? <p role="alert">{error} <button type="button" onClick={() => setRevision(v => v + 1)}>Tentar novamente</button></p>
      : unavailable ? <p>A fila de entregas não está disponível nesta loja.</p>
      : !visibleRows.length ? <p>Nenhuma entrega encontrada para este perfil.</p>
      : visibleRows.map(t => <article className="fitness-next-task" key={t.id}>
        <h4>{t.purpose === 'training' ? 'Treinamento' : 'Nutrição'} · {t.professional_name}</h4>
        <p>{!order && `${t.student_name} · `}{t.offer_name}</p>
        <p>{t.status === 'delivered' ? 'Etapa entregue' : t.status === 'cancelled' ? 'Etapa cancelada' : t.payment_state !== 'paid' ? 'Aguarda recebimento confirmado' : 'Aguarda revisão e entrega profissional'}</p>
        {nutrition && t.can_deliver && <form onSubmit={e => {
          e.preventDefault();
          if (busy) return;
          const f = new FormData(e.currentTarget);
          const plan = String(f.get('plan') || '');
          const started = scope.current;
          setBusy(true);
          setError('');
          void fitnessJointApi.deliverNutrition(store, t.order_id, plan, f.get('reviewed') === 'on')
            .then(() => {
              if (scope.current !== started) return;
              setNotice('Entrega nutricional vinculada ao conteúdo revisado. O original e o aceite aplicável são preservados.');
              setRevision(v => v + 1);
            })
            .catch(e => {
              if (scope.current === started) setError(e instanceof Error ? e.message : 'Não foi possível registrar a entrega nutricional.');
            })
            .finally(() => { if (scope.current === started) setBusy(false); });
        }}>
          <label>Plano aprovado ou original final de minha autoria para esta pessoa<select name="plan" required disabled={busy}><option value="">Selecione</option>{(sources[t.order_id] || []).map(p => <option value={p.id} key={p.id}>{p.title} · {p.kind === 'original' ? 'Original preservado' : 'Plano aprovado'}</option>)}</select></label>
          <label className="fitness-check"><input type="checkbox" name="reviewed" required disabled={busy}/>Revisei esta entrega para a pessoa e contratação indicadas.</label>
          <button className="primary-button" disabled={busy}>Registrar entrega nutricional revisada</button>
        </form>}
      </article>)}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

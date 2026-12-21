import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { officePaths } from './officeModel';
import { fitnessJointApi, isMissingFitnessRpcError, type ReviewFollowup } from '../services/fitnessJointApi';

export function FitnessReviewQueue({ store, token }: { store: string; token?: string }) {
  const scope = useRef('');
  scope.current = store + ':' + (token || '');
  const [items, setItems] = useState<ReviewFollowup[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setItems([]);
    setUnavailable(false);
    setError('');
    void fitnessJointApi.reviews(store, token)
      .then(rows => {
        if (!Array.isArray(rows)) throw new Error('Resposta de revisões inválida.');
        if (live) setItems(rows);
      })
      .catch(e => {
        if (!live) return;
        if (isMissingFitnessRpcError(e)) setUnavailable(true);
        else setError(e instanceof Error ? e.message : 'Não foi possível consultar as revisões.');
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [store, token, revision]);

  if (unavailable) return null;

  return <section className="fo-panel fo-stack" aria-label="Próximas revisões">
    <h3>{token ? 'Minhas próximas revisões' : 'Próximas revisões profissionais'}</h3>
    <p>Prazo de acompanhamento definido pelo profissional; não confirma um horário de consulta.</p>
    {loading ? <p role="status">Consultando revisões…</p>
      : error ? <p role="alert">{error} <button type="button" onClick={() => setRevision(v => v + 1)}>Tentar novamente</button></p>
      : !items.length ? <p>Nenhuma revisão pendente com as autorizações atuais.</p>
      : [...items].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)).map(i => <article className="fitness-next-task" key={i.id}>
        <h4>{i.title}</h4>
        {i.context_type==='assessment'&&<p>Avaliação a revisar</p>}
        <p>{i.student_name} · {i.professional_name}</p>
        <p>{new Date(i.due_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · Horário de Brasília · {new Date(i.due_at).getTime() < Date.now() ? 'Prazo vencido' : 'Próxima revisão'}</p>
        {!token && i.can_complete && i.client_id && <Link className="secondary-button" to={`${officePaths.people}?person=${encodeURIComponent(i.client_id)}`}>Abrir ficha do aluno</Link>}
        {i.can_complete && <button type="button" className="secondary-button" disabled={busy} onClick={() => {
          const started = scope.current;
          setBusy(true);
          void fitnessJointApi.complete(store, i.id)
            .then(() => { if (scope.current === started) setRevision(v => v + 1); })
            .catch(e => {
              if (scope.current !== started) return;
              if (isMissingFitnessRpcError(e)) setUnavailable(true);
              else setError(e instanceof Error ? e.message : 'Não foi possível concluir a revisão.');
            })
            .finally(() => { if (scope.current === started) setBusy(false); });
        }}>Concluir revisão realizada</button>}
      </article>)}
  </section>;
}

export function ScheduleAssessmentReview({ store, student, purpose, context, assignment=false }: { store: string; student: string; purpose: 'training' | 'nutrition'; context: string; assignment?:boolean }) {
  const scope = useRef('');
  scope.current = [store, student, purpose, context].join(':');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  return <form onSubmit={e => {
    e.preventDefault();
    if (busy) return;
    const due = String(new FormData(e.currentTarget).get('due') || '');
    if (!due) return;
    const started = scope.current;
    setBusy(true);
    setError('');
    setNotice('');
    const deadline=new Date(due).toISOString();
    const save=assignment
      ? fitnessJointApi.scheduleWorkoutContact(store, student, context, deadline)
      : fitnessJointApi.schedule(store, student, purpose, 'assessment', context, deadline);
    void save
      .then(() => { if (scope.current === started) setNotice('Próxima revisão registrada na fila de acompanhamentos existente.'); })
      .catch(e => {
        if (scope.current !== started) return;
        setError(isMissingFitnessRpcError(e)
          ? 'O agendamento de próximas revisões aguarda atualização do banco desta loja.'
          : (e instanceof Error ? e.message : 'Não foi possível agendar a revisão.'));
      })
      .finally(() => { if (scope.current === started) setBusy(false); });
  }}>
    <label>{assignment?'Prazo do próximo contato':'Prazo da próxima revisão'}<input type="datetime-local" name="due" required disabled={busy}/></label>
    <button className="secondary-button" disabled={busy}>{assignment?'Registrar próximo contato':'Vincular próxima revisão'}</button>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </form>;
}

import { useEffect, useRef, useState } from 'react';
import { restFetch } from '../lib/supabaseRest';
import type { PrintJob } from '../modules/printing3d';

type Day = { day: string; hours: number | null; used_hours: number; slots: { job_id: string; booked_hours: number }[] };

export default function PrintingCapacity({ store, jobs }: { store: string; jobs: PrintJob[] }) {
  const [day, setDay] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [hours, setHours] = useState('');
  const [job, setJob] = useState('');
  const [data, setData] = useState<Day>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const scope = useRef('');
  scope.current = store + ':' + day;

  const call = (action: string, extra: object = {}) =>
    restFetch<Day>('rpc/food_print_capacity_v1', {
      method: 'POST',
      body: { p_store: store, p_action: action, p_day: day, ...extra },
    });

  useEffect(() => {
    let live = true;
    setData(undefined);
    setError('');
    setNotice('');
    setJob('');
    void call('get')
      .then((value) => {
        if (live) {
          setData(value);
          setHours(value.hours == null ? '' : String(value.hours));
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [store, day, jobs]);

  const act = async (action: string, extra: object) => {
    if (busy) return;
    const key = scope.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await call(action, extra);
      if (scope.current === key) {
        setData(value);
        setNotice('Planejamento salvo. A data do cliente e o consumo continuam em seus fluxos próprios.');
      }
    } catch (e) {
      if (scope.current === key) setError((e as Error).message);
    } finally {
      if (scope.current === key) setBusy(false);
    }
  };

  const occupancyPct =
    data && data.hours != null && data.hours > 0 ? Math.min(100, Math.round((data.used_hours / data.hours) * 100)) : 0;

  return (
    <details className="p3-panel">
      <summary>
        <strong>Conferir capacidade e planejar o dia</strong>
      </summary>
      <p>
        Informe as horas de máquina disponíveis da oficina e encaixe os lotes existentes. É uma previsão para revisão, sem garantir prazo,
        alterar preço ou registrar consumo automaticamente.
      </p>
      <label>
        Dia da produção
        <input type="date" required value={day} disabled={busy} onChange={(e) => setDay(e.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act('set_capacity', { p_hours: Number(hours) });
        }}
      >
        <label>
          Horas de máquina disponíveis neste dia
          <input required type="number" min="0" max="2400" step=".01" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <button className="secondary-button" disabled={busy}>
          Salvar capacidade do dia
        </button>
      </form>
      {data && (
        <>
          <p>
            <strong>
              {data.hours == null
                ? 'Capacidade ainda não definida'
                : `${data.used_hours} h comprometidas de ${data.hours} h (${occupancyPct}%)`}
            </strong>
          </p>
          {data.hours != null && data.hours > 0 && (
            <div className="p3-meter" aria-label={`Ocupação da capacidade do dia: ${occupancyPct}%`}>
              <span className={occupancyPct >= 85 ? 'is-warn' : 'is-ok'} style={{ width: `${occupancyPct}%` }} />
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act('schedule', { p_job: job });
            }}
          >
            <label>
              Lote para encaixar
              <select required value={job} onChange={(e) => setJob(e.target.value)}>
                <option value="">Selecione</option>
                {jobs
                  .filter((j) => ['waiting', 'printing'].includes(j.status))
                  .map((j) => (
                    <option value={j.id} key={j.id}>
                      {j.description} · {j.plan.hours * (j.plan.time_basis === 'piece' ? j.quantity : 1)} h previstas
                    </option>
                  ))}
              </select>
            </label>
            <button className="primary-button" disabled={busy || !job || data.hours == null}>
              Reservar tempo previsto
            </button>
          </form>
          {data.slots.map((s) => (
            <article className="p3-task" key={s.job_id}>
              <div>
                <strong>{jobs.find((j) => j.id === s.job_id)?.description || 'Lote registrado'}</strong>
                <p>{s.booked_hours} h previstas</p>
              </div>
              {jobs.some((j) => j.id === s.job_id && ['waiting', 'printing'].includes(j.status)) && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void act('unschedule', { p_job: s.job_id })}
                >
                  Retirar deste dia
                </button>
              )}
            </article>
          ))}
        </>
      )}
    </details>
  );
}

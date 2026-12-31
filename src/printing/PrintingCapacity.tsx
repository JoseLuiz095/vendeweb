import { useEffect, useRef, useState } from 'react';
import { restFetch, SupabaseHttpError } from '../lib/supabaseRest';
import { hoursTotal, type PrintJob } from '../modules/printing3d';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

type Day = {
  day: string;
  hours: number | null;
  used_hours: number;
  printers?: { key: string; name: string; hours: number; used_hours: number }[];
  slots: { job_id: string; booked_hours: number; printer_key?: string | null }[];
};

// Falha de consulta não pode derrubar a fila nem sugerir capacidade inexistente.
function validateDay(value: Day, day: string, byPrinter: boolean): Day {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.day !== day || !Array.isArray(value.slots) ||
      value.slots.some(slot => !slot || typeof slot.job_id !== 'string' || !Number.isFinite(slot.booked_hours)) ||
      (value.hours !== null && !Number.isFinite(value.hours)) ||
      !Number.isFinite(value.used_hours) ||
      (byPrinter && (!Array.isArray(value.printers) || value.printers.some(machine =>
        !machine || typeof machine.key !== 'string' || typeof machine.name !== 'string' ||
        !Number.isFinite(machine.hours) || !Number.isFinite(machine.used_hours))))) {
    throw new Error('Não foi possível consultar a capacidade deste dia. Tente novamente.');
  }
  return byPrinter ? value : { ...value, printers: undefined };
}

export default function PrintingCapacity({ store, jobs }: { store: string; jobs: PrintJob[] }) {
  const [day, setDay] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [hours, setHours] = useState('');
  const [job, setJob] = useState('');
  const [printer, setPrinter] = useState('');
  const [printerName, setPrinterName] = useState('');
  const [printerHours, setPrinterHours] = useState('');
  const [data, setData] = useState<Day>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const scope = useRef('');
  scope.current = store + ':' + day;

  const isMissingV2 = (err: unknown) => err instanceof SupabaseHttpError && err.status === 404 && (err.code ?? err.details) === 'PGRST202';

  const call = (version: 'v1' | 'v2', action: string, extra: object = {}, ignoreV2Fallback = false) =>
    restFetch<Day>(`rpc/food_print_capacity_${version}`, {
      method: 'POST',
      body: { p_store: store, p_action: action, p_day: day, ...extra },
      ignoreDiagnostics: ignoreV2Fallback ? isMissingV2 : undefined,
    }).then(value => validateDay(value, day, version === 'v2'));

  useEffect(() => {
    let live = true;
    setData(undefined);
    setHours('');
    setError('');
    setNotice('');
    setJob('');
    setPrinter('');
    setPrinterName('');
    setPrinterHours('');
    if (!day) return;
    void call('v2', 'get', {}, true)
      .catch((error: unknown) => {
        if (live && isMissingV2(error)) return call('v1', 'get');
        throw error;
      })
      .then((value) => {
        if (live) {
          setData(value);
          setHours(value.hours == null ? '' : String(value.hours));
        }
      })
      .catch((e) => {
        if (!live) return;
        setError(e instanceof SupabaseHttpError && [401, 403].includes(e.status)
          ? 'Seu acesso não permite consultar a capacidade. Confira a conta e a loja selecionadas.'
          : 'Não foi possível consultar a capacidade deste dia. Tente novamente.');
      });
    return () => {
      live = false;
    };
  }, [store, day, jobs, attempt]);

  const act = async (action: string, extra: object) => {
    if (busy || !data || data.day !== day) return;
    const key = scope.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await call(data.printers ? 'v2' : 'v1', action, extra);
      if (scope.current === key) {
        setData(value);
        setNotice('Planejamento salvo.');
      }
    } catch (e) {
      if (scope.current === key) setError(e instanceof SupabaseHttpError && e.code === 'P0001'
        ? e.message : 'Não foi possível confirmar a gravação. Consulte o dia antes de tentar de novo.');
    } finally {
      setBusy(false);
    }
  };

  const occupancyPct =
    data && data.hours != null && data.hours > 0 ? Math.min(100, Math.round((data.used_hours / data.hours) * 100)) : 0;

  return (
    <SmoothCollapse className="p3-panel" variant="bare" title={<strong>Conferir capacidade e planejar o dia</strong>}>
      <p>
        Planeje os lotes sem alterar preço, prazo ou consumo.
      </p>
      <label>
        Dia da produção
        <input type="date" required value={day} disabled={busy} onChange={(e) => setDay(e.target.value)} />
      </label>
      {!day && <p role="status">Escolha o dia da produção.</p>}
      {day && !data && !error && <p role="status">Consultando capacidade…</p>}
      {error && <div role="alert"><p>{error}</p><button type="button" className="secondary-button" disabled={busy} onClick={()=>setAttempt(value=>value+1)}>Tentar consultar novamente</button></div>}
      {notice && <p role="status">{notice}</p>}
      {data && <>
          <div className="p3-task">
            <div>
              <strong>{data.hours == null ? 'Capacidade ainda não definida'
                : `${Math.round((data.hours - data.used_hours) * 100) / 100} h livres na oficina`}</strong>
              {data.hours != null && <p>{data.used_hours} h comprometidas de {data.hours} h ({occupancyPct}%)</p>}
              {!data.printers && <p>Planejamento pelo total da oficina. A divisão por impressora está indisponível.</p>}
            </div>
          </div>
          {data.hours != null && data.hours > 0 && (
            <div className="p3-meter" role="meter" aria-label="Ocupação da capacidade do dia" aria-valuenow={occupancyPct} aria-valuemin={0} aria-valuemax={100}>
              <span className={occupancyPct >= 85 ? 'is-warn' : 'is-ok'} style={{ width: `${occupancyPct}%` }} />
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act('set_capacity', { p_hours: Number(hours) });
            }}
          >
            <label>
              Horas de máquina disponíveis neste dia
              <input required type="number" min="0" max="2400" step=".01" disabled={busy} value={hours} onChange={(e) => setHours(e.target.value)} />
            </label>
            <button className="secondary-button" disabled={busy}>
              Salvar capacidade do dia
            </button>
          </form>
          {data.printers && data.hours != null && (
            <section aria-label="Impressoras deste dia">
              <h3>Impressoras deste dia</h3>
              <p>Defina as horas disponíveis por impressora. Informe 0 h se ela estiver parada.</p>
              <form onSubmit={(event) => {
                event.preventDefault();
                void act('set_printer', { p_printer: printerName.trim(), p_hours: Number(printerHours) });
              }}>
                <label>
                  Nome da impressora
                  <input required maxLength={80} value={printerName} onChange={event => setPrinterName(event.target.value)} />
                </label>
                <label>
                  Horas disponíveis na impressora
                  <input required type="number" min="0" max="24" step=".01" value={printerHours} onChange={event => setPrinterHours(event.target.value)} />
                </label>
                <button className="secondary-button" disabled={busy || !printerName.trim()}>Salvar horas da impressora</button>
              </form>
              {data.printers.map(machine => (
                <article className="p3-task" key={machine.key}>
                  <div>
                    <strong>{machine.name}</strong>
                    <p>{machine.used_hours} h reservadas de {machine.hours} h</p>
                  </div>
                  <button type="button" className="secondary-button" disabled={busy} onClick={() => {
                    setPrinterName(machine.name);
                    setPrinterHours(String(machine.hours));
                  }}>Editar horas de {machine.name}</button>
                </article>
              ))}
            </section>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act('schedule', { p_job: job, ...(data.printers && { p_printer: printer || null }) });
            }}
          >
            <label>
              Lote para encaixar
              <select required value={job} onChange={(event) => {
                setJob(event.target.value);
                setPrinter(data.slots.find(slot => slot.job_id === event.target.value)?.printer_key || '');
              }}>
                <option value="">Selecione</option>
                {jobs
                  .filter((j) => ['waiting', 'printing'].includes(j.status))
                  .map((j) => (
                    <option value={j.id} key={j.id}>
                      {j.description} · {hoursTotal(j.plan, j.quantity)} h previstas
                    </option>
                  ))}
              </select>
            </label>
            {Boolean(data.printers?.length) && (
              <label>
                Impressora para o lote
                <select value={printer} onChange={event => setPrinter(event.target.value)}>
                  <option value="">Sem impressora definida</option>
                  {data.printers?.map(machine => <option key={machine.key} value={machine.key}>
                    {machine.name} · {Math.round((machine.hours - machine.used_hours) * 100) / 100} h livres
                  </option>)}
                </select>
              </label>
            )}
            <button className="primary-button" disabled={busy || !job || data.hours == null}>
              Reservar tempo previsto
            </button>
          </form>
          {data.slots.map((s) => (
            <article className="p3-task" key={s.job_id}>
              <div>
                <strong>{jobs.find((j) => j.id === s.job_id)?.description || 'Lote registrado'}</strong>
                <p>{s.booked_hours} h previstas{data.printers && ` · ${data.printers.find(machine => machine.key === s.printer_key)?.name || 'Sem impressora definida'}`}</p>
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
      </>}
    </SmoothCollapse>
  );
}

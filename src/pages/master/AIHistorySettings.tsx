import { useEffect, useState } from 'react';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { getSupabaseClient } from '../../lib/supabase';
import { BUSINESS_SEGMENTS } from '../../segments/businessSegments';
import { platformApi } from '../../services/platformApi';
import type { Plan } from '../../types';
import { currency } from '../../utils/format';

type Stats = {
  retention_days: number;
  conversations: number;
  messages: number;
  expired_conversations: number;
  storage_bytes: number;
  recent_text_bytes: number;
};

const size = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(2)} MB`;

const planMonthlyPromptBudget = (code: string) => {
  switch (code) {
    case 'DEMO': return '50 consultas / mês (teste)';
    case 'ESSENTIAL': return '150 consultas / mês';
    case 'STARTER': return '500 consultas / mês';
    case 'PROFESSIONAL': return '2.000 consultas / mês';
    default: return 'Sob contrato';
  }
};

export default function AIHistorySettings() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [days, setDays] = useState('30');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(next?: number) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const [{ data, error: failure }, planRows] = await Promise.all([
        getSupabaseClient().rpc('food_ai_history_admin', { p_retention_days: next ?? null }),
        platformApi.listPlans().catch(() => []),
      ]);
      if (failure || !data || !Number.isFinite(Number(data.retention_days))) throw failure;
      const value = data as Stats;
      setStats(value);
      setPlans(planRows);
      setDays(String(value.retention_days));
      if (next !== undefined) setNotice('Prazo atualizado. As conversas vencidas serão removidas pela limpeza diária.');
    } catch {
      setError('Não foi possível carregar ou salvar o controle de histórico. Confira a disponibilidade do recurso e a sessão do Admin Master.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const candidate = Number(days);
  const valid = Number.isInteger(candidate) && candidate >= 7 && candidate <= 365;

  async function save() {
    if (!stats || !valid || busy) return;
    if (candidate < stats.retention_days && !window.confirm(`Reduzir para ${candidate} dias? Conversas sem atividade há mais tempo poderão ser excluídas na próxima limpeza diária.`)) return;
    await load(candidate);
  }

  return <>
    <div className="admin-page-title">
      <div>
        <span className="eyebrow">PLATAFORMA</span>
        <h1>Central de IA</h1>
        <p>Retenção de conversas, governança comercial por plano e assistentes especializados por ramo</p>
      </div>
    </div>

    <section className="admin-card">
      <h2>Histórico da Central de IA</h2>
      <p>O texto é guardado por loja e usuário. O prazo começa na última mensagem de cada conversa; ao vencer, ela e suas mensagens são excluídas na limpeza diária. Anexos não são armazenados.</p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {stats && <>
        <div className="ops-kpi-strip">
          <article className="ops-kpi-card is-info"><span>Uso atual no banco</span><strong>{size(Number(stats.storage_bytes))}</strong><small>tabelas e índices</small></article>
          <article className="ops-kpi-card is-neutral"><span>Conversas</span><strong>{stats.conversations}</strong></article>
          <article className="ops-kpi-card is-neutral"><span>Mensagens</span><strong>{stats.messages}</strong></article>
          <article className={`ops-kpi-card ${stats.expired_conversations > 0 ? 'is-warn' : 'is-ok'}`}><span>Aguardando limpeza</span><strong>{stats.expired_conversations}</strong></article>
        </div>
        <div className="form-grid">
          <label>Guardar conversas por (dias)
            <input type="number" min={7} max={365} value={days} onChange={event => setDays(event.target.value)} disabled={busy} />
            <small>De 7 a 365 dias. Prazo atual: {stats.retention_days} dias.</small>
          </label>
        </div>
        <p><strong>Estimativa para {valid ? candidate : '—'} dias:</strong> {valid ? size(Math.round(Number(stats.recent_text_bytes) * candidate / 30)) : 'informe um prazo válido'} de texto, calculada pelo volume dos últimos 30 dias. O uso real inclui índices, variações de atividade e backups; isto não é preço nem limite contratado.</p>
        <button className="primary-button" type="button" onClick={() => void save()} disabled={busy || !valid || candidate === stats.retention_days}>Salvar prazo</button>
      </>}
      {!stats && !error && <p role="status">Carregando histórico…</p>}
    </section>

    <SmoothCollapse className="admin-card ops-disclosure" variant="card" title={`Governança comercial e limites de referência por plano (${plans.length} plano(s))`}>
      <p>Referência de operação comercial da IA por plano com isolamento estrito por loja e bloqueio automático de dados pessoais (PII).</p>
      {plans.length ? (
        <div className="ops-table-responsive">
          <table className="master-indicators-table">
            <thead>
              <tr>
                <th scope="col">Plano</th>
                <th scope="col">Mensalidade</th>
                <th scope="col">Cota de referência</th>
                <th scope="col">Proteção de dados</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => (
                <tr key={plan.id}>
                  <th scope="row">{plan.name}</th>
                  <td>{plan.code === 'DEMO' ? 'Grátis' : currency.format(plan.monthlyPrice || 0)}</td>
                  <td>{planMonthlyPromptBudget(plan.code)}</td>
                  <td><span className="ops-pill is-ok">Isolada · anti-PII ativo</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="analytics-empty">Planos não carregados nesta consulta.</p>}
    </SmoothCollapse>

    <SmoothCollapse className="admin-card ops-disclosure" variant="card" title={`Assistentes especializados por ramo (${BUSINESS_SEGMENTS.length} segmentos)`}>
      <p>Cada loja recebe sugestões e contexto alinhados ao seu segmento principal sem expor dados de outros estabelecimentos.</p>
      <div className="ops-table-responsive">
        <table className="master-indicators-table">
          <thead>
            <tr>
              <th scope="col">Ramo</th>
              <th scope="col">Foco operacional</th>
              <th scope="col">Painel</th>
            </tr>
          </thead>
          <tbody>
            {BUSINESS_SEGMENTS.map((segment) => (
              <tr key={segment.id}>
                <th scope="row">{segment.label}</th>
                <td>{segment.description}</td>
                <td>{segment.adminTitle}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SmoothCollapse>
  </>;
}

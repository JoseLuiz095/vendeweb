import { BellRing, CheckCircle2, MessageCircle, Save, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import { useCommercialSuite } from '../../services/commercialSuiteStore';
import {
  applyAutomationOverrides,
  automationRulesToOverrides,
  DEFAULT_AUTOMATION_RULES,
  evaluateStoreAutomations,
  loadStoreAutomationRules,
  saveStoreAutomationRules,
  type AutomationRuleConfig,
  type AutomationRuleId,
} from '../../utils/automationRules';

const whatsappHref = (phone: string, text: string) => {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return '';
  const target = (digits.length === 10 || digits.length === 11) && !digits.startsWith('55') ? `55${digits}` : digits;
  return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
};

export default function Automations() {
  const { settings } = useStore();
  return <StoreAutomations key={settings.id} />;
}

function StoreAutomations() {
  const { settings, orders, products } = useStore();
  const { showToast } = useToast();
  const [suite, updateSuite] = useCommercialSuite(settings.id);
  const serverOverrides = suite.automationRules;
  const hasServerRules = Object.keys(serverOverrides || {}).length > 0;
  const [rules, setRules] = useState<AutomationRuleConfig[]>(() => loadStoreAutomationRules(settings.id));
  const [filterRule, setFilterRule] = useState<AutomationRuleId | 'all'>('all');

  useEffect(() => {
    // O servidor é a fonte de verdade; o localStorage só vale enquanto nada foi salvo na nuvem.
    setRules(hasServerRules ? applyAutomationOverrides(serverOverrides) : loadStoreAutomationRules(settings.id));
  }, [settings.id, hasServerRules, serverOverrides]);

  const alerts = useMemo(
    () => evaluateStoreAutomations({ rules, orders, products, suite }),
    [rules, orders, products, suite],
  );
  const visibleAlerts = useMemo(
    () => filterRule === 'all' ? alerts : alerts.filter((item) => item.ruleId === filterRule),
    [alerts, filterRule],
  );

  const enabledCount = useMemo(() => rules.filter((r) => r.enabled).length, [rules]);
  const paymentAlertsCount = useMemo(() => alerts.filter((a) => a.ruleId === 'payment_reminder').length, [alerts]);
  const stockAlertsCount = useMemo(() => alerts.filter((a) => a.ruleId === 'low_stock').length, [alerts]);

  const updateRule = (id: AutomationRuleId, patch: Partial<AutomationRuleConfig>) => {
    setRules((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const save = () => {
    saveStoreAutomationRules(settings.id, rules);
    updateSuite((cur) => ({ ...cur, automationRules: automationRulesToOverrides(rules) }));
    showToast('Regras salvas neste aparelho. A sincronização com a loja ocorre em segundo plano.', 'success');
  };

  const resetDefaults = () => {
    const fresh = DEFAULT_AUTOMATION_RULES.map((item) => ({ ...item }));
    setRules(fresh);
    saveStoreAutomationRules(settings.id, fresh);
    updateSuite((cur) => ({ ...cur, automationRules: automationRulesToOverrides(fresh) }));
    showToast('Padrões restaurados.', 'info');
  };

  return (
    <div className="admin-page-content">
      <div className="admin-page-title">
        <div>
          <span className="eyebrow">AUTOMAÇÃO OPERACIONAL</span>
          <h1>Automações e lembretes</h1>
          <p>Detecte pendências de pagamento, estoque baixo, atrasos, agendamentos, inativos e pós-venda em segundos.</p>
        </div>
        <div className="ops-toolbar">
          <button type="button" className="secondary-button" onClick={resetDefaults}>Restaurar padrões</button>
          <button type="button" className="primary-button" onClick={save}><Save size={16} />Salvar regras</button>
        </div>
      </div>

      <div className="ops-kpi-strip">
        <article className={`ops-kpi-card ${alerts.length > 0 ? 'is-warn' : 'is-ok'}`}>
          <span>Alertas de hoje</span><strong>{alerts.length}</strong>
        </article>
        <article className="ops-kpi-card is-info">
          <span>Regras ativas</span><strong>{enabledCount}/{rules.length}</strong>
        </article>
        <article className={`ops-kpi-card ${paymentAlertsCount > 0 ? 'is-warn' : 'is-ok'}`}>
          <span>Pagamentos pendentes</span><strong>{paymentAlertsCount}</strong>
        </article>
        <article className={`ops-kpi-card ${stockAlertsCount > 0 ? 'is-danger' : 'is-ok'}`}>
          <span>Estoque baixo</span><strong>{stockAlertsCount}</strong>
        </article>
      </div>

      <section className="admin-card" aria-labelledby="automations-alerts-title">
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">FILA ACIONÁVEL DE HOJE</span>
            <h2 id="automations-alerts-title">{alerts.length} alerta(s) detectado(s)</h2>
          </div>
          <BellRing size={20} />
        </div>

        <div className="ops-toolbar">
          <button
            type="button"
            className={filterRule === 'all' ? 'primary-button compact-button' : 'secondary-button compact-button'}
            onClick={() => setFilterRule('all')}
          >
            Todos ({alerts.length})
          </button>
          {rules.map((rule) => {
            const count = alerts.filter((item) => item.ruleId === rule.id).length;
            return (
              <button
                key={rule.id}
                type="button"
                className={filterRule === rule.id ? 'primary-button compact-button' : 'secondary-button compact-button'}
                onClick={() => setFilterRule(rule.id)}
              >
                {rule.label} ({count})
              </button>
            );
          })}
        </div>

        {visibleAlerts.length ? (
          <div className="ops-stack">
            {visibleAlerts.slice(0, 30).map((alert) => {
              const wa = alert.customerPhone && alert.message ? whatsappHref(alert.customerPhone, alert.message) : '';
              return (
                <article key={alert.id} className="ops-alert-row">
                  <div>
                    <strong>{alert.title}</strong>
                    <p>{alert.detail}</p>
                  </div>
                  <div className="ops-toolbar" style={{ margin: 0 }}>
                    {wa && (
                      <a className="primary-button compact-button" href={wa} target="_blank" rel="noreferrer">
                        <MessageCircle size={15} />Enviar WhatsApp
                      </a>
                    )}
                    <Link className="secondary-button compact-button" to={alert.actionTo}>{alert.actionLabel}</Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="analytics-empty"><CheckCircle2 size={16} aria-hidden="true" /> Nenhuma pendência detectada pelas regras ativas no momento.</p>
        )}
      </section>

      <details className="admin-card ops-disclosure" open={alerts.length === 0}>
        <summary>
          <span><Sparkles size={16} aria-hidden="true" /> Configurar regras e mensagens ({enabledCount} ativa(s))</span>
        </summary>
        <div className="ops-stack">
          {rules.map((rule) => (
            <article key={rule.id} className="admin-card" style={{ margin: 0 }}>
              <label className="checkbox-row" style={{ fontWeight: 700 }}>
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={(event) => updateRule(rule.id, { enabled: event.target.checked })}
                />
                {rule.label}
              </label>
              <p>{rule.description}</p>
              <div className="form-grid">
                <label>
                  Limiar ({rule.unitLabel})
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!rule.enabled}
                    value={rule.threshold}
                    onChange={(event) => updateRule(rule.id, { threshold: Math.max(1, Number(event.target.value) || 1) })}
                  />
                </label>
                <label className="full">
                  Modelo de mensagem / orientação
                  <textarea
                    rows={2}
                    maxLength={500}
                    disabled={!rule.enabled}
                    value={rule.template}
                    onChange={(event) => updateRule(rule.id, { template: event.target.value })}
                  />
                </label>
              </div>
            </article>
          ))}
        </div>
      </details>
    </div>
  );
}

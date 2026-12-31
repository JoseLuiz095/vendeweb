import { useCallback, useEffect, useState } from 'react';
import { Layers3, Printer, Plus, Sparkles, Trash2, Users } from 'lucide-react';
import type { InventoryItem } from '../types';
import { partnershipApi, type PartnershipData } from './partnershipApi';
import {
  DEFAULT_ORDER_SPLIT_CONFIG,
  shareTotals,
  splitOrderRevenue,
  type Partner,
  type PartnershipSplitMode,
} from './partnership';
import { currency } from '../utils/format';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

export default function PrintingPartnership({
  storeId,
  items = [],
  onChanged,
}: {
  storeId: string;
  items?: InventoryItem[];
  onChanged?: (data: PartnershipData) => void;
}) {
  const [simBoth, setSimBoth] = useState(false);
  const [data, setData] = useState<PartnershipData>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState({ name: '', sharePct: '25', printerLabel: '', watts: '200', machineReaisHour: '1.50' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await partnershipApi.load(storeId);
      setData(res);
      onChanged?.(res);
      setError('');
    } catch {
      setError('Não foi possível consultar a sociedade desta loja. Confira sua conexão e seu acesso.');
    } finally {
      setLoading(false);
    }
  }, [storeId, onChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <p role="status">Carregando configuração de sociedade…</p>;
  if (!data) return <div role="alert" className="p3-panel">
    <p className="p3-error">{error}</p>
    <button type="button" className="secondary-button" onClick={() => void load()}>Tentar novamente</button>
  </div>;

  const splitMode: PartnershipSplitMode = data.settings.split_mode || 'monthly_profit';
  const filamentAllowanceBps = data.settings.filament_allowance_bps ?? DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps;
  const totals = shareTotals(data.partners, data.settings.company_reserve_bps, filamentAllowanceBps, splitMode);
  const activePartners = data.partners.filter((p) => p.active);
  const activeItems = items.filter((i) => i.active);

  const toggleEnabled = async (enabled: boolean) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await partnershipApi.saveSettings(storeId, { ...data.settings, enabled });
      await load();
      setNotice(enabled ? 'Modo sociedade ativado nesta loja.' : 'Modo sociedade desativado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const changeSplitMode = async (nextMode: PartnershipSplitMode) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextFilamentBps =
        nextMode === 'order_revenue'
          ? Math.min(
              filamentAllowanceBps,
              Math.max(0, 10000 - totals.partnersBps - data.settings.company_reserve_bps),
            )
          : filamentAllowanceBps;
      await partnershipApi.saveSettings(storeId, {
        ...data.settings,
        split_mode: nextMode,
        filament_allowance_bps: nextFilamentBps,
      });
      await load();
      setNotice(
        nextMode === 'order_revenue'
          ? 'Divisão automática por pedido ativada.'
          : 'Modo de divisão mensal pelo lucro líquido ativado.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const applyDefaultOrderPreset = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Primeiro zera ajuda de filamento no modo atual para não ultrapassar 100% durante os ajustes individuais.
      await partnershipApi.saveSettings(storeId, {
        ...data.settings,
        enabled: true,
        split_mode: 'monthly_profit',
        company_reserve_bps: 0,
        filament_allowance_bps: 0,
      });

      const currentActive = data.partners.filter((p) => p.active);
      if (currentActive.length === 0) {
        await partnershipApi.savePartner(storeId, {
          name: 'Sócio 1',
          share_bps: DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps,
          printer_label: 'Impressora 1',
          printer_watts: 200,
          machine_cents_hour: 150,
          active: true,
          sort_order: 0,
        });
        await partnershipApi.savePartner(storeId, {
          name: 'Sócio 2',
          share_bps: DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps,
          printer_label: 'Impressora 2',
          printer_watts: 200,
          machine_cents_hour: 150,
          active: true,
          sort_order: 1,
        });
      } else if (currentActive.length === 1) {
        await partnershipApi.savePartner(storeId, {
          ...currentActive[0],
          share_bps: DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps,
        });
        await partnershipApi.savePartner(storeId, {
          name: 'Sócio 2',
          share_bps: DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps,
          printer_label: 'Impressora 2',
          printer_watts: 200,
          machine_cents_hour: 150,
          active: true,
          sort_order: data.partners.length,
        });
      } else {
        for (let i = 0; i < currentActive.length; i += 1) {
          const share = i < 2 ? DEFAULT_ORDER_SPLIT_CONFIG.partner_share_bps : 0;
          await partnershipApi.savePartner(storeId, { ...currentActive[i], share_bps: share });
        }
      }

      await partnershipApi.saveSettings(storeId, {
        enabled: true,
        split_mode: 'order_revenue',
        company_reserve_bps: DEFAULT_ORDER_SPLIT_CONFIG.company_reserve_bps,
        filament_allowance_bps: DEFAULT_ORDER_SPLIT_CONFIG.filament_allowance_bps,
      });

      await load();
      setNotice('Padrão 25% Sócio 1 · 25% Sócio 2 · 30% Empresa · 20% Filamento aplicado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveReserve = async (pct: number) => {
    const bps = Math.max(0, Math.min(10000, Math.round(pct * 100)));
    if (bps === data.settings.company_reserve_bps) return;
    setBusy(true);
    setError('');
    try {
      await partnershipApi.saveSettings(storeId, { ...data.settings, company_reserve_bps: bps });
      await load();
      setNotice('Percentual da empresa atualizado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveFilamentAllowance = async (pct: number) => {
    const bps = Math.max(0, Math.min(10000, Math.round(pct * 100)));
    if (bps === filamentAllowanceBps) return;
    setBusy(true);
    setError('');
    try {
      await partnershipApi.saveSettings(storeId, { ...data.settings, split_mode: 'order_revenue', filament_allowance_bps: bps });
      await load();
      setNotice('Ajuda de custo de filamento atualizada.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addPartner = async () => {
    if (!draft.name.trim()) {
      setError('Informe o nome do sócio.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await partnershipApi.savePartner(storeId, {
        name: draft.name,
        share_bps: Math.max(0, Math.min(10000, Math.round(Number(draft.sharePct || 0) * 100))),
        printer_label: draft.printerLabel || `Impressora de ${draft.name.trim()}`,
        printer_watts: Math.max(0, Math.round(Number(draft.watts || 0))),
        machine_cents_hour: Math.max(0, Math.round(Number(draft.machineReaisHour || 0) * 100)),
        active: true,
        sort_order: data.partners.length,
      });
      setDraft({ name: '', sharePct: '25', printerLabel: '', watts: '200', machineReaisHour: '1.50' });
      await load();
      setNotice('Sócio adicionado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const updatePartner = async (p: Partner, patch: Partial<Partner>) => {
    setBusy(true);
    setError('');
    try {
      await partnershipApi.savePartner(storeId, { ...p, ...patch });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removePartner = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      await partnershipApi.removePartner(storeId, id);
      await load();
      setNotice('Sócio removido.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setOwner = async (itemId: string, partnerId: string) => {
    setBusy(true);
    setError('');
    try {
      await partnershipApi.setOwner(storeId, itemId, partnerId || null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const simPartnerIds =
    simBoth && activePartners.length >= 2
      ? [activePartners[0].id, activePartners[1].id]
      : activePartners[0]
        ? [activePartners[0].id]
        : [];
  const sampleOrderSplit =
    splitMode === 'order_revenue' && simPartnerIds.length > 0
      ? splitOrderRevenue({
          totalCents: 10000,
          partners: activePartners,
          reserveBps: data.settings.company_reserve_bps,
          filamentAllowanceBps,
          printedByPartnerIds: simPartnerIds,
          mode: 'order_revenue',
        })
      : null;

  return (
    <section id="sociedade" className="p3-panel" aria-label="Sociedade, impressoras e divisão de lucro">
      <div className="p3-section-heading">
        <div>
          <span className="p3-eyebrow">SOCIEDADE (OPCIONAL)</span>
          <h2>
            <Users size={18} aria-hidden="true" /> Sócios, impressoras e divisão por pedido
          </h2>
        </div>
        <label className="module-check">
          <input
            type="checkbox"
            checked={data.settings.enabled}
            disabled={busy}
            onChange={(e) => void toggleEnabled(e.target.checked)}
          />
          Ativar modo sociedade
        </label>
      </div>

      {error && <p role="alert" className="p3-error">{error}</p>}
      {notice && <p role="status" className="p3-success">{notice}</p>}

      {data.settings.enabled && (
        <>
          <div className="p3-partnership-mode-bar">
            <div className="p3-chips" role="group" aria-label="Modelo de divisão da sociedade">
              <button
                type="button"
                aria-pressed={splitMode === 'order_revenue'}
                disabled={busy}
                onClick={() => {
                  if (splitMode !== 'order_revenue') void changeSplitMode('order_revenue');
                }}
              >
                Divisão por pedido (faturamento)
              </button>
              <button
                type="button"
                aria-pressed={splitMode === 'monthly_profit'}
                disabled={busy}
                onClick={() => {
                  if (splitMode !== 'monthly_profit') void changeSplitMode('monthly_profit');
                }}
              >
                Divisão mensal por lucro líquido
              </button>
            </div>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={() => void applyDefaultOrderPreset()}
            >
              <Sparkles size={15} aria-hidden="true" /> Aplicar padrão 25% + 25% + 30% + 20%
            </button>
          </div>

          <div className="module-grid">
            <label>
              {splitMode === 'order_revenue' ? 'Parte da empresa por pedido (%)' : 'Reserva da empresa para custos/investimento (%)'}
              <input
                key={`reserve:${data.settings.company_reserve_bps}`}
                type="number"
                min="0"
                max="100"
                step="0.5"
                defaultValue={data.settings.company_reserve_bps / 100}
                onBlur={(e) => void saveReserve(Number(e.target.value))}
              />
            </label>
            {splitMode === 'order_revenue' && (
              <label>
                Ajuda de custo de filamento p/ quem imprimiu (%)
                <input
                  key={`filament:${filamentAllowanceBps}`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  defaultValue={filamentAllowanceBps / 100}
                  onBlur={(e) => void saveFilamentAllowance(Number(e.target.value))}
                />
              </label>
            )}
            <div aria-live="polite" className="p3-share-status">
              <strong>Total distribuído: {(totals.total / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</strong>
              <p>
                {totals.ok
                  ? 'Soma fechada em 100%.'
                  : totals.over
                    ? 'A soma passou de 100%. Ajuste os percentuais.'
                    : `Faltam ${((10000 - totals.total) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% para fechar 100%.`}
              </p>
            </div>
          </div>

          {sampleOrderSplit && (
            <div className="p3-split-preview" aria-label="Simulação automática em um pedido de R$ 100,00">
              <div className="p3-row">
                <strong>Simulação em pedido de {currency.format(100)} (impresso por {sampleOrderSplit.printed_by_partner_name}):</strong>
                {activePartners.length >= 2 && (
                  <div className="p3-chips">
                    <button type="button" aria-pressed={!simBoth} onClick={() => setSimBoth(false)}>
                      1 sócio imprimiu
                    </button>
                    <button type="button" aria-pressed={simBoth} onClick={() => setSimBoth(true)}>
                      Os 2 imprimiram
                    </button>
                  </div>
                )}
              </div>
              <div className="p3-split-chips">
                {sampleOrderSplit.partners.map((line) => (
                  <span key={line.partner_id} className={'p3-split-chip' + (line.printed ? ' is-printer' : '')}>
                    {line.name}: <strong>{currency.format(line.total_cents / 100)}</strong>
                    <small>
                      ({line.share_bps / 100}%
                      {line.filament_cents > 0
                        ? ` + ${(sampleOrderSplit.filament_allowance_bps / 100 / Math.max(1, sampleOrderSplit.printed_by_partner_ids?.length || 1)).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% filamento`
                        : ''}
                      )
                    </small>
                  </span>
                ))}
                <span className="p3-split-chip is-company">
                  Empresa: <strong>{currency.format(sampleOrderSplit.company_cents / 100)}</strong>
                  <small>({sampleOrderSplit.company_reserve_bps / 100}%)</small>
                </span>
              </div>
            </div>
          )}

          {data.partners.length > 0 && (
            <div className="p3-batch-table-wrap">
              <table className="p3-batch-table">
                <thead>
                  <tr>
                    <th>Sócio</th>
                    <th>Impressora</th>
                    <th>{splitMode === 'order_revenue' ? 'Cota (%)' : 'Lucro (%)'}</th>
                    <th>Potência (W)</th>
                    <th>Máquina (R$/h)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.partners.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <input
                          key={`name:${p.id}:${p.name}`}
                          aria-label={`Nome de ${p.name}`}
                          defaultValue={p.name}
                          onBlur={(e) => {
                            if (e.target.value.trim() && e.target.value !== p.name) {
                              void updatePartner(p, { name: e.target.value });
                            }
                          }}
                        />
                      </td>
                      <td>
                        <input
                          key={`printer:${p.id}:${p.printer_label}`}
                          aria-label={`Impressora de ${p.name}`}
                          defaultValue={p.printer_label}
                          onBlur={(e) => {
                            if (e.target.value !== p.printer_label) void updatePartner(p, { printer_label: e.target.value });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          key={`share:${p.id}:${p.share_bps}`}
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          aria-label={`Percentual de ${p.name}`}
                          defaultValue={p.share_bps / 100}
                          onBlur={(e) => {
                            const bps = Math.max(0, Math.min(10000, Math.round(Number(e.target.value) * 100)));
                            if (bps !== p.share_bps) void updatePartner(p, { share_bps: bps });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          key={`watts:${p.id}:${p.printer_watts}`}
                          type="number"
                          min="0"
                          aria-label={`Watts de ${p.name}`}
                          defaultValue={p.printer_watts}
                          onBlur={(e) => {
                            const w = Math.max(0, Math.round(Number(e.target.value)));
                            if (w !== p.printer_watts) void updatePartner(p, { printer_watts: w });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          key={`mach:${p.id}:${p.machine_cents_hour}`}
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Custo hora de ${p.name}`}
                          defaultValue={(p.machine_cents_hour / 100).toFixed(2)}
                          onBlur={(e) => {
                            const c = Math.max(0, Math.round(Number(e.target.value) * 100));
                            if (c !== p.machine_cents_hour) void updatePartner(p, { machine_cents_hour: c });
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={busy}
                          aria-label={`Remover ${p.name}`}
                          onClick={() => void removePartner(p.id)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <SmoothCollapse className="print-cost-group" variant="bare" defaultOpen={data.partners.length === 0} title={<><Printer size={16} aria-hidden="true" /> Adicionar sócio e impressora</>}>
            <div className="module-grid">
              <label>
                Nome do sócio
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Ex.: João" />
              </label>
              <label>
                Impressora vinculada
                <input value={draft.printerLabel} onChange={(e) => setDraft({ ...draft, printerLabel: e.target.value })} placeholder="Ex.: Bambu A1" />
              </label>
              <label>
                Percentual do lucro (%)
                <input type="number" min="0" max="100" step="0.5" value={draft.sharePct} onChange={(e) => setDraft({ ...draft, sharePct: e.target.value })} />
              </label>
              <label>
                Potência (W)
                <input type="number" min="0" value={draft.watts} onChange={(e) => setDraft({ ...draft, watts: e.target.value })} />
              </label>
              <label>
                Desgaste/hora (R$)
                <input type="number" min="0" step="0.01" value={draft.machineReaisHour} onChange={(e) => setDraft({ ...draft, machineReaisHour: e.target.value })} />
              </label>
            </div>
            <button type="button" className="primary-button" disabled={busy} onClick={() => void addPartner()}>
              <Plus size={16} aria-hidden="true" /> Adicionar sócio
            </button>
          </SmoothCollapse>

          {activeItems.length > 0 && data.partners.length > 0 && (
            <SmoothCollapse className="print-cost-group" variant="bare" title={<><Layers3 size={16} aria-hidden="true" /> Vincular filamentos e insumos por sócio ({activeItems.length})</>}>
              <p>Filamentos pertencem a um sócio; sacolas, argolas e embalagens ficam como compartilhados.</p>
              <div className="module-grid">
                {activeItems.map((item) => (
                  <label key={item.id}>
                    {item.name}
                    <select
                      value={data.owners[item.id] || ''}
                      disabled={busy}
                      onChange={(e) => void setOwner(item.id, e.target.value)}
                    >
                      <option value="">Compartilhado (empresa)</option>
                      {data.partners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.printer_label || 'Impressora'})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </SmoothCollapse>
          )}
        </>
      )}
    </section>
  );
}

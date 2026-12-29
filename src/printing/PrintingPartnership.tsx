import { useCallback, useEffect, useState } from 'react';
import { Layers3, Printer, Plus, Trash2, Users } from 'lucide-react';
import type { InventoryItem } from '../types';
import { partnershipApi, type PartnershipData } from './partnershipApi';
import { shareTotals, type Partner } from './partnership';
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
  const [data, setData] = useState<PartnershipData>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState({ name: '', sharePct: '45', printerLabel: '', watts: '200', machineReaisHour: '1.50' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await partnershipApi.load(storeId);
      setData(res);
      onChanged?.(res);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [storeId, onChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <p role="status">Carregando configuração de sociedade…</p>;
  if (!data) return error ? <p role="alert" className="p3-error">{error}</p> : null;

  const totals = shareTotals(data.partners, data.settings.company_reserve_bps);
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

  const saveReserve = async (pct: number) => {
    const bps = Math.max(0, Math.min(10000, Math.round(pct * 100)));
    setBusy(true);
    setError('');
    try {
      await partnershipApi.saveSettings(storeId, { ...data.settings, company_reserve_bps: bps });
      await load();
      setNotice('Reserva da empresa atualizada.');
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
      setDraft({ name: '', sharePct: '45', printerLabel: '', watts: '200', machineReaisHour: '1.50' });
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

  return (
    <section id="sociedade" className="p3-panel" aria-label="Sociedade, impressoras e divisão de lucro">
      <div className="p3-section-heading">
        <div>
          <span className="p3-eyebrow">SOCIEDADE (OPCIONAL)</span>
          <h2>
            <Users size={18} aria-hidden="true" /> Sócios, impressoras e insumos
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
          <div className="module-grid">
            <label>
              Reserva da empresa para custos/investimento (%)
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                defaultValue={data.settings.company_reserve_bps / 100}
                onBlur={(e) => void saveReserve(Number(e.target.value))}
              />
            </label>
            <div aria-live="polite">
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

          {data.partners.length > 0 && (
            <div className="p3-batch-table-wrap">
              <table className="p3-batch-table">
                <thead>
                  <tr>
                    <th>Sócio</th>
                    <th>Impressora</th>
                    <th>Lucro (%)</th>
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
                          aria-label={`Impressora de ${p.name}`}
                          defaultValue={p.printer_label}
                          onBlur={(e) => {
                            if (e.target.value !== p.printer_label) void updatePartner(p, { printer_label: e.target.value });
                          }}
                        />
                      </td>
                      <td>
                        <input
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

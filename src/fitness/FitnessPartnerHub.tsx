import { Check, Copy, Link2, MessageCircle, Plus, Users, Zap } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { BusinessRecord } from '../platform/api';
import {
  fitnessPartnerComboApi,
  type FitnessComboOrder,
  type FitnessPartnerLink,
} from '../services/fitnessPartnerComboApi';
import {
  buildPartnerNotifyWhatsAppMessage,
  calculateComboSplit,
  formatMoneyCents,
  INTAKE_GOALS,
  PARTNER_SPLIT_PRESETS,
} from './fitnessDidacticCatalog';
import { officePaths } from './officeModel';
import { OfficeEmpty, OfficeError, OfficeHeading } from './OfficePrimitives';
import { buildWhatsAppShareUrl } from './workoutQuickPresets';
import './fitness-didactic-mobile.css';

type Props = {
  store: string;
  clients: BusinessRecord[];
  commercial: boolean;
  onOpenQuickSale: () => void;
};

export function FitnessPartnerHub({ store, commercial, onOpenQuickSale }: Props) {
  const [links, setLinks] = useState<FitnessPartnerLink[]>([]);
  const [combos, setCombos] = useState<FitnessComboOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [localOnly, setLocalOnly] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState('');

  // Form fields for partner link
  const [partnerId, setPartnerId] = useState<string | undefined>(undefined);
  const [partnerRole, setPartnerRole] = useState<'nutrition' | 'training'>('nutrition');
  const [partnerName, setPartnerName] = useState('');
  const [council, setCouncil] = useState<'CRN' | 'CREF' | 'OUTRO'>('CRN');
  const [registration, setRegistration] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [partnerStoreId, setPartnerStoreId] = useState('');
  const [splitBps, setSplitBps] = useState(5000);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [linksRes, combosRes] = await Promise.all([
        fitnessPartnerComboApi.listPartnerLinks(store),
        fitnessPartnerComboApi.listComboOrders(store),
      ]);
      setLinks(linksRes.items);
      setCombos(combosRes.items);
      setLocalOnly(linksRes.localOnly || combosRes.localOnly);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível consultar parcerias e combos.');
    } finally {
      setLoading(false);
    }
  }, [store]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const activePartner = links.find((item) => item.store_id === store && item.active) || links[0] || null;

  const startEdit = (link?: FitnessPartnerLink) => {
    if (link) {
      setPartnerId(link.id);
      setPartnerRole(link.partner_role);
      setPartnerName(link.partner_name);
      setCouncil(link.council);
      setRegistration(link.registration);
      setWhatsapp(link.whatsapp);
      setPixKey(link.pix_key);
      setPartnerStoreId(link.partner_store_id || '');
      setSplitBps(link.default_split_bps);
    } else {
      setPartnerId(undefined);
      setPartnerRole('nutrition');
      setPartnerName('');
      setCouncil('CRN');
      setRegistration('');
      setWhatsapp('');
      setPixKey('');
      setPartnerStoreId('');
      setSplitBps(5000);
    }
    setEditing(true);
    setNotice('');
    setError('');
  };

  const savePartner = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !partnerName.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fitnessPartnerComboApi.savePartnerLink(store, {
        id: partnerId,
        partner_store_id: partnerStoreId.trim() || null,
        partner_user_id: null,
        partner_role: partnerRole,
        partner_name: partnerName.trim(),
        council,
        registration: registration.trim(),
        whatsapp: whatsapp.trim(),
        pix_key: pixKey.trim(),
        default_split_bps: splitBps,
        active: true,
      });
      setEditing(false);
      setNotice('Parceria salva! Os próximos combos já aplicam essa divisão automaticamente.');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a parceria.');
    } finally {
      setBusy(false);
    }
  };

  const runComboAction = async (fn: () => Promise<unknown>, okText: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(okText);
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o combo.');
    } finally {
      setBusy(false);
    }
  };

  const sampleSplit = calculateComboSplit(25000, activePartner?.default_split_bps ?? splitBps);

  return (
    <div className="fo-stack">
      <OfficeHeading
        title="Parceria Personal + Nutricionista"
        description="A nutricionista funciona como uma extensão da sua loja: venda Combos em 1 clique com entrega separada e divisão clara do valor."
      >
        <div className="fo-actions">
          <button type="button" className="primary-button" onClick={onOpenQuickSale}>
            <Zap size={17} aria-hidden="true" /> Vender combo em 3 toques
          </button>
          <Link className="secondary-button" to={officePaths.store}>
            Ofertas na vitrine
          </Link>
        </div>
      </OfficeHeading>

      {localOnly && (
        <p className="fo-note">
          Modo de preparação local ativo nesta loja. Quando a migration de Parceria e Combos for aplicada ao Supabase remoto, os dados sincronizam entre as lojas parceiras.
        </p>
      )}
      {notice && <p role="status" className="fo-note">{notice}</p>}
      {error && <OfficeError message={error} retry={() => void reload()} />}

      <section className="fo-panel fo-stack" aria-label="Profissional parceira conectada">
        <div className="fo-panel-heading">
          <div>
            <h2>
              <Users size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Extensão de loja conectada
            </h2>
            <p>Defina quem atende a outra metade do Combo e qual percentual vai para cada um.</p>
          </div>
          {commercial && (
            <button type="button" className="secondary-button" onClick={() => startEdit(activePartner || undefined)}>
              <Plus size={16} aria-hidden="true" />
              {activePartner ? 'Ajustar parceria' : 'Conectar Nutricionista'}
            </button>
          )}
        </div>

        {loading ? (
          <p role="status">Consultando parcerias…</p>
        ) : activePartner ? (
          <div className="fo-stack">
            <div className="fo-intake-summary">
              <strong>
                {activePartner.partner_name} · {activePartner.council} {activePartner.registration || 'informado'}
              </strong>
              <span>
                {activePartner.store_id === store
                  ? 'Conectada na sua loja como parceira'
                  : 'Você está conectado como loja parceira neste vínculo'}
                {activePartner.whatsapp ? ` · WhatsApp ${activePartner.whatsapp}` : ''}
              </span>
              {activePartner.pix_key && <small>Pix de repasse: {activePartner.pix_key}</small>}
            </div>

            <div className="fo-partner-split-bar">
              <div className="fo-partner-split-bar__legend">
                <span>
                  Sua loja: {sampleSplit.storePct}% (ex.: {formatMoneyCents(sampleSplit.storeShareCents)} num combo de R$ 250)
                </span>
                <span>
                  {activePartner.partner_name}: {sampleSplit.partnerPct}% ({formatMoneyCents(sampleSplit.partnerShareCents)})
                </span>
              </div>
              <div className="fo-partner-split-bar__track" aria-hidden="true">
                <div className="fo-partner-split-bar__store" style={{ width: `${sampleSplit.storePct}%` }} />
                <div className="fo-partner-split-bar__partner" style={{ width: `${sampleSplit.partnerPct}%` }} />
              </div>
            </div>
          </div>
        ) : (
          <OfficeEmpty title="Nenhuma nutricionista parceira conectada ainda">
            Conecte a nutricionista amiga informando nome, WhatsApp, Pix de repasse e a divisão do combo (ex.: 50/50). Ela não precisa ir até sua loja.
          </OfficeEmpty>
        )}

        {editing && (
          <form className="fo-stack" onSubmit={(e) => void savePartner(e)}>
            <div className="fo-choice-group">
              <p className="fo-choice-group__title">Qual o papel da parceira(o)?</p>
              <div className="fo-choice-grid">
                <button
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={partnerRole === 'nutrition'}
                  onClick={() => {
                    setPartnerRole('nutrition');
                    setCouncil('CRN');
                  }}
                >
                  <span>🥗 Nutricionista (CRN)</span>
                </button>
                <button
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={partnerRole === 'training'}
                  onClick={() => {
                    setPartnerRole('training');
                    setCouncil('CREF');
                  }}
                >
                  <span>🏋️ Personal (CREF)</span>
                </button>
              </div>
            </div>

            <div className="fo-fields">
              <label>
                Nome da profissional
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  placeholder="Ex.: Dra. Camila Nutri"
                />
              </label>
              <label>
                Registro ({council})
                <input
                  maxLength={50}
                  value={registration}
                  onChange={(e) => setRegistration(e.target.value)}
                  placeholder="Ex.: CRN 12345"
                />
              </label>
            </div>

            <div className="fo-fields">
              <label>
                WhatsApp da parceira(o)
                <input
                  type="tel"
                  maxLength={30}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="(27) 99999-9999"
                />
              </label>
              <label>
                Chave Pix para repasse
                <input
                  maxLength={140}
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  placeholder="CPF, celular ou e-mail Pix"
                />
              </label>
            </div>

            <label>
              ID da loja dela no VendeWeb (opcional — permite que ela veja os combos no painel dela)
              <input
                value={partnerStoreId}
                onChange={(e) => setPartnerStoreId(e.target.value)}
                placeholder="Deixe vazio se ela usar apenas avisos por WhatsApp"
              />
            </label>

            <div className="fo-choice-group">
              <p className="fo-choice-group__title">Divisão padrão nos combos vendidos</p>
              <div className="fo-choice-grid">
                {PARTNER_SPLIT_PRESETS.map((preset) => (
                  <button
                    key={preset.partnerBps}
                    type="button"
                    className="fo-choice-btn"
                    aria-pressed={splitBps === preset.partnerBps}
                    onClick={() => setSplitBps(preset.partnerBps)}
                  >
                    <span>{preset.label}</span>
                    <small>{preset.storeLabel}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="fo-actions">
              <button type="submit" className="primary-button" disabled={busy}>
                {busy ? 'Salvando…' : 'Salvar parceria'}
              </button>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(false)}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="fo-panel fo-stack" aria-label="Combos vendidos e entregas conjuntas">
        <div className="fo-panel-heading">
          <div>
            <h2>Combos e pedidos rápidos</h2>
            <p>Acompanhe pagamento, entrega do treino, entrega da alimentação e repasse em 1 toque.</p>
          </div>
          <button type="button" className="secondary-button" onClick={() => void reload()} disabled={loading}>
            Atualizar
          </button>
        </div>

        {!combos.length ? (
          <OfficeEmpty title="Nenhum combo ou venda rápida registrada ainda">
            Use o botão “Vender combo em 3 toques” quando fechar pelo WhatsApp ou compartilhe sua vitrine express.
          </OfficeEmpty>
        ) : (
          combos.map((order) => {
            const isOwnerStore = order.store_id === store;
            const goalLabel = INTAKE_GOALS.find((g) => g.id === order.goal_tag)?.label;
            const linkForOrder = links.find((l) => l.id === order.partner_link_id) || activePartner;
            return (
              <article className="fo-combo-card" key={order.id}>
                <div className="fo-panel-heading">
                  <div>
                    <h3>
                      {order.student_name} · {order.package_title}
                    </h3>
                    <small>
                      {order.origin === 'express_storefront' ? 'Vitrine Express (sem senha)' : 'Venda rápida'}
                      {goalLabel ? ` · ${goalLabel}` : ''}
                      {!isOwnerStore ? ' · Recebido da loja parceira' : ''}
                    </small>
                  </div>
                  <strong>{formatMoneyCents(order.total_cents)}</strong>
                </div>

                <div className="fo-combo-statuses">
                  <div className={`fo-combo-status-pill ${order.payment_state === 'paid' ? 'is-done' : ''}`}>
                    <small>Pagamento</small>
                    <strong>{order.payment_state === 'paid' ? 'Recebido ✅' : 'Aguardando Pix'}</strong>
                  </div>

                  {order.training_state !== 'not_included' && (
                    <div className={`fo-combo-status-pill ${order.training_state === 'delivered' ? 'is-done' : ''}`}>
                      <small>Treino (Personal)</small>
                      <strong>{order.training_state === 'delivered' ? 'Entregue ✅' : 'Pendente'}</strong>
                    </div>
                  )}

                  {order.nutrition_state !== 'not_included' && (
                    <div className={`fo-combo-status-pill ${order.nutrition_state === 'delivered' ? 'is-done' : ''}`}>
                      <small>Alimentação (Nutri)</small>
                      <strong>{order.nutrition_state === 'delivered' ? 'Entregue ✅' : 'Pendente'}</strong>
                    </div>
                  )}

                  {order.partner_share_cents > 0 && (
                    <div className={`fo-combo-status-pill ${order.payout_state === 'transferred' ? 'is-done' : ''}`}>
                      <small>Divisão / Repasse</small>
                      <strong>
                        {order.payout_state === 'transferred'
                          ? `Repassado ${formatMoneyCents(order.partner_share_cents)} ✅`
                          : `Parceira: ${formatMoneyCents(order.partner_share_cents)}`}
                      </strong>
                    </div>
                  )}
                </div>

                <p className="fo-muted">O registro de entrega acompanha o pedido. Para disponibilizar o conteúdo ao aluno, use a ficha do profissional responsável.</p>
                <div className="fo-actions">
                  {isOwnerStore && order.payment_state === 'pending' && (
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm('Você conferiu o recebimento deste pedido?')) return;
                        void runComboAction(
                          () =>
                            fitnessPartnerComboApi.updateComboOrderState(store, order.id, {
                              payment_state: 'paid',
                            }),
                          'Recebimento registrado neste pedido.',
                        );
                      }}
                    >
                      <Check size={16} aria-hidden="true" /> Conferir e registrar recebimento
                    </button>
                  )}

                  {isOwnerStore && order.training_state === 'pending' && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={() =>
                        void runComboAction(
                          () => fitnessPartnerComboApi.deliverComboPart(order.id, 'training'),
                          'Etapa de treino marcada como entregue!',
                        )
                      }
                    >
                      Registrar treino já entregue
                    </button>
                  )}

                  {order.nutrition_state === 'pending' && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={() =>
                        void runComboAction(
                          () => fitnessPartnerComboApi.deliverComboPart(order.id, 'nutrition'),
                          'Etapa de nutrição marcada como entregue!',
                        )
                      }
                    >
                      Registrar ficha nutricional já entregue
                    </button>
                  )}

                  {isOwnerStore && order.partner_share_cents > 0 && order.payout_state === 'pending' && (
                    <>
                      {linkForOrder?.pix_key && (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => {
                            void navigator.clipboard.writeText(linkForOrder.pix_key).then(() => {
                              setCopiedId(order.id);
                            });
                          }}
                        >
                          <Copy size={15} aria-hidden="true" />
                          {copiedId === order.id ? 'Pix copiado' : 'Copiar Pix de repasse'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy}
                        onClick={() =>
                          void runComboAction(
                            () =>
                              fitnessPartnerComboApi.updateComboOrderState(store, order.id, {
                                payout_state: 'transferred',
                              }),
                            'Repasse marcado como realizado!',
                          )
                        }
                      >
                        Marcar repasse feito
                      </button>
                    </>
                  )}

                  {order.client_id && (
                    <Link className="secondary-button" to={`${officePaths.people}?person=${encodeURIComponent(order.client_id)}`}>
                      <Link2 size={15} aria-hidden="true" /> Abrir ficha
                    </Link>
                  )}

                  {linkForOrder && isOwnerStore && order.package_kind === 'combo' && (
                    <a
                      className="fo-whatsapp-button"
                      href={buildWhatsAppShareUrl(
                        linkForOrder.whatsapp,
                        buildPartnerNotifyWhatsAppMessage({
                          partnerName: linkForOrder.partner_name,
                          studentName: order.student_name,
                          packageTitle: order.package_title,
                          partnerShareCents: order.partner_share_cents,
                          goalLabel,
                          pixConfirmed: order.payment_state === 'paid',
                        }),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={16} aria-hidden="true" /> Avisar parceira
                    </a>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}

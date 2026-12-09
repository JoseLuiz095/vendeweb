import { Check, Copy, MessageCircle, QrCode, Zap } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { WhatsAppOrderImportPanel, type WhatsAppOrderImportApplyPayload } from '../components/admin/WhatsAppOrderImportPanel';
import { useStore } from '../contexts/StoreContext';
import { businessApi, type BusinessRecord } from '../platform/api';
import { fitnessOffersApi, type FitnessOffer } from '../services/fitnessOffersApi';
import {
  fitnessPartnerComboApi,
  type FitnessComboOrder,
  type FitnessPartnerLink,
} from '../services/fitnessPartnerComboApi';
import { buildPixPayloadWithAmount } from '../utils/pix';
import { normalizeText, type KnownCustomerRef, type ParserCatalogProduct } from '../utils/whatsappOrderParser';
import WorkbenchDialog from '../workbench/WorkbenchDialog';
import {
  buildPartnerNotifyWhatsAppMessage,
  buildQuickSaleWhatsAppMessage,
  calculateComboSplit,
  formatMoneyCents,
  INTAKE_GOALS,
  PARTNER_SPLIT_PRESETS,
  QUICK_PACKAGE_PRESETS,
  type QuickPackageKind,
} from './fitnessDidacticCatalog';
import { buildStudentPortalInviteLink, buildWhatsAppShareUrl } from './workoutQuickPresets';
import './fitness-didactic-mobile.css';

type Props = {
  store: string;
  clients: BusinessRecord[];
  initialClientId?: string;
  initialPackageKind?: QuickPackageKind;
  partnerLink: FitnessPartnerLink | null;
  onClose: () => void;
  onCompleted: () => Promise<void>;
};

export function FitnessQuickSaleModal({
  store,
  clients,
  initialClientId = '',
  initialPackageKind = 'combo',
  partnerLink,
  onClose,
  onCompleted,
}: Props) {
  const { settings } = useStore();
  const [offers, setOffers] = useState<FitnessOffer[]>([]);
  const [modeNewClient, setModeNewClient] = useState(!clients.length || !initialClientId);
  const [clientId, setClientId] = useState(initialClientId);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [packageKind, setPackageKind] = useState<QuickPackageKind>(initialPackageKind);
  const [packageTitle, setPackageTitle] = useState(
    QUICK_PACKAGE_PRESETS.find((p) => p.id === initialPackageKind)?.label || 'Combo Treino + Nutrição',
  );
  const [offerId, setOfferId] = useState<string | null>(null);
  const [priceReais, setPriceReais] = useState(
    String(
      (QUICK_PACKAGE_PRESETS.find((p) => p.id === initialPackageKind)?.defaultPriceCents || 24900) / 100,
    ).replace('.', ','),
  );
  const [splitBps, setSplitBps] = useState(partnerLink?.default_split_bps ?? 5000);
  const [goalTag, setGoalTag] = useState('emagrecimento');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'cash' | 'card'>('pix');
  const [paymentDone, setPaymentDone] = useState(false);
  const [whatsappImportOpen, setWhatsappImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    order: FitnessComboOrder;
    pixCode: string;
    qrDataUrl: string;
  } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const requestKeyRef = useRef(crypto.randomUUID());
  const savedClientRef = useRef<{ id: string; name: string; phone: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void fitnessOffersApi
      .list(store)
      .then((list) => {
        if (alive && Array.isArray(list)) setOffers(list);
      })
      .catch(() => {
        /* Preset rápido continua disponível mesmo sem ofertas publicadas */
      });
    return () => {
      alive = false;
    };
  }, [store]);

  useEffect(() => {
    if (initialClientId) {
      setModeNewClient(false);
      setClientId(initialClientId);
    }
  }, [initialClientId]);

  const activeClients = useMemo(() => clients.filter((c) => c.active !== false), [clients]);
  const fitnessCatalogItems = useMemo<ParserCatalogProduct[]>(() => {
    const offerItems: ParserCatalogProduct[] = offers.map((offer) => ({
      id: `offer:${offer.id}`,
      name: offer.name,
      price: offer.price_cents / 100,
      active: true,
    }));
    const presetItems: ParserCatalogProduct[] = QUICK_PACKAGE_PRESETS.map((preset) => ({
      id: `preset:${preset.id}`,
      name: preset.label,
      price: preset.defaultPriceCents / 100,
      active: true,
    }));
    return [...offerItems, ...presetItems];
  }, [offers]);
  const knownFitnessClients = useMemo<KnownCustomerRef[]>(
    () =>
      activeClients.map((client) => ({
        id: client.id,
        name: String(client.name || ''),
        phone: client.phone ? String(client.phone) : undefined,
      })),
    [activeClients],
  );
  const selectedClient = activeClients.find((c) => c.id === clientId);
  const parsedCents = Math.max(0, Math.round(Number(priceReais.replace(',', '.')) * 100 || 0));
  const activeSplitBps =
    packageKind === 'combo' && partnerLink
      ? splitBps
      : packageKind === 'nutrition' && partnerLink?.partner_role === 'nutrition'
        ? 10000
        : 0;
  const splitPreview = calculateComboSplit(parsedCents, activeSplitBps);

  const selectPreset = (kind: QuickPackageKind) => {
    const preset = QUICK_PACKAGE_PRESETS.find((item) => item.id === kind)!;
    setOfferId(null);
    setPackageKind(kind);
    setPackageTitle(preset.label);
    setPriceReais((preset.defaultPriceCents / 100).toFixed(2).replace('.', ','));
    requestKeyRef.current = crypto.randomUUID();
  };

  const selectPublishedOffer = (offer: FitnessOffer) => {
    const kind: QuickPackageKind =
      offer.kind === 'combo' || offer.nutrition_professional_user_id
        ? 'combo'
        : offer.kind.startsWith('nutrition')
          ? 'nutrition'
          : 'training';
    setOfferId(offer.id);
    setPackageKind(kind);
    setPackageTitle(offer.name);
    setPriceReais((offer.price_cents / 100).toFixed(2).replace('.', ','));
    requestKeyRef.current = crypto.randomUUID();
  };

  const applyWhatsappImport = (parsed: WhatsAppOrderImportApplyPayload) => {
    const byId = parsed.matchedCustomerId
      ? activeClients.find((client) => client.id === parsed.matchedCustomerId)
      : undefined;
    const byName = !byId && parsed.customerName
      ? activeClients.find((client) => normalizeText(String(client.name || '')) === normalizeText(parsed.customerName!))
      : undefined;
    const matchedClient = byId || byName;

    if (matchedClient) {
      setModeNewClient(false);
      setClientId(matchedClient.id);
    } else if (parsed.customerName || parsed.customerPhone) {
      setModeNewClient(true);
      if (parsed.customerName) setNewName(parsed.customerName);
      if (parsed.customerPhone) setNewPhone(parsed.customerPhone);
    }

    const firstProductId = parsed.matchedItems.find((item) => Boolean(item.productId))?.productId;
    if (firstProductId?.startsWith('offer:')) {
      const target = offers.find((offer) => offer.id === firstProductId.slice(6));
      if (target) selectPublishedOffer(target);
    } else if (firstProductId?.startsWith('preset:')) {
      const kind = firstProductId.slice(7) as QuickPackageKind;
      if (QUICK_PACKAGE_PRESETS.some((preset) => preset.id === kind)) {
        selectPreset(kind);
      }
    }

    const norm = normalizeText(parsed.cleanedText);
    if (/\b(?:emagrec|secar|perder peso|definicao)\b/.test(norm)) setGoalTag('emagrecimento');
    else if (/\b(?:massa|hipertrofia|ganhar|forca|musculo)\b/.test(norm)) setGoalTag('forca_massa');
    else if (/\b(?:dor|joelho|lombar|coluna|mobilidade|60)\b/.test(norm)) setGoalTag('mobilidade');
    else if (/\b(?:disposicao|saude|condicionamento)\b/.test(norm)) setGoalTag('disposicao');

    if (parsed.paymentMethod === 'pix' || parsed.paymentMethod === 'cash' || parsed.paymentMethod === 'card') {
      setPaymentMethod(parsed.paymentMethod);
    }
    setError('');
    setWhatsappImportOpen(false);
  };

  const generatePixPayload = (amountCents: number): string => {
    if (amountCents <= 0) return '';
    try {
      return buildPixPayloadWithAmount({
        receiptMode: settings.pixReceiptMode || 'key',
        copyPaste: settings.pixCopyPaste || '',
        key: settings.pixKey || '',
        receiver: settings.pixReceiver || settings.name || 'LOJA',
        city: settings.city || 'BRASIL',
        amount: amountCents / 100,
      });
    } catch {
      return settings.pixCopyPaste || settings.pixKey || '';
    }
  };

  const submit = async () => {
    if (busy) return;
    setError('');
    let finalClientId: string | null = selectedClient?.id || null;
    let finalName = String(selectedClient?.name || '').trim();
    let finalPhone = String(selectedClient?.phone || '').trim();

    if (modeNewClient) {
      finalName = newName.trim();
      finalPhone = newPhone.trim();
      if (finalName.length < 2) {
        setError('Informe o nome do aluno.');
        return;
      }
    } else if (!finalClientId) {
      setError('Selecione um aluno ou toque em "Novo aluno agora".');
      return;
    }

    if (parsedCents <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }

    setBusy(true);
    try {
      if (modeNewClient && !savedClientRef.current) {
        const created = await businessApi.operate(store, 'clients.save', {
          name: finalName,
          phone: finalPhone || null,
          email: null,
          active: true,
        });
        if (!created.item?.id) throw new Error('Aluno sem identificação. Confira a lista antes de repetir o cadastro.');
        savedClientRef.current={ id:created.item.id,name:finalName,phone:finalPhone };
      }

      if (modeNewClient&&savedClientRef.current) {
        const savedClient=savedClientRef.current;
        finalClientId=savedClient.id;
        finalName=savedClient.name;
        finalPhone=savedClient.phone;
      }
      const saved = await fitnessPartnerComboApi.createQuickSale({
        store,
        partnerLink,
        clientId: finalClientId,
        offerId,
        packageKind,
        packageTitle,
        studentName: finalName,
        studentPhone: finalPhone,
        goalTag,
        totalCents: parsedCents,
        partnerSplitBps: activeSplitBps,
        paymentMethod,
        paymentDone,
        requestKey: requestKeyRef.current,
      });

      const pixCode = saved.payment_state === 'pending' && saved.payment_method === 'pix' ? generatePixPayload(saved.total_cents) : '';
      let qrDataUrl = '';
      if (pixCode && pixCode.startsWith('000201')) {
        try {
          qrDataUrl = await QRCode.toDataURL(pixCode, { errorCorrectionLevel: 'M', margin: 2, width: 240 });
        } catch {
          qrDataUrl = '';
        }
      }

      setResult({
        order: saved,
        pixCode,
        qrDataUrl,
      });
      try{await onCompleted();}
      catch{setError('Venda salva. Atualize a lista de pedidos para consultar o registro.');}
    } catch (cause) {
      const message=cause instanceof Error ? cause.message : 'Não foi possível registrar a venda rápida.';
      setError(savedClientRef.current ? 'Aluno cadastrado. Tente registrar a venda novamente na mesma ficha. ' + message : message);
    } finally {
      setBusy(false);
    }
  };

  const portalUrl =
    typeof window !== 'undefined'
      ? buildStudentPortalInviteLink(window.location.origin, store, 'treinos')
      : `/fitness/${store}/treinos`;

  return (
    <WorkbenchDialog
      title={result ? 'Venda registrada! Envie ao aluno' : 'Venda rápida (WhatsApp ou presencial)'}
      close={onClose}
      busy={busy}
      error={error}
    >
      {result ? (
        <div className="fo-quick-sale">
          <div className="fo-intake-summary">
            <strong>
              {result.order.student_name} · {result.order.package_title}
            </strong>
            <span>
              Total: {formatMoneyCents(result.order.total_cents)} ·{' '}
              {result.order.payment_state === 'paid' ? 'Recebimento registrado' : 'Pagamento a conferir'}
            </span>
            {result.order.partner_share_cents > 0 && partnerLink && (
              <small>
                Divisão: Sua loja {formatMoneyCents(result.order.store_share_cents)} · {partnerLink.partner_name}{' '}
                {formatMoneyCents(result.order.partner_share_cents)}
              </small>
            )}
          </div>

          {result.order.payment_state === 'pending' && result.order.payment_method === 'pix' && (
            <div className="fo-quick-pix-box">
              <strong>
                <QrCode size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Pix para cobrar do aluno
              </strong>
              {result.qrDataUrl && (
                <img className="fo-quick-qr" src={result.qrDataUrl} alt="QR Code Pix para pagamento do pacote" />
              )}
              {result.pixCode ? (
                <>
                  <code className="fo-quick-pix-code">{result.pixCode}</code>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void navigator.clipboard.writeText(result.pixCode).then(() => setCopiedPix(true));
                    }}
                  >
                    <Copy size={16} aria-hidden="true" />
                    {copiedPix ? 'Código Pix copiado!' : 'Copiar código Pix'}
                  </button>
                </>
              ) : (
                <p>Configure sua chave Pix em Configurações da loja para gerar o QR Code automático.</p>
              )}
            </div>
          )}

          <a
            className="fo-whatsapp-button"
            href={buildWhatsAppShareUrl(
              result.order.student_phone,
              buildQuickSaleWhatsAppMessage({
                studentName: result.order.student_name,
                packageTitle: result.order.package_title,
                totalCents: result.order.total_cents,
                paymentDone: result.order.payment_state === 'paid',
                portalUrl,
                pixCode: result.pixCode,
              }),
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={19} aria-hidden="true" />
            Enviar link e resumo no WhatsApp do aluno
          </a>

          {result.order.package_kind === 'combo' && result.order.partner_link_id === partnerLink?.id && partnerLink?.whatsapp && (
            <a
              className="secondary-button"
              style={{ justifyContent: 'center', minHeight: 48 }}
              href={buildWhatsAppShareUrl(
                partnerLink.whatsapp,
                buildPartnerNotifyWhatsAppMessage({
                  partnerName: partnerLink.partner_name,
                  studentName: result.order.student_name,
                  packageTitle: result.order.package_title,
                  partnerShareCents: result.order.partner_share_cents,
                  goalLabel: INTAKE_GOALS.find((g) => g.id === result.order.goal_tag)?.label,
                  pixConfirmed: result.order.payment_state === 'paid',
                }),
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={18} aria-hidden="true" />
              Avisar {partnerLink.partner_name} no WhatsApp
            </a>
          )}

          <div className="fo-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                requestKeyRef.current = crypto.randomUUID();
                savedClientRef.current = null;
                setResult(null);
                setCopiedPix(false);
                setWhatsappImportOpen(false);
                setNewName('');
                setNewPhone('');
              }}
            >
              Registrar outra venda
            </button>
            <button type="button" className="primary-button" onClick={onClose}>
              Concluir
            </button>
          </div>
        </div>
      ) : (
        <div className="fo-quick-sale">
          {whatsappImportOpen ? (
            <WhatsAppOrderImportPanel
              products={fitnessCatalogItems}
              knownCustomers={knownFitnessClients}
              productLabel="pacote ou oferta"
              deliverySupported={false}
              onApply={applyWhatsappImport}
              onClose={() => setWhatsappImportOpen(false)}
              compact
            />
          ) : (
            <div className="wa-modal-import-trigger">
              <div>
                <strong>O aluno fechou pelo WhatsApp? Cole o texto ou Print</strong>
                <small>Preenche aluno, pacote/combo e pagamento em segundos.</small>
              </div>
              <button
                type="button"
                className="secondary-button compact-button"
                onClick={() => setWhatsappImportOpen(true)}
              >
                <MessageCircle size={15} />
                Colar WhatsApp / Print
              </button>
            </div>
          )}

          <div className="fo-quick-sale-step">
            <h3>1. Quem comprou?</h3>
            {savedClientRef.current&&<p role="status">Cadastro salvo para {savedClientRef.current.name}. A tentativa usa esta pessoa.</p>}
            <fieldset disabled={Boolean(savedClientRef.current)} className="fo-inline-fieldset">
            <div className="fo-actions">
              {activeClients.length > 0 && (
                <button
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={!modeNewClient}
                  onClick={() => setModeNewClient(false)}
                >
                  Aluno já cadastrado
                </button>
              )}
              <button
                type="button"
                className="fo-choice-btn"
                aria-pressed={modeNewClient}
                onClick={() => setModeNewClient(true)}
              >
                + Novo aluno agora
              </button>
            </div>

            {!modeNewClient && activeClients.length > 0 ? (
              <div className="fo-stack">
                <div className="fo-choice-grid">
                  {activeClients.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="fo-choice-btn"
                      aria-pressed={clientId === c.id}
                      onClick={() => setClientId(c.id)}
                    >
                      <span>{String(c.name)}</span>
                      {Boolean(c.phone) && <small>{String(c.phone)}</small>}
                    </button>
                  ))}
                </div>
                {activeClients.length > 6 && (
                  <label>
                    Ou escolha na lista completa
                    <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                      <option value="">Selecione uma pessoa</option>
                      {activeClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {String(c.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            ) : (
              <div className="fo-fields">
                <label>
                  Nome completo
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex.: Dona Maria Silva"
                  />
                </label>
                <label>
                  WhatsApp
                  <input
                    type="tel"
                    inputMode="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="(27) 99999-9999"
                  />
                </label>
              </div>
            )}
            </fieldset>
          </div>

          <div className="fo-quick-sale-step">
            <h3>2. Qual pacote ou combo?</h3>
            <div className="fo-choice-grid">
              {QUICK_PACKAGE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={!offerId && packageKind === preset.id}
                  onClick={() => selectPreset(preset.id)}
                >
                  <span>{preset.label}</span>
                  <small>{preset.subtitle}</small>
                </button>
              ))}
              {offers.map((offer) => (
                <button
                  key={offer.id}
                  type="button"
                  className="fo-choice-btn"
                  aria-pressed={offerId === offer.id}
                  onClick={() => selectPublishedOffer(offer)}
                >
                  <span>{offer.name}</span>
                  <small>{formatMoneyCents(offer.price_cents)}</small>
                </button>
              ))}
            </div>

            <div className="fo-fields">
              <label>
                Valor cobrado (R$)
                <input
                  type="text"
                  inputMode="decimal"
                  value={priceReais}
                  onChange={(e) => setPriceReais(e.target.value)}
                />
              </label>
              <label>
                Objetivo rápido
                <select value={goalTag} onChange={(e) => setGoalTag(e.target.value)}>
                  {INTAKE_GOALS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.icon} {g.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {packageKind === 'combo' && partnerLink && (
              <div className="fo-partner-split-bar">
                <span className="fo-choice-group__title">
                  Divisão com {partnerLink.partner_name} ({partnerLink.council})
                </span>
                <div className="fo-actions">
                  {PARTNER_SPLIT_PRESETS.map((preset) => (
                    <button
                      key={preset.partnerBps}
                      type="button"
                      className="fitness-preset-chip"
                      aria-pressed={splitBps === preset.partnerBps}
                      onClick={() => setSplitBps(preset.partnerBps)}
                    >
                      {preset.storeLabel}
                    </button>
                  ))}
                </div>
                <div className="fo-partner-split-bar__legend">
                  <span>Sua parte: {formatMoneyCents(splitPreview.storeShareCents)}</span>
                  <span>
                    {partnerLink.partner_name}: {formatMoneyCents(splitPreview.partnerShareCents)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="fo-quick-sale-step">
            <h3>3. Pagamento</h3>
            <div className="fo-choice-grid">
              <button
                type="button"
                className="fo-choice-btn"
                aria-pressed={paymentDone}
                onClick={() => setPaymentDone(true)}
              >
                <span>Registrei o recebimento</span>
                <small>Marque após conferir o Pix, dinheiro ou cartão.</small>
              </button>
              <button
                type="button"
                className="fo-choice-btn"
                aria-pressed={!paymentDone}
                onClick={() => {
                  setPaymentDone(false);
                  setPaymentMethod('pix');
                }}
              >
                <span>Pagamento pendente</span>
                <small>Mostra QR Code e código copia-e-cola</small>
              </button>
            </div>

            {paymentDone && (
              <div className="fo-actions">
                {(
                  [
                    ['pix', 'Pix'],
                    ['cash', 'Dinheiro'],
                    ['card', 'Cartão'],
                  ] as const
                ).map(([method, label]) => (
                  <button
                    key={method}
                    type="button"
                    className="fitness-preset-chip"
                    aria-pressed={paymentMethod === method}
                    onClick={() => setPaymentMethod(method)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="primary-button fitness-one-tap-cta"
            disabled={busy}
            onClick={() => void submit()}
          >
            <Zap size={19} aria-hidden="true" />
            {busy ? 'Registrando venda…' : paymentDone ? 'Confirmar venda e gerar link do aluno' : 'Gerar Pix e registrar venda'}
          </button>
        </div>
      )}
    </WorkbenchDialog>
  );
}

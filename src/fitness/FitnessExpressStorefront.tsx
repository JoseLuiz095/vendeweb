import { Check, Copy, MessageCircle, QrCode, Sparkles } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { fitnessOffersApi, type FitnessOffer } from '../services/fitnessOffersApi';
import {
  fitnessPartnerComboApi,
  type ExpressLeadOrderResponse,
} from '../services/fitnessPartnerComboApi';
import { buildPixPayloadWithAmount } from '../utils/pix';
import { formatMoneyCents, INTAKE_GOALS, QUICK_PACKAGE_PRESETS } from './fitnessDidacticCatalog';
import { buildWhatsAppShareUrl } from './workoutQuickPresets';
import './fitness-didactic-mobile.css';

type Props = {
  storeId: string;
  storeName: string;
  whatsapp?: string;
  pixKey?: string;
  pixCopyPaste?: string;
  pixHolderName?: string;
  pixReceiptMode?: 'key' | 'copy_paste';
  city?: string;
};

export function FitnessExpressStorefront({
  storeId,
  storeName,
  whatsapp = '',
  pixKey = '',
  pixCopyPaste = '',
  pixHolderName = '',
  pixReceiptMode = 'key',
  city = '',
}: Props) {
  const [offers, setOffers] = useState<FitnessOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOffer, setSelectedOffer] = useState<FitnessOffer | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [goalTag, setGoalTag] = useState('emagrecimento');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [orderResult, setOrderResult] = useState<{
    data: ExpressLeadOrderResponse;
    pixCode: string;
    qrDataUrl: string;
  } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [guidedKind, setGuidedKind] = useState<'combo' | 'training' | 'nutrition'>('combo');
  const [guidedName, setGuidedName] = useState('');
  const requestKeyRef = useRef(crypto.randomUUID());

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void fitnessOffersApi
      .list(storeId)
      .then((list) => {
        if (alive && Array.isArray(list)) setOffers(list);
      })
      .catch(() => {
        if (alive) setOffers([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [storeId]);

  const cleanWhatsapp = whatsapp.replace(/\D/g, '');
  const hasWhatsapp = cleanWhatsapp.length >= 10;

  if (loading || (!offers.length && !hasWhatsapp)) {
    return null;
  }

  const resolvePixCode = (
    response: ExpressLeadOrderResponse,
    amountCents: number,
  ): string => {
    const serverCopy = response.pix?.pix_copy_paste || pixCopyPaste || '';
    const serverKey = response.pix?.pix_key || pixKey || '';
    const holder = response.pix?.holder_name || pixHolderName || storeName || 'LOJA';
    if (!serverCopy && !serverKey) return '';
    try {
      return buildPixPayloadWithAmount({
        receiptMode: pixReceiptMode,
        copyPaste: serverCopy,
        key: serverKey,
        receiver: holder,
        city: city || 'BRASIL',
        amount: amountCents / 100,
      });
    } catch {
      return serverCopy || serverKey;
    }
  };

  const handleSubmitOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedOffer || busy) return;
    setError('');
    if (studentName.trim().length < 2) {
      setError('Informe seu nome para continuar.');
      return;
    }
    if (studentPhone.replace(/\D/g, '').length < 8) {
      setError('Informe seu WhatsApp com DDD.');
      return;
    }
    setBusy(true);
    try {
      const response = await fitnessPartnerComboApi.createExpressOrder({
        store: storeId,
        offerId: selectedOffer.id,
        studentName: studentName.trim(),
        studentPhone: studentPhone.trim(),
        goalTag,
        requestKey: requestKeyRef.current,
      });
      const pixCode = resolvePixCode(response, response.total_cents);
      let qrDataUrl = '';
      if (pixCode && pixCode.startsWith('000201')) {
        try {
          qrDataUrl = await QRCode.toDataURL(pixCode, { errorCorrectionLevel: 'M', margin: 2, width: 240 });
        } catch {
          qrDataUrl = '';
        }
      }
      setOrderResult({ data: response, pixCode, qrDataUrl });
      setCopiedPix(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar seu pedido agora.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="fitness-express-section" aria-label="Contratação rápida sem complicação">
      {offers.length > 0 ? (
        <>
          <header className="fitness-express-heading">
            <span className="fitness-commerce-eyebrow">PEDIDO RÁPIDO NO CELULAR</span>
            <h2>Escolha e peça sem precisar criar senha antes</h2>
            <p>
              Escolha um acompanhamento e informe seu nome e WhatsApp para ver as opções de pagamento.
            </p>
          </header>

          {orderResult ? (
            <div className="fo-quick-pix-box" role="status">
              <strong>
                <Check size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Pedido registrado: {orderResult.data.offer_name} ({formatMoneyCents(orderResult.data.total_cents)})
              </strong>
              <p>Pagamento a conferir pela loja. A entrega tem uma etapa própria.</p>
              {orderResult.qrDataUrl && (
                <img className="fo-quick-qr" src={orderResult.qrDataUrl} alt="QR Code Pix para pagamento" />
              )}
              {orderResult.pixCode ? (
                <>
                  <code className="fo-quick-pix-code">{orderResult.pixCode}</code>
                  <button
                    type="button"
                    className="primary-button fitness-express-cta"
                    onClick={() => {
                      void navigator.clipboard.writeText(orderResult.pixCode).then(() => setCopiedPix(true));
                    }}
                  >
                    <Copy size={18} aria-hidden="true" />
                    {copiedPix ? 'Código Pix copiado!' : 'Copiar código Pix'}
                  </button>
                </>
              ) : (
                <p>Finalize combinando o pagamento direto com a loja pelo WhatsApp.</p>
              )}

              {hasWhatsapp && (
                <a
                  className="fo-whatsapp-button"
                  href={buildWhatsAppShareUrl(
                    whatsapp,
                    `Olá, ${storeName}! Acabei de pedir *${orderResult.data.offer_name}* (${formatMoneyCents(orderResult.data.total_cents)}). Meu nome é ${studentName.trim()}. Pedido: ${orderResult.data.order_id}.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={18} aria-hidden="true" />
                  Enviar comprovante no WhatsApp
                </a>
              )}

              <div className="fo-actions">
                <Link className="secondary-button" to={`/fitness/${storeId}/treinos`}>
                  Entrar no meu espaço do aluno
                </Link>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setOrderResult(null);
                    setSelectedOffer(null);
                    requestKeyRef.current = crypto.randomUUID();
                  }}
                >
                  Ver outras opções
                </button>
              </div>
            </div>
          ) : selectedOffer ? (
            <form className="fitness-express-form" onSubmit={(e) => void handleSubmitOrder(e)}>
              <div className="fo-panel-heading">
                <div>
                  <h3>{selectedOffer.name}</h3>
                  <small>
                    {selectedOffer.professional_name}
                    {selectedOffer.nutrition_professional_name
                      ? ` + ${selectedOffer.nutrition_professional_name} (Nutri)`
                      : ''}
                  </small>
                </div>
                <strong className="fitness-express-card__price">
                  {formatMoneyCents(selectedOffer.price_cents)}
                </strong>
              </div>

              <label>
                Seu nome completo
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Como você prefere ser chamado(a)"
                />
              </label>

              <label>
                Seu WhatsApp (com DDD)
                <input
                  required
                  type="tel"
                  inputMode="tel"
                  maxLength={30}
                  value={studentPhone}
                  onChange={(e) => setStudentPhone(e.target.value)}
                  placeholder="(27) 99999-9999"
                />
              </label>

              <div className="fo-choice-group" role="group" aria-label="Seu objetivo principal">
                <p className="fo-choice-group__title">Qual seu objetivo principal?</p>
                <div className="fo-choice-grid">
                  {INTAKE_GOALS.slice(0, 3).map((goal) => (
                    <button
                      key={goal.id}
                      type="button"
                      className="fo-choice-btn"
                      aria-pressed={goalTag === goal.id}
                      onClick={() => setGoalTag(goal.id)}
                    >
                      <span>
                        {goal.icon} {goal.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <p role="alert" className="fo-note">
                  {error}
                </p>
              )}

              <div className="fo-actions">
                <button type="submit" className="primary-button fitness-express-cta" disabled={busy}>
                  <QrCode size={18} aria-hidden="true" />
                  {busy ? 'Gerando seu Pix…' : 'Confirmar pedido e ver Pix'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => {
                    setSelectedOffer(null);
                    setError('');
                  }}
                >
                  Voltar às opções
                </button>
              </div>
            </form>
          ) : (
            <div className="fitness-express-grid">
              {offers.map((offer) => {
                const isCombo = offer.kind === 'combo' || Boolean(offer.nutrition_professional_user_id);
                return (
                  <article className="fitness-express-card" key={offer.id}>
                    <div className="fo-stack">
                      <span className="fo-badge">
                        {isCombo
                          ? 'Combo Treino + Nutrição'
                          : offer.kind.startsWith('nutrition')
                            ? 'Nutrição'
                            : 'Treinamento'}
                      </span>
                      <h3>{offer.name}</h3>
                      <strong className="fitness-express-card__price">
                        {formatMoneyCents(offer.price_cents)}
                      </strong>
                      {offer.description && <p>{offer.description}</p>}
                      <small>
                        Com {offer.professional_name}
                        {offer.nutrition_professional_name ? ` + ${offer.nutrition_professional_name}` : ''}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="primary-button fitness-express-cta"
                      onClick={() => {
                        requestKeyRef.current = crypto.randomUUID();
                        setSelectedOffer(offer);
                        setError('');
                      }}
                    >
                      Quero este acompanhamento
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="fo-stack">
          <header className="fitness-express-heading">
            <span className="fitness-commerce-eyebrow">ATENDIMENTO DIRETO</span>
            <h2>
              <Sparkles size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Quer começar com Treino, Nutrição ou Combo?
            </h2>
            <p>
              Toque no que você procura e envie uma mensagem pronta direto no WhatsApp da equipe.
            </p>
          </header>

          <div className="fo-choice-grid">
            {QUICK_PACKAGE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="fo-choice-btn"
                aria-pressed={guidedKind === preset.id}
                onClick={() => setGuidedKind(preset.id)}
              >
                <span>{preset.label}</span>
                <small>{preset.subtitle}</small>
              </button>
            ))}
          </div>

          <div className="fitness-express-form">
            <label>
              Seu nome (opcional)
              <input
                value={guidedName}
                onChange={(e) => setGuidedName(e.target.value)}
                placeholder="Ex.: João ou Maria"
              />
            </label>
            <a
              className="fo-whatsapp-button"
              href={buildWhatsAppShareUrl(
                whatsapp,
                `Olá, ${storeName}!${guidedName.trim() ? ` Meu nome é ${guidedName.trim()}.` : ''} Tenho interesse em: *${QUICK_PACKAGE_PRESETS.find((p) => p.id === guidedKind)?.label || 'Acompanhamento'}*. Pode me explicar como começar?`,
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={19} aria-hidden="true" />
              Pedir atendimento pelo WhatsApp
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

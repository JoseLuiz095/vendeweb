import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  CreditCard,
  ImagePlus,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
} from 'react';
import type { PaymentMethod } from '../../types';
import { currency } from '../../utils/format';
import { readWhatsAppOrderScreenshot, type WhatsAppOcrProgress } from '../../utils/whatsappOrderOcr';
import {
  buildCompiledOrderNotes,
  parseWhatsAppOrder,
  roundMoneyValue,
  type KnownCustomerRef,
  type ParsedOrderItem,
  type ParsedWhatsAppOrder,
  type ParserCatalogProduct,
} from '../../utils/whatsappOrderParser';
import './whatsapp-order-import.css';

export type WhatsAppOrderImportApplyPayload = ParsedWhatsAppOrder & {
  matchedItems: ParsedOrderItem[];
};

export type WhatsAppOrderImportPanelProps = {
  products: ParserCatalogProduct[];
  knownCustomers?: KnownCustomerRef[];
  productLabel?: string;
  deliverySupported?: boolean;
  onApply: (parsed: WhatsAppOrderImportApplyPayload) => void;
  onClose?: () => void;
  compact?: boolean;
};

const PARTY_CONFIG_GROUP = '__foodweb_party_order_config__';

function defaultOptionsForCatalogProduct(product: ParserCatalogProduct) {
  const options: ParsedOrderItem['options'] = [];
  const optionLabels: string[] = [];
  let delta = 0;

  for (const group of product.optionGroups || []) {
    if (!group.active || group.name === PARTY_CONFIG_GROUP || group.minChoices <= 0) continue;
    const choices = group.items.filter((item) => item.active).slice(0, group.minChoices);
    for (const choice of choices) {
      options.push({ groupId: group.id, itemId: choice.id, quantity: 1 });
      optionLabels.push(choice.name);
      delta += Number(choice.priceDelta || 0);
    }
  }

  return { options, optionLabels, delta };
}

export function WhatsAppOrderImportPanel({
  products,
  knownCustomers = [],
  productLabel = 'produto',
  deliverySupported = true,
  onApply,
  onClose,
  compact = false,
}: WhatsAppOrderImportPanelProps) {
  const activeProducts = useMemo(() => products.filter((product) => product.active), [products]);
  const [rawText, setRawText] = useState('');
  const [draft, setDraft] = useState<ParsedWhatsAppOrder | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [ocrProgress, setOcrProgress] = useState<WhatsAppOcrProgress | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [screenshotName, setScreenshotName] = useState('');
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState('');
  const [darkModeDetected, setDarkModeDetected] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (screenshotPreviewUrl) URL.revokeObjectURL(screenshotPreviewUrl);
    };
  }, [screenshotPreviewUrl]);

  const recomputeDraft = (next: ParsedWhatsAppOrder): ParsedWhatsAppOrder => {
    const officialSubtotal = roundMoneyValue(
      next.items.reduce((sum, item) => sum + (item.productId ? item.unitPrice * item.quantity : 0), 0),
    );
    const compiledNotes = buildCompiledOrderNotes({
      addressText: next.addressText,
      needsChange: next.needsChange,
      changeFor: next.changeFor,
      scheduleHint: next.scheduleHint,
      items: next.items,
      extraNotes: next.extraNotes,
    });
    return {
      ...next,
      officialSubtotal,
      compiledNotes,
    };
  };

  const runParse = (textToParse: string) => {
    const trimmed = textToParse.trim();
    if (!trimmed) {
      setErrorMessage('Cole uma mensagem do cliente ou envie um print antes de ler o pedido.');
      setDraft(null);
      return;
    }
    setErrorMessage('');
    const result = parseWhatsAppOrder(trimmed, activeProducts, knownCustomers);
    setDraft(result);
    if (!result.items.length && !result.customerName && !result.customerPhone && !result.addressText) {
      setInfoMessage('Não identificamos itens de catálogo automaticamente. Confira o texto ou selecione os itens abaixo.');
    } else {
      setInfoMessage('');
    }
  };

  const handleClipboardButton = async () => {
    setErrorMessage('');
    setInfoMessage('');
    try {
      if (!navigator.clipboard?.readText) {
        setInfoMessage('Toque dentro da caixa de texto abaixo e cole usando Ctrl+V ou "Colar".');
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setInfoMessage('A área de transferência está vazia ou contém uma imagem. Se for um print, use Ctrl+V ou escolha a imagem ao lado.');
        return;
      }
      setRawText(clipText);
      runParse(clipText);
    } catch {
      setInfoMessage('O navegador pediu para colar manualmente: toque na caixa de texto e aperte Ctrl+V (ou segure e escolha Colar).');
    }
  };

  const processScreenshotFile = async (file: File) => {
    if (ocrBusy) return;
    setErrorMessage('');
    setInfoMessage('');
    setDarkModeDetected(false);
    setOcrBusy(true);
    setOcrProgress({ percent: 6, message: 'Abrindo a imagem do print…' });

    const nextUrl = URL.createObjectURL(file);
    setScreenshotPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setScreenshotName(file.name || 'Print colado');

    try {
      const result = await readWhatsAppOrderScreenshot(file, (progress) => setOcrProgress(progress));
      setDarkModeDetected(result.isDarkMode);
      if (!result.text) {
        setErrorMessage('Não foi possível enxergar texto nesse print. Tente enviar um recorte mais nítido da conversa ou cole o texto.');
        return;
      }
      setRawText(result.text);
      runParse(result.text);
    } catch (cause) {
      setErrorMessage(cause instanceof Error ? cause.message : 'Não foi possível ler o print enviado.');
    } finally {
      setOcrBusy(false);
      setOcrProgress(null);
    }
  };

  const handlePanelPaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(event.clipboardData?.items || []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (imageItem) {
      const file = imageItem.getAsFile();
      if (file) {
        event.preventDefault();
        void processScreenshotFile(file);
      }
    }
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void processScreenshotFile(file);
  };

  const updateItemQuantity = (itemId: string, nextQuantity: number) => {
    setDraft((current) => {
      if (!current) return current;
      const bounded = Math.max(1, Math.min(99, Math.round(nextQuantity) || 1));
      return recomputeDraft({
        ...current,
        items: current.items.map((item) => (item.id === itemId ? { ...item, quantity: bounded } : item)),
      });
    });
  };

  const assignCatalogProduct = (itemId: string, productId: string) => {
    const product = activeProducts.find((candidate) => candidate.id === productId);
    if (!product) return;
    const { options, optionLabels, delta } = defaultOptionsForCatalogProduct(product);
    const basePrice = product.promotionalPrice ?? product.price;

    setDraft((current) => {
      if (!current) return current;
      return recomputeDraft({
        ...current,
        items: current.items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                productId: product.id,
                productName: product.name,
                unitPrice: roundMoneyValue(basePrice + delta),
                options,
                optionLabels,
                confidence: 'high',
                matchReason: 'Selecionado por você',
              }
            : item,
        ),
      });
    });
  };

  const keepUnmatchedAsNote = (itemId: string) => {
    setDraft((current) => {
      if (!current) return current;
      const target = current.items.find((item) => item.id === itemId);
      if (!target) return current;
      const nextExtra = target.rawFragment
        ? [...current.extraNotes, target.rawFragment]
        : current.extraNotes;
      return recomputeDraft({
        ...current,
        extraNotes: nextExtra,
        items: current.items.filter((item) => item.id !== itemId),
      });
    });
  };

  const removeItem = (itemId: string) => {
    setDraft((current) => {
      if (!current) return current;
      return recomputeDraft({
        ...current,
        items: current.items.filter((item) => item.id !== itemId),
      });
    });
  };

  const clearImporter = () => {
    setRawText('');
    setDraft(null);
    setErrorMessage('');
    setInfoMessage('');
    setScreenshotName('');
    setDarkModeDetected(false);
    setScreenshotPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const matchedItems = useMemo(
    () => (draft ? draft.items.filter((item) => Boolean(item.productId)) : []),
    [draft],
  );
  const unmatchedCount = useMemo(
    () => (draft ? draft.items.filter((item) => !item.productId).length : 0),
    [draft],
  );

  const canApply = Boolean(
    draft && (matchedItems.length > 0 || draft.customerName || draft.customerPhone || draft.compiledNotes),
  );

  return (
    <section
      className={`wa-import-panel ${compact ? 'wa-import-panel--compact' : ''}`}
      onPaste={handlePanelPaste}
      aria-label="Importar pedido do WhatsApp ou Print"
    >
      <header className="wa-import-header">
        <div className="wa-import-header__title">
          <strong>
            <Sparkles size={17} aria-hidden="true" />
            Importar pedido do WhatsApp ou Print
          </strong>
          <span>
            Cole a mensagem do cliente ou envie um print da conversa. O sistema identifica os itens e usa sempre os preços oficiais do seu catálogo.
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            className="wa-import-close"
            onClick={onClose}
            aria-label="Fechar importação do WhatsApp"
          >
            <X size={17} />
          </button>
        )}
      </header>

      <div className="wa-import-sources">
        <div className="wa-import-card">
          <div className="wa-import-card__head">
            <strong>1. Colar mensagem (texto)</strong>
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={() => void handleClipboardButton()}
              disabled={ocrBusy}
            >
              <ClipboardPaste size={15} />
              Colar mensagem copiada
            </button>
          </div>
          <textarea
            aria-label="Mensagem do WhatsApp do cliente"
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
            onPaste={(event) => {
              const pasted = event.clipboardData?.getData('text');
              if (pasted && !event.clipboardData?.files?.length) {
                window.setTimeout(() => runParse(pasted), 0);
              }
            }}
            placeholder="Ex.: Oi, sou a Maria! Quero 2 x-tudo sem cebola, 1 coca 2L, entregar na Rua das Flores 120, pagar no Pix"
          />
          <div className="wa-import-card__actions">
            <button
              type="button"
              className="primary-button compact-button"
              onClick={() => runParse(rawText)}
              disabled={ocrBusy || !rawText.trim()}
            >
              <MessageCircle size={15} />
              Ler pedido do texto
            </button>
            {(rawText || draft) && (
              <button
                type="button"
                className="secondary-button compact-button"
                onClick={clearImporter}
                disabled={ocrBusy}
              >
                <RefreshCw size={14} />
                Limpar
              </button>
            )}
          </div>
        </div>

        <div className="wa-import-card">
          <div className="wa-import-card__head">
            <strong>2. Enviar ou colar Print (foto)</strong>
          </div>
          <div
            className={`wa-import-dropzone ${dragging ? 'is-dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Enviar print da conversa do WhatsApp"
              disabled={ocrBusy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void processScreenshotFile(file);
              }}
            />
            <ImagePlus size={22} aria-hidden="true" />
            <strong>{ocrBusy ? 'Lendo print…' : 'Escolher print da galeria ou PC'}</strong>
            <small>
              Você também pode arrastar a imagem aqui ou apertar <strong>Ctrl+V</strong> com o print copiado.
            </small>
          </div>

          {screenshotPreviewUrl && (
            <div className="wa-import-preview-row">
              <img src={screenshotPreviewUrl} alt="Prévia do print enviado" />
              <div>
                <strong>{screenshotName}</strong>
                <small>
                  {darkModeDetected
                    ? 'Modo escuro ajustado automaticamente para melhorar a leitura.'
                    : 'Print lido diretamente no seu aparelho (sem enviar dados para fora).'}
                </small>
              </div>
            </div>
          )}

          {ocrProgress && (
            <div className="wa-import-progress" role="status" aria-live="polite">
              <span>{ocrProgress.message} ({ocrProgress.percent}%)</span>
              <div className="wa-import-progress__bar">
                <span style={{ width: `${ocrProgress.percent}%` }} />
              </div>
            </div>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="wa-import-alert" role="alert">
          <AlertCircle size={17} />
          <span>{errorMessage}</span>
        </div>
      )}

      {infoMessage && (
        <div className="wa-import-alert" style={{ borderColor: '#ead39c', background: '#fffaf0', color: '#704d10' }} role="status">
          <AlertTriangle size={17} />
          <span>{infoMessage}</span>
        </div>
      )}

      {draft && (
        <div className="wa-import-results" aria-live="polite">
          <div className="wa-import-results__heading">
            <strong>Conferência rápida antes de preencher o pedido</strong>
            <span>
              {matchedItems.length} {productLabel}(s) identificado(s)
              {unmatchedCount > 0 ? ` · ${unmatchedCount} precisa(m) da sua escolha` : ''}
            </span>
          </div>

          {draft.items.length > 0 && (
            <div className="wa-import-items">
              {draft.items.map((item) => (
                <article key={item.id} className={`wa-import-item is-${item.confidence}`}>
                  <div className="wa-import-item__top">
                    <div className="wa-import-item__info">
                      <div className="wa-import-item__title">
                        <span className={`wa-badge wa-badge--${item.confidence}`}>
                          {item.confidence === 'high' ? (
                            <>
                              <CheckCircle2 size={12} /> Confirmado
                            </>
                          ) : item.confidence === 'medium' ? (
                            <>
                              <AlertTriangle size={12} /> Confira
                            </>
                          ) : (
                            <>
                              <AlertCircle size={12} /> Não encontrado
                            </>
                          )}
                        </span>
                        <strong>{item.productName || `Trecho: "${item.rawFragment}"`}</strong>
                      </div>
                      {item.productName && (
                        <small className="wa-import-item__quote">
                          Mensagem do cliente: “{item.rawFragment}” · {item.matchReason}
                        </small>
                      )}
                      {item.optionLabels.length > 0 && (
                        <small className="wa-import-item__quote">
                          Opções: {item.optionLabels.join(' · ')}
                        </small>
                      )}
                      {item.notes && (
                        <span className="wa-import-item__notes">Obs.: {item.notes}</span>
                      )}
                    </div>

                    <div className="wa-import-item__controls">
                      <div className="wa-qty-box" aria-label="Quantidade do item">
                        <button
                          type="button"
                          aria-label="Diminuir quantidade"
                          onClick={() => updateItemQuantity(item.id, item.quantity - 1)}
                        >
                          -
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          aria-label="Aumentar quantidade"
                          onClick={() => updateItemQuantity(item.id, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      {item.productId && (
                        <span className="wa-import-price">
                          {currency.format(roundMoneyValue(item.unitPrice * item.quantity))}
                        </span>
                      )}
                      <button
                        type="button"
                        className="wa-import-remove"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remover ${item.productName || item.rawFragment}`}
                      >
                        <Trash2 size={14} />
                        Remover
                      </button>
                    </div>
                  </div>

                  {item.alternatives.length > 1 && item.confidence !== 'high' && (
                    <div className="wa-import-alternatives">
                      <small>Qual destes é?</small>
                      {item.alternatives.map((alt) => (
                        <button
                          key={alt.productId}
                          type="button"
                          className="wa-alt-chip"
                          onClick={() => assignCatalogProduct(item.id, alt.productId)}
                        >
                          {alt.productName} ({currency.format(alt.unitPrice)})
                        </button>
                      ))}
                    </div>
                  )}

                  {item.confidence !== 'high' && (
                    <div className="wa-import-item__picker">
                      <select
                        aria-label={`Escolher ${productLabel} para ${item.rawFragment}`}
                        value={item.productId || ''}
                        onChange={(event) => {
                          if (event.target.value) assignCatalogProduct(item.id, event.target.value);
                        }}
                      >
                        <option value="">
                          {item.productId
                            ? `Trocar ${productLabel}…`
                            : `Escolha o ${productLabel} do catálogo para "${item.rawFragment}"…`}
                        </option>
                        {activeProducts.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name} · {currency.format(product.promotionalPrice ?? product.price)}
                          </option>
                        ))}
                      </select>
                      {!item.productId && (
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => keepUnmatchedAsNote(item.id)}
                        >
                          Deixar só na observação
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <div className="wa-import-meta-grid">
            <div className="wa-import-meta-card">
              <strong>
                <Users size={15} aria-hidden="true" />
                Cliente detectado
              </strong>
              <input
                aria-label="Nome do cliente importado"
                value={draft.customerName || ''}
                onChange={(event) => setDraft({ ...draft, customerName: event.target.value || undefined })}
                placeholder="Nome do cliente (opcional)"
              />
              <input
                aria-label="WhatsApp do cliente importado"
                value={draft.customerPhone || ''}
                onChange={(event) => setDraft({ ...draft, customerPhone: event.target.value || undefined })}
                placeholder="WhatsApp (opcional)"
              />
            </div>

            <div className="wa-import-meta-card">
              <strong>
                <CreditCard size={15} aria-hidden="true" />
                Entrega e pagamento detectados
              </strong>
              <div className="wa-import-pill-row" role="group" aria-label="Tipo de recebimento">
                <button
                  type="button"
                  className="wa-choice-pill"
                  aria-pressed={draft.fulfillment === 'pickup'}
                  onClick={() => setDraft({ ...draft, fulfillment: 'pickup', fulfillmentExplicit: true })}
                >
                  <Store size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                  Retirada
                </button>
                <button
                  type="button"
                  className="wa-choice-pill"
                  disabled={!deliverySupported}
                  aria-pressed={draft.fulfillment === 'delivery'}
                  onClick={() => setDraft({ ...draft, fulfillment: 'delivery', fulfillmentExplicit: true })}
                >
                  <Truck size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                  Entrega{deliverySupported ? '' : ' (desativada)'}
                </button>
              </div>
              <div className="wa-import-pill-row" role="group" aria-label="Forma de pagamento detectada">
                {(
                  [
                    ['pix', 'Pix'],
                    ['cash', 'Dinheiro'],
                    ['card', 'Cartão'],
                    ['confirm', 'A combinar'],
                  ] as Array<[PaymentMethod, string]>
                ).map(([method, label]) => (
                  <button
                    key={method}
                    type="button"
                    className="wa-choice-pill"
                    aria-pressed={(draft.paymentMethod || 'pix') === method}
                    onClick={() => setDraft({ ...draft, paymentMethod: method })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {draft.addressText && (
                <small style={{ color: '#45594e', fontSize: '0.76rem' }}>
                  Endereço lido: <strong>{draft.addressText}</strong>
                </small>
              )}
              {draft.needsChange && draft.changeFor && (
                <small style={{ color: '#45594e', fontSize: '0.76rem' }}>
                  Troco para: <strong>{currency.format(draft.changeFor)}</strong>
                </small>
              )}
            </div>
          </div>

          {draft.compiledNotes && (
            <div className="wa-import-meta-card">
              <strong>Observações que irão no pedido</strong>
              <small style={{ whiteSpace: 'pre-line', color: '#43554b', fontSize: '0.78rem', lineHeight: 1.45 }}>
                {draft.compiledNotes}
              </small>
            </div>
          )}

          <footer className="wa-import-footer">
            <div className="wa-import-footer__summary">
              <strong>
                {matchedItems.reduce((sum, item) => sum + item.quantity, 0)} item(ns) prontos ·{' '}
                {currency.format(draft.officialSubtotal)}
              </strong>
              <small>
                {unmatchedCount > 0
                  ? `${unmatchedCount} item(ns) sem produto escolhido irão apenas como observação se continuar.`
                  : 'Valores calculados automaticamente pelo seu catálogo.'}
              </small>
            </div>
            <div className="wa-import-footer__buttons">
              <button
                type="button"
                className="primary-button"
                disabled={!canApply}
                onClick={() => {
                  if (!draft) return;
                  onApply({
                    ...draft,
                    matchedItems,
                  });
                }}
              >
                <CheckCircle2 size={16} />
                Preencher pedido com esses dados
              </button>
            </div>
          </footer>
        </div>
      )}
    </section>
  );
}

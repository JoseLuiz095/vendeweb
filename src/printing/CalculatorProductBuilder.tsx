import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStore } from '../contexts/StoreContext';
import type { PrintCalculatorSnapshot } from '../modules/components/PrintCalculator';
import { moduleMoney } from '../modules/calculator';
import type { PrintSource } from '../modules/printing3d';
import type { PrintCosts } from '../modules/types';
import type { Product } from '../types';
import { roundMoney, slugify } from '../utils/format';
import { createId } from '../utils/id';
import { draftProductDescription } from './printPresets';

export type CalculatorMakerWorldPrefill = {
  name: string;
  category: string;
  description: string;
  price: string;
  costs?: PrintCosts;
  metadata?: PrintSource | null;
};

type Props = {
  snapshot?: PrintCalculatorSnapshot;
  appliedPriceCents: number | null;
  appliedCosts?: PrintCosts;
  importedInfo?: { filename: string; plateName: string; source: PrintSource };
  onOpenMakerWorld: (prefill: CalculatorMakerWorldPrefill) => void;
};

export default function CalculatorProductBuilder({
  snapshot,
  appliedPriceCents,
  appliedCosts,
  importedInfo,
  onOpenMakerWorld,
}: Props) {
  const { products, categories, settings, planUsage, saveProduct, uploadProductImages, reloadAdmin } = useStore();
  const navigate = useNavigate();

  const activeCategories = useMemo(() => categories.filter((c) => c.active), [categories]);
  const [origin, setOrigin] = useState<'own' | 'makerworld'>('own');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priceReais, setPriceReais] = useState('');
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);
  const [madeToOrder, setMadeToOrder] = useState(true);
  const [productionDays, setProductionDays] = useState('2');
  const [stockQuantity, setStockQuantity] = useState('1');
  const [description, setDescription] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdProduct, setCreatedProduct] = useState<{
    id: string;
    name: string;
    price: number;
    published: boolean;
  }>();
  const lock = useRef(false);

  // Preselect first active category if none chosen yet
  useEffect(() => {
    if (!categoryId && activeCategories.length > 0) {
      setCategoryId(activeCategories[0].id);
    }
  }, [categoryId, activeCategories]);

  // Suggest product name from imported 3MF/G-code plate when name is empty
  const lastImportedKey = useRef('');
  useEffect(() => {
    if (!importedInfo) return;
    const key = `${importedInfo.filename}:${importedInfo.plateName}`;
    if (key === lastImportedKey.current) return;
    lastImportedKey.current = key;
    const candidate =
      importedInfo.plateName && !/^mesa\s+\d+$/i.test(importedInfo.plateName.trim())
        ? importedInfo.plateName.trim()
        : importedInfo.filename.replace(/\.(?:gcode\.)?(?:3mf|gcode)$/i, '').replace(/[_-]+/g, ' ').trim();
    if (candidate && !name.trim()) {
      setName(candidate.slice(0, 120));
    }
  }, [importedInfo, name]);

  // Sync calculated price automatically when applied or calculated live (unless manually overridden)
  useEffect(() => {
    if (appliedPriceCents != null) {
      setPriceReais((appliedPriceCents / 100).toFixed(2));
      setPriceManuallyEdited(false);
      return;
    }
    if (!priceManuallyEdited && snapshot?.valid && snapshot.finalCents != null) {
      setPriceReais((snapshot.finalCents / 100).toFixed(2));
    }
  }, [appliedPriceCents, snapshot?.valid, snapshot?.finalCents, priceManuallyEdited]);

  // Keep publish toggle aligned with plan quota
  useEffect(() => {
    if (!planUsage.canActivateProduct) setPublishNow(false);
  }, [planUsage.canActivateProduct]);

  const previewUrls = useMemo(
    () => files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [files],
  );
  useEffect(() => {
    return () => {
      previewUrls.forEach((entry) => URL.revokeObjectURL(entry.url));
    };
  }, [previewUrls]);

  const imageLimit = planUsage.plan.imageLimitPerProduct;
  const declaredCents =
    priceReais !== '' && Number.isFinite(Number(priceReais)) && Number(priceReais) >= 0
      ? Math.round(Number(priceReais) * 100)
      : null;

  const isConfirmedCalculation = appliedPriceCents !== null || Boolean(snapshot?.valid && snapshot?.reviewed);
  const canSubmitOwn =
    origin === 'own' &&
    !busy &&
    name.trim().length >= 2 &&
    Boolean(categoryId) &&
    declaredCents !== null &&
    declaredCents <= 100_000_000;

  const selectFiles = (list: FileList | null) => {
    if (!list) return;
    setError('');
    const next = Array.from(list).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name) && f.size <= 5 * 1024 * 1024);
    if (next.length !== list.length) {
      setError('Use imagens JPG, PNG ou WEBP de até 5 MB cada.');
    }
    if (imageLimit != null && files.length + next.length > imageLimit) {
      setError(`Seu plano permite até ${imageLimit} foto(s) por produto.`);
      return;
    }
    setFiles((current) => [...current, ...next]);
  };

  const resetBuilder = () => {
    setCreatedProduct(undefined);
    setName('');
    setDescription('');
    setFiles([]);
    setError('');
    setPriceManuallyEdited(false);
  };

  const handleGenerateProduct = async () => {
    if (lock.current || !canSubmitOwn || declaredCents === null) return;
    setError('');

    const active = publishNow && planUsage.canActivateProduct;
    if (publishNow && !planUsage.canActivateProduct) {
      setError(`Seu plano permite até ${planUsage.plan.productLimit} produtos ativos. Desmarque a publicação para salvar como rascunho.`);
      return;
    }

    const parsedDays = Math.max(1, Math.min(365, Math.trunc(Number(productionDays) || 2)));
    const parsedStock = Math.max(0, Math.min(100000, Math.trunc(Number(stockQuantity) || 0)));
    const productId = createId();
    const baseSlug = slugify(name.trim()) || `peca-3d-${productId.slice(0, 6)}`;
    const uniqueSlug = products.some((p) => p.slug === baseSlug) ? `${baseSlug}-${productId.slice(0, 4)}` : baseSlug;
    const price = roundMoney(declaredCents / 100);

    const newProduct: Product = {
      id: productId,
      storeId: settings.id,
      slug: uniqueSlug,
      name: name.trim(),
      description: description.trim(),
      categoryId,
      price,
      imageUrl: '/assets/placeholder-catalog.svg',
      visualEmoji: '🧩',
      gallery: [],
      images: [],
      featured: false,
      active,
      madeToOrder,
      productionDays: madeToOrder ? parsedDays : 0,
      stockStatus: madeToOrder ? 'available' : parsedStock > 0 ? 'available' : 'low_stock',
      availabilityStatus: 'available',
      trackStock: !madeToOrder,
      stockQuantity: madeToOrder ? undefined : parsedStock,
      preparationTimeMinutes: 0,
      sortOrder: 0,
      optionGroups: [],
      variations: [],
      addons: [],
      defaultOrderStatus: 'received',
    };

    lock.current = true;
    setBusy(true);
    try {
      await saveProduct(newProduct, { isNew: true });
      if (files.length > 0) {
        await uploadProductImages(productId, files, []);
      }
      await reloadAdmin({ silent: true, force: true });
      setCreatedProduct({ id: productId, name: newProduct.name, price, published: active });
      setFiles([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o produto no catálogo.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const handleOpenFullForm = () => {
    const parsedDays = Math.max(1, Math.min(365, Math.trunc(Number(productionDays) || 2)));
    const parsedStock = Math.max(0, Math.min(100000, Math.trunc(Number(stockQuantity) || 0)));
    navigate('/admin/produtos/novo', {
      state: {
        fromCalculator: {
          name: name.trim(),
          categoryId,
          description: description.trim(),
          price: declaredCents !== null ? roundMoney(declaredCents / 100) : 0,
          madeToOrder,
          productionDays: madeToOrder ? parsedDays : 0,
          trackStock: !madeToOrder,
          stockQuantity: madeToOrder ? 0 : parsedStock,
        },
      },
    });
  };

  const handleOpenMakerWorld = () => {
    onOpenMakerWorld({
      name: name.trim(),
      category: categoryId,
      description: description.trim(),
      price: priceReais,
      costs: appliedCosts ?? snapshot?.costs,
      metadata: importedInfo?.source ?? null,
    });
  };

  return (
    <aside className="p3-panel p3-builder" data-tour="calc-builder" aria-label="Gerar produto no catálogo com o preço calculado">
      <div className="p3-builder-head">
        <h2>Gerar produto no catálogo</h2>
        <p>Use o valor calculado ao lado para cadastrar a peça diretamente na sua vitrine.</p>
      </div>

      {createdProduct ? (
        <div className="p3-import-success" role="status">
          <div className="p3-builder-success-title">
            <CheckCircle2 size={20} aria-hidden="true" />
            <h3>Produto criado com preço declarado</h3>
          </div>
          <p>
            <strong>{createdProduct.name}</strong> foi salvo por{' '}
            <strong>{moduleMoney(Math.round(createdProduct.price * 100))}</strong> (
            {createdProduct.published ? 'publicado na vitrine' : 'salvo como rascunho oculto'}).
          </p>
          <div className="p3-row">
            <Link className="primary-button" to={`/admin/produtos/${createdProduct.id}`}>
              Editar ficha e variações
            </Link>
            <Link className="secondary-button" to="/admin/produtos">
              Abrir catálogo
            </Link>
            <button type="button" className="secondary-button" onClick={resetBuilder}>
              <Plus size={16} aria-hidden="true" /> Calcular nova peça
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className={'p3-builder-status ' + (isConfirmedCalculation ? 'is-ready' : snapshot?.valid ? 'is-preview' : 'is-empty')}>
            <div>
              <small>
                {isConfirmedCalculation
                  ? 'Preço calculado e revisado'
                  : snapshot?.valid
                    ? 'Prévia calculada automaticamente'
                    : 'Aguardando dados na calculadora'}
              </small>
              <strong>{declaredCents !== null ? moduleMoney(declaredCents) : 'R$ —'}</strong>
            </div>
            {snapshot?.baseCents != null && snapshot?.profitCents != null && (
              <small className="p3-builder-internal-note">
                Resumo interno (não vai para o cliente): custo {moduleMoney(snapshot.baseCents)} · lucro est.{' '}
                {moduleMoney(snapshot.profitCents)}
              </small>
            )}
          </div>

          <fieldset className="p3-origin-picker">
            <legend>Origem do modelo (proteção contra direitos autorais)</legend>
            <div className="p3-origin-options" role="radiogroup" aria-label="Origem do modelo">
              <button
                type="button"
                role="radio"
                aria-checked={origin === 'own'}
                className={origin === 'own' ? 'is-selected' : ''}
                onClick={() => {
                  setOrigin('own');
                  setError('');
                }}
              >
                <Box size={16} aria-hidden="true" />
                <span>
                  <strong>Criação própria</strong>
                  <small>Arquivo autoral ou encomendado</small>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={origin === 'makerworld'}
                className={origin === 'makerworld' ? 'is-selected' : ''}
                onClick={() => {
                  setOrigin('makerworld');
                  setError('');
                }}
              >
                <ShieldCheck size={16} aria-hidden="true" />
                <span>
                  <strong>MakerWorld / terceiros</strong>
                  <small>Valida licença e fotos próprias</small>
                </span>
              </button>
            </div>
          </fieldset>

          {origin === 'makerworld' ? (
            <div className="p3-builder-makerworld">
              <div className="p3-license-banner is-warn">
                <AlertTriangle size={18} aria-hidden="true" />
                <div>
                  <strong>Proteção jurídica obrigatória</strong>
                  <p>
                    Modelos do MakerWorld precisam passar pelo Escudo Anti-Copyright para conferir a licença comercial, gerar o crédito ao
                    autor e bloquear publicação sem fotos reais tiradas por você.
                  </p>
                </div>
              </div>
              <button type="button" className="primary-button" onClick={handleOpenMakerWorld}>
                <ShieldCheck size={17} aria-hidden="true" /> Continuar no Escudo Anti-Copyright MakerWorld
              </button>
              <p className="p3-footnote">Os custos e o preço já calculados serão levados automaticamente para o rascunho protegido.</p>
            </div>
          ) : (
            <div className="p3-builder-form">
              {!activeCategories.length && (
                <p className="p3-inline-warning" role="alert">
                  Cadastre ao menos uma categoria ativa antes de criar produtos.{' '}
                  <Link to="/admin/categorias">Criar categoria</Link>
                </p>
              )}

              <label>
                Nome do produto na vitrine
                <input
                  maxLength={200}
                  placeholder="Ex.: Suporte articulado para headset"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <div className="p3-form-grid">
                <label>
                  Categoria
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">Selecione</option>
                    {activeCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Preço declarado (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={priceReais}
                    onChange={(e) => {
                      setPriceReais(e.target.value);
                      setPriceManuallyEdited(true);
                    }}
                  />
                </label>
              </div>

              <div className="p3-chips" role="group" aria-label="Modalidade de entrega da peça">
                <button type="button" aria-pressed={madeToOrder} onClick={() => setMadeToOrder(true)}>
                  Sob encomenda
                </button>
                <button type="button" aria-pressed={!madeToOrder} onClick={() => setMadeToOrder(false)}>
                  Peça pronta (estoque)
                </button>
              </div>

              {madeToOrder ? (
                <label>
                  Prazo de produção (dias úteis)
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={productionDays}
                    onChange={(e) => setProductionDays(e.target.value)}
                  />
                </label>
              ) : (
                <label>
                  Estoque inicial disponível (peças)
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                  />
                </label>
              )}

              <div className="p3-builder-desc-wrap">
                <div className="p3-row">
                  <span>Descrição para o cliente</span>
                  <button
                    type="button"
                    className="p3-text-button"
                    onClick={() =>
                      setDescription(
                        draftProductDescription({
                          name: name.trim() || undefined,
                          material: importedInfo?.source.filaments.map((f) => f.type).filter(Boolean).join(' / ') || 'PLA de alta precisão',
                          hours: snapshot?.costs.hours,
                          madeToOrder,
                          productionDays: Number(productionDays) || 2,
                        }),
                      )
                    }
                  >
                    <Sparkles size={15} aria-hidden="true" /> Sugerir texto seguro
                  </button>
                </div>
                <textarea
                  rows={3}
                  maxLength={1900}
                  placeholder="Descreva tamanho, material e uso. Custos internos e margens nunca são exibidos ao cliente."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="p3-builder-photos">
                <label className="p3-upload-tile">
                  <ImagePlus size={18} aria-hidden="true" />
                  <span>
                    <strong>Adicionar fotos próprias da peça (opcional)</strong>
                    <small>JPG, PNG ou WEBP · até {imageLimit ?? '∞'} foto(s)</small>
                  </span>
                  <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => selectFiles(e.target.files)} />
                </label>
                {previewUrls.length > 0 && (
                  <div className="p3-thumb-strip">
                    {previewUrls.map((entry, idx) => (
                      <div key={entry.url} className="p3-thumb-item">
                        <img src={entry.url} alt={`Foto selecionada ${idx + 1}`} />
                        <button
                          type="button"
                          aria-label={`Remover foto ${entry.file.name}`}
                          onClick={() => setFiles((cur) => cur.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="p3-check">
                <input
                  type="checkbox"
                  checked={publishNow && planUsage.canActivateProduct}
                  disabled={!planUsage.canActivateProduct}
                  onChange={(e) => setPublishNow(e.target.checked)}
                />
                <span>
                  Publicar imediatamente na vitrine
                  {!planUsage.canActivateProduct && ' (limite de produtos ativos do plano atingido — será salvo oculto)'}
                </span>
              </label>

              {error && (
                <p className="p3-error" role="alert">
                  {error}
                </p>
              )}

              <div className="p3-builder-actions">
                <button type="button" className="primary-button" disabled={!canSubmitOwn} onClick={() => void handleGenerateProduct()}>
                  <Plus size={17} aria-hidden="true" />
                  {busy ? 'Gerando produto…' : 'Gerar produto no catálogo'}
                </button>
                <button type="button" className="secondary-button" disabled={busy} onClick={handleOpenFullForm}>
                  <ExternalLink size={16} aria-hidden="true" /> Abrir ficha completa já preenchida
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
}

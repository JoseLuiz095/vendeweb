import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Copy,
  MessageCircle,
  ExternalLink,
  ImagePlus,
  Layers,
  PackageCheck,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStore } from '../contexts/StoreContext';
import { useToast } from '../contexts/ToastContext';
import type { PrintCalculatorSnapshot } from '../modules/components/PrintCalculator';
import { moduleMoney } from '../modules/calculator';
import type { PrintSource } from '../modules/printing3d';
import type { PrintCosts } from '../modules/types';
import type { InventoryItem, OptionGroup, OptionItem, Product } from '../types';
import { roundMoney, slugify } from '../utils/format';
import { createId } from '../utils/id';
import { copyText } from '../utils/clipboard';
import { holdProjectDraft, persistProjectDraft, projectSaveIds, type ProjectDraft, type ProjectSaveIds } from './productProjects';
import type { StlCalculatedPayload } from './StlEstimatorPanel';
import {
  FULFILLMENT_MODE_OPTIONS,
  PRINT_SPEC_PRESETS,
  draftProductDescription,
  extractSuggestedColorNames,
  fulfillmentFieldsForMode,
  isPrintingColorGroup,
  type PrintFulfillmentMode,
  type PrintSpecPreset,
} from './printPresets';

export type CalculatorMakerWorldPrefill = {
  name: string;
  category: string;
  description: string;
  price: string;
  costs?: PrintCosts;
  metadata?: PrintSource | null;
  madeToOrder?: boolean;
  trackStock?: boolean;
  productionDays?: number;
  stockQuantity?: number;
  projectDraft?: ProjectDraft;
};

type Props = {
  snapshot?: PrintCalculatorSnapshot;
  destination: 'catalog' | 'quote';
  onDestinationChange: (destination: 'catalog' | 'quote') => void;
  appliedPriceCents: number | null;
  appliedCosts?: PrintCosts;
  importedInfo?: { filename: string; plateName: string; source: PrintSource };
  stlInfo?: StlCalculatedPayload;
  projectFile?: File;
  inventoryItems?: InventoryItem[];
  onOpenMakerWorld: (prefill: CalculatorMakerWorldPrefill) => void;
  onResetAll?: () => void;
};

export default function CalculatorProductBuilder({
  snapshot,
  destination,
  onDestinationChange,
  appliedPriceCents,
  appliedCosts,
  importedInfo,
  stlInfo,
  projectFile,
  inventoryItems = [],
  onOpenMakerWorld,
  onResetAll,
}: Props) {
  const { products, categories, settings, planUsage, saveProduct, uploadProductImages, reloadAdmin } = useStore();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const activeCategories = useMemo(() => categories.filter((c) => c.active), [categories]);
  const [quoteNote, setQuoteNote] = useState('');
  const [quoteCopyStatus, setQuoteCopyStatus] = useState('');
  const [origin, setOrigin] = useState<'own' | 'makerworld'>('own');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priceReais, setPriceReais] = useState('');
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);
  const [fulfillmentMode, setFulfillmentMode] = useState<PrintFulfillmentMode>('made_to_order');
  const [productionDays, setProductionDays] = useState('2');
  const [stockQuantity, setStockQuantity] = useState('3');
  const [dimensions, setDimensions] = useState('');
  const [optionGroups, setOptionGroups] = useState<OptionGroup[]>([]);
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
    modeLabel: string;
    specsCount: number;
  }>();
  const lock = useRef(false);
  const pendingProject = useRef<{draft:ProjectDraft;ids:ProjectSaveIds;id:string;price:number} | undefined>(undefined);
  const [projectPending,setProjectPending]=useState(false);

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
        : importedInfo.filename
            .replace(/\.(?:gcode\.)?(?:3mf|gcode)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim();
    if (candidate && !name.trim()) {
      setName(candidate.slice(0, 120));
    }
  }, [importedInfo, name]);

  // Suggest product name and dimensions from loaded STL model
  const lastStlKey = useRef('');
  useEffect(() => {
    if (!stlInfo) return;
    const key = `${stlInfo.filename}:${stlInfo.dimensionsLabel}`;
    if (key === lastStlKey.current) return;
    lastStlKey.current = key;
    const candidate = stlInfo.filename
      .replace(/\.stl$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    if (candidate && !name.trim()) {
      setName(candidate.slice(0, 120));
    }
    if (stlInfo.dimensionsLabel) {
      setDimensions(stlInfo.dimensionsLabel);
    }
  }, [stlInfo, name]);

  // Sync calculated price automatically unless manually edited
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

  const suggestedColors = useMemo(() => {
    const rawNames = [
      ...inventoryItems.filter((i) => i.active).map((i) => i.name),
      ...(importedInfo?.source.filaments.map((f) => f.color).filter(Boolean) || []),
    ];
    return extractSuggestedColorNames(rawNames);
  }, [inventoryItems, importedInfo]);

  const activeModeMeta = useMemo(
    () => FULFILLMENT_MODE_OPTIONS.find((m) => m.id === fulfillmentMode) || FULFILLMENT_MODE_OPTIONS[0],
    [fulfillmentMode],
  );

  const imageLimit = planUsage.plan.imageLimitPerProduct;
  const declaredCents =
    priceReais !== '' && Number.isFinite(Number(priceReais)) && Number(priceReais) >= 0
      ? Math.round(Number(priceReais) * 100)
      : null;

  const isConfirmedCalculation = appliedPriceCents !== null || Boolean(snapshot?.valid && snapshot?.reviewed);
  const projectDraft:ProjectDraft = {file:projectFile, calculation: snapshot?.reviewed && snapshot.valid ? {inputs:snapshot.rawCosts,basis:snapshot.basis,quantity:snapshot.units||1,cycles:snapshot.cycles,urgency_bps:snapshot.urgencyBps} : undefined};
  const canSubmitOwn =
    destination === 'catalog' &&
    origin === 'own' &&
    !busy &&
    name.trim().length >= 2 &&
    Boolean(categoryId) &&
    declaredCents !== null &&
    declaredCents <= 100_000_000;

  const addSpecFromPreset = (preset: PrintSpecPreset) => {
    const groupId = createId();
    const sourceItems =
      preset.id === 'color' && suggestedColors.length >= 2
        ? [...suggestedColors.map((colorName) => ({ name: colorName, priceDelta: 0 })), { name: 'Outra cor (combinar)', priceDelta: 0 }]
        : preset.items;

    const nextGroup: OptionGroup = {
      id: groupId,
      storeId: settings.id,
      name: preset.name,
      description: preset.description,
      kind: preset.kind,
      minChoices: preset.minChoices,
      maxChoices: preset.maxChoices,
      active: true,
      sortOrder: (optionGroups.length + 1) * 10,
      items: sourceItems.map((item, idx) => ({
        id: createId(),
        groupId,
        storeId: settings.id,
        name: item.name,
        description: 'description' in item && typeof item.description === 'string' ? item.description : undefined,
        priceDelta: item.priceDelta,
        active: true,
        sortOrder: (idx + 1) * 10,
      })),
    };
    setOptionGroups((cur) => [...cur, nextGroup]);
  };

  const addCustomSpecGroup = () => {
    const groupId = createId();
    const nextGroup: OptionGroup = {
      id: groupId,
      storeId: settings.id,
      name: 'Especificação',
      description: 'Escolha uma opção.',
      kind: 'choice',
      minChoices: 1,
      maxChoices: 1,
      active: true,
      sortOrder: (optionGroups.length + 1) * 10,
      items: [
        { id: createId(), groupId, storeId: settings.id, name: 'Padrão', priceDelta: 0, active: true, sortOrder: 10 },
      ],
    };
    setOptionGroups((cur) => [...cur, nextGroup]);
  };

  const updateSpecGroup = (groupId: string, patch: Partial<OptionGroup>) => {
    setOptionGroups((cur) => cur.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
  };

  const removeSpecGroup = (groupId: string) => {
    setOptionGroups((cur) => cur.filter((g) => g.id !== groupId));
  };

  const addSpecOption = (groupId: string) => {
    setOptionGroups((cur) =>
      cur.map((g) =>
        g.id === groupId
          ? {
              ...g,
              maxChoices: g.kind === 'addon' ? Math.max(g.maxChoices, g.items.length + 1) : 1,
              items: [
                ...g.items,
                {
                  id: createId(),
                  groupId,
                  storeId: settings.id,
                  name: '',
                  priceDelta: 0,
                  active: true,
                  sortOrder: (g.items.length + 1) * 10,
                },
              ],
            }
          : g,
      ),
    );
  };

  const updateSpecOption = (groupId: string, itemId: string, patch: Partial<OptionItem>) => {
    setOptionGroups((cur) =>
      cur.map((g) =>
        g.id === groupId
          ? { ...g, items: g.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)) }
          : g,
      ),
    );
  };

  const removeSpecOption = (groupId: string, itemId: string) => {
    setOptionGroups((cur) =>
      cur.map((g) => (g.id === groupId ? { ...g, items: g.items.filter((item) => item.id !== itemId) } : g)),
    );
  };

  const normalizedGroupsForSave = (): OptionGroup[] | string => {
    const cleaned: OptionGroup[] = [];
    for (const [gIdx, group] of optionGroups.entries()) {
      const trimmedName = group.name.trim();
      if (!trimmedName) return 'Informe o nome de todas as especificações adicionadas.';
      const validItems = group.items
        .filter((it) => it.name.trim().length > 0)
        .map((it, iIdx) => ({
          ...it,
          storeId: settings.id,
          groupId: group.id,
          name: it.name.trim(),
          priceDelta: Number.isFinite(Number(it.priceDelta)) ? roundMoney(Number(it.priceDelta)) : 0,
          sortOrder: (iIdx + 1) * 10,
        }));
      if (validItems.length === 0) {
        return `Adicione pelo menos 1 opção válida em “${trimmedName}” ou remova o grupo.`;
      }
      const isRequiredSingle = group.minChoices > 0;
      cleaned.push({
        ...group,
        storeId: settings.id,
        name: trimmedName,
        minChoices: isRequiredSingle ? 1 : 0,
        maxChoices: isRequiredSingle ? 1 : Math.max(1, validItems.length),
        sortOrder: (gIdx + 1) * 10,
        items: validItems,
      });
    }
    return cleaned;
  };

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

  const resetBuilder = (alsoResetCalculator = false) => {
    setCreatedProduct(undefined);
    pendingProject.current=undefined;setProjectPending(false);
    setName('');
    setDimensions('');
    setQuoteNote('');
    setQuoteCopyStatus('');
    setOptionGroups([]);
    setDescription('');
    setFiles([]);
    setError('');
    setPriceManuallyEdited(false);
    setPriceReais('');
    lastImportedKey.current = '';
    lastStlKey.current = '';
    if (alsoResetCalculator) onResetAll?.();
  };

  const resolvedMaterialLabel =
    stlInfo?.materialLabel ||
    importedInfo?.source.filaments
      .map((f) => f.type)
      .filter(Boolean)
      .join(' / ') ||
    snapshot?.materialLabel || '';

  const quoteUnits = snapshot?.units || 1;
  const quoteReady = Boolean(snapshot?.valid && snapshot.reviewed && declaredCents !== null && declaredCents <= 100_000_000);
  const quoteTotal = (declaredCents ?? 0) * quoteUnits;
  const quoteText = quoteReady ? [
    `*Orçamento de impressão 3D — ${settings.name}*`,
    `Peça: ${name.trim() || 'Impressão personalizada'}`,
    resolvedMaterialLabel ? `Material: ${resolvedMaterialLabel}` : '',
    dimensions.trim() ? `Dimensões: ${dimensions.trim()}` : '',
    `Quantidade: ${quoteUnits} un.`,
    `Valor unitário: ${moduleMoney(declaredCents ?? 0)}`,
    `*Total: ${moduleMoney(quoteTotal)}*`,
    quoteNote.trim(),
    'Se estiver de acordo, me avise para combinarmos a produção.'
  ].filter(Boolean).join('\n') : '';
  useEffect(()=>setQuoteCopyStatus(''),[quoteText]);

  const handleGenerateProduct = async () => {
    if (lock.current || !canSubmitOwn || declaredCents === null) return;
    setError('');

    const active = publishNow && planUsage.canActivateProduct;
    if (publishNow && !planUsage.canActivateProduct) {
      setError(
        `Seu plano permite até ${planUsage.plan.productLimit} produtos ativos. Desmarque a publicação para salvar como rascunho.`,
      );
      return;
    }

    const validatedGroups = normalizedGroupsForSave();
    if (typeof validatedGroups === 'string') {
      setError(validatedGroups);
      return;
    }

    const fulfillment = fulfillmentFieldsForMode(fulfillmentMode, Number(productionDays), Number(stockQuantity));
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
      madeToOrder: fulfillment.madeToOrder,
      productionDays: fulfillment.productionDays,
      stockStatus: fulfillment.stockStatus,
      availabilityStatus: 'available',
      trackStock: fulfillment.trackStock,
      stockQuantity: fulfillment.stockQuantity,
      preparationTimeMinutes: 0,
      sortOrder: 0,
      optionGroups: validatedGroups,
      printingColorItemIds: validatedGroups.some(isPrintingColorGroup) ? null : [],
      variations: [],
      addons: [],
      defaultOrderStatus: 'received',
    };

    lock.current = true;
    setBusy(true);
    try {
      await saveProduct(newProduct, { isNew: true });
      // A failed attachment must never cause a duplicate catalog product.
      setCreatedProduct({
        id: productId,
        name: newProduct.name,
        price,
        published: active,
        modeLabel: activeModeMeta.label,
        specsCount: validatedGroups.length,
      });
      const warnings:string[]=[];
      if (projectDraft.file || projectDraft.calculation) {
        pendingProject.current={draft:projectDraft,ids:projectSaveIds(),id:productId,price:declaredCents};
        setProjectPending(true);
        try{
          await persistProjectDraft(settings.id,productId,declaredCents,projectDraft,pendingProject.current.ids);
          pendingProject.current=undefined;setProjectPending(false);
        }catch(e){warnings.push('Projeto pendente: '+((e as {message?:string})?.message||'falha no envio'));}
      }
      if (files.length > 0) {
        try{await uploadProductImages(productId, files, []);setFiles([]);}
        catch{warnings.push('Fotos pendentes: abra a ficha do produto para enviá-las novamente.');}
      }
      await reloadAdmin({ silent: true, force: true });
      setError(warnings.join(' '));
      if (warnings.length === 0) {
        showToast(`${newProduct.name} salvo no catálogo.`, 'success');
        navigate('/admin/produtos');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o produto no catálogo.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const retryProject = async () => {
    const pending=pendingProject.current;
    if(!pending||lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{await persistProjectDraft(settings.id,pending.id,pending.price,pending.draft,pending.ids);pendingProject.current=undefined;setProjectPending(false);await reloadAdmin({silent:true,force:true});}
    catch(e){setError((e as Error).message||'Não foi possível salvar o projeto.');}
    finally{lock.current=false;setBusy(false);}
  };

  const handleOpenFullForm = () => {
    const validatedGroups = normalizedGroupsForSave();
    const safeGroups = Array.isArray(validatedGroups) ? validatedGroups : [];
    const fulfillment = fulfillmentFieldsForMode(fulfillmentMode, Number(productionDays), Number(stockQuantity));
    navigate('/admin/produtos/novo', {
      state: {
        fromCalculator: {
          name: name.trim(),
          categoryId,
          description: description.trim(),
          price: declaredCents !== null ? roundMoney(declaredCents / 100) : 0,
          madeToOrder: fulfillment.madeToOrder,
          productionDays: fulfillment.productionDays,
          trackStock: fulfillment.trackStock,
          stockQuantity: fulfillment.stockQuantity ?? 0,
          optionGroups: safeGroups,
          projectToken: projectDraft.file||projectDraft.calculation ? holdProjectDraft(settings.id,projectDraft) : undefined,
        },
      },
    });
  };

  const handleSendToCustomQuote = () => {
    const activeCosts = appliedCosts ?? snapshot?.costs;
    navigate('/admin/impressao-3d/orcamentos', {
      state: {
        fromCalculatorQuote: {
          description: name.trim(),
          quantity: snapshot?.units && snapshot.units > 0 ? snapshot.units : 1,
          size: dimensions.trim(),
          material: resolvedMaterialLabel,
          finalReais: priceReais || (snapshot?.finalCents != null ? (snapshot.finalCents / 100).toFixed(2) : ''),
          costs: activeCosts,
          urgent: Boolean(snapshot?.urgent),
        },
      },
    });
  };

  const handleOpenMakerWorld = () => {
    const fulfillment = fulfillmentFieldsForMode(fulfillmentMode, Number(productionDays), Number(stockQuantity));
    onOpenMakerWorld({
      name: name.trim(),
      category: categoryId,
      description: description.trim(),
      price: priceReais,
      costs: appliedCosts ?? snapshot?.costs,
      metadata: importedInfo?.source ?? null,
      projectDraft,
      madeToOrder: fulfillment.madeToOrder,
      trackStock: fulfillment.trackStock,
      productionDays: fulfillment.productionDays,
      stockQuantity: fulfillment.stockQuantity,
    });
  };

  return (
    <aside
      id="p3-builder-panel"
      className="p3-panel p3-builder"
      data-tour="calc-builder"
      aria-label="Gerar produto no catálogo com o preço calculado"
    >
      <div className="p3-builder-head">
        <div>
          <h2>Gerar produto ou orçamento</h2>
          <p>Defina se a peça será vendida em estoque, sob encomenda ou enviada como orçamento único.</p>
        </div>
        <button
          type="button"
          className="p3-text-button p3-builder-clear-btn"
          onClick={() => resetBuilder(true)}
        >
          <RotateCcw size={14} aria-hidden="true" /> Limpar tudo
        </button>
      </div>

      {createdProduct ? (
        <div className="p3-import-success" role="status">
          <div className="p3-builder-success-title">
            <CheckCircle2 size={20} aria-hidden="true" />
            <h3>Produto salvo no catálogo</h3>
          </div>
          <p>
            <strong>{createdProduct.name}</strong> foi cadastrado por{' '}
            <strong>{moduleMoney(Math.round(createdProduct.price * 100))}</strong> · modo{' '}
            <strong>{createdProduct.modeLabel}</strong>
            {createdProduct.specsCount > 0 ? ` · ${createdProduct.specsCount} grupo(s) de especificação` : ''} (
            {createdProduct.published ? 'publicado na vitrine' : 'salvo como rascunho oculto'}).
          </p>
          {projectPending && <div role="status"><p>Produto criado, mas há dados do projeto pendentes. Não é necessário criar outro produto.</p><button type="button" className="primary-button" disabled={busy} onClick={()=>void retryProject()}>Tentar salvar projeto novamente</button></div>}
          {error&&<p role="alert" className="p3-error">{error}</p>}
          <Link to={'/admin/produtos?projeto='+createdProduct.id}>Abrir arquivos e histórico do produto</Link>
          <div className="p3-row">
            <Link className="primary-button" to={`/admin/produtos/${createdProduct.id}`}>
              Editar ficha completa
            </Link>
            <Link className="secondary-button" to="/admin/produtos">
              Abrir catálogo
            </Link>
            <button type="button" className="secondary-button" onClick={() => resetBuilder(true)}>
              <Plus size={16} aria-hidden="true" /> Calcular nova peça do zero
            </button>
          </div>
        </div>
      ) : (
        <>
          <div
            className={
              'p3-builder-status ' +
              (isConfirmedCalculation ? 'is-ready' : snapshot?.valid ? 'is-preview' : 'is-empty')
            }
          >
            <div className="p3-builder-status__price">
              <small>
                {isConfirmedCalculation
                  ? 'Preço calculado e revisado'
                  : snapshot?.valid
                    ? 'Prévia calculada em tempo real'
                    : 'Aguardando peso, tempo e filamento'}
              </small>
              <strong>{declaredCents !== null ? moduleMoney(declaredCents) : 'R$ —'}</strong>
            </div>
            {projectFile&&<p role="status">Arquivo 3D a salvar no catálogo: <strong>{projectFile.name}</strong></p>}
            {snapshot?.baseCents != null && snapshot?.profitCents != null && (
              <small className="p3-builder-internal-note">
                Uso interno (oculto na loja): custo {moduleMoney(snapshot.baseCents)} · lucro est.{' '}
                {moduleMoney(snapshot.profitCents)}/un.
              </small>
            )}
          </div>

          <div className="p3-destination-switch" role="tablist" aria-label="Destino deste cálculo">
            <button
              type="button"
              role="tab"
              aria-selected={destination === 'catalog'}
              className={destination === 'catalog' ? 'is-active' : ''}
              onClick={() => onDestinationChange('catalog')}
            >
              <Box size={15} aria-hidden="true" /> Produto no catálogo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={destination === 'quote'}
              className={destination === 'quote' ? 'is-active' : ''}
              onClick={() => onDestinationChange('quote')}
            >
              <ClipboardList size={15} aria-hidden="true" /> Orçamento para cliente
            </button>
          </div>

          {destination === 'quote' ? (
            <div className="p3-quote-handoff">
              <p>Compartilhe o preço revisado com o cliente ou registre uma proposta na oficina.</p>
              <label>
                Nome / identificação do projeto (opcional)
                <input
                  maxLength={200}
                  placeholder="Ex.: Engrenagem de reposição sob medida"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Dimensões da peça (opcional)
                <input
                  maxLength={120}
                  placeholder="Ex.: 8 × 5 × 3 cm"
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                />
              </label>
              <details className="p3-quote-note">
                <summary>Adicionar prazo ou observação (opcional)</summary>
                <label>Prazo ou observação<input maxLength={200} value={quoteNote} onChange={e=>{setQuoteNote(e.target.value);setQuoteCopyStatus('');}} placeholder="Ex.: Retirada em até 3 dias"/></label>
              </details>
              {quoteReady ? <section className="p3-client-quote-card" aria-label="Prévia do orçamento para cliente">
                <div className="p3-client-quote-head"><ClipboardList size={19} aria-hidden="true"/><span><strong>{settings.name}</strong><small>Orçamento de impressão 3D</small></span></div>
                <strong className="p3-client-quote-name">{name.trim() || 'Impressão personalizada'}</strong>
                {(resolvedMaterialLabel || dimensions.trim()) && <small>{[resolvedMaterialLabel,dimensions.trim()].filter(Boolean).join(' · ')}</small>}
                <div className="p3-client-quote-total"><span>{quoteUnits} un. × {moduleMoney(declaredCents ?? 0)}</span><strong>{moduleMoney(quoteTotal)}</strong></div>
                {quoteNote.trim() && <small>{quoteNote.trim()}</small>}
                <div className="p3-client-quote-actions">
                  <button className="secondary-button" type="button" onClick={async()=>{try{await copyText(quoteText);setQuoteCopyStatus('Mensagem copiada.');}catch{setQuoteCopyStatus('Não foi possível copiar automaticamente. Abra o WhatsApp para compartilhar.');}}}><Copy size={16} aria-hidden="true"/> Copiar mensagem</button>
                  <a className="primary-button" href={`https://wa.me/?text=${encodeURIComponent(quoteText)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true"/> WhatsApp</a>
                </div>
                {quoteCopyStatus && <small role="status">{quoteCopyStatus}</small>}
                <small>Você escolhe o contato e confirma o envio no WhatsApp.</small>
              </section> : <p role="status">Confira o preço e confirme os dados do cálculo para liberar o card de orçamento.</p>}
              <button type="button" className="secondary-button" disabled={!quoteReady} onClick={handleSendToCustomQuote}>
                <ClipboardList size={17} aria-hidden="true" /> Abrir orçamento com estes valores
              </button>
            </div>
          ) : (
            <>
              <fieldset className="p3-origin-picker">
                <legend>Origem do modelo 3D</legend>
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
                    <Box size={17} aria-hidden="true" />
                    <span>
                      <strong>Criação própria / autoral</strong>
                      <small>Publica direto com estoque ou encomenda</small>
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
                    <ShieldCheck size={17} aria-hidden="true" />
                    <span>
                      <strong>MakerWorld / terceiros</strong>
                      <small>Valida licença e foto real antes de publicar</small>
                    </span>
                  </button>
                </div>
              </fieldset>

              {origin === 'makerworld' ? (
                <div className="p3-builder-makerworld">
                  <div className="p3-license-banner is-warn">
                    <AlertTriangle size={18} aria-hidden="true" />
                    <div>
                      <strong>Escudo Anti-Copyright obrigatório</strong>
                      <p>
                        Modelos de terceiros entram como rascunho protegido para validar a licença comercial, gerar
                        crédito ao autor e enviar fotos reais da sua impressão. Depois, na ficha do produto, você também
                        pode alternar entre estoque e encomenda.
                      </p>
                    </div>
                  </div>
                  <button type="button" className="primary-button" onClick={handleOpenMakerWorld}>
                    <ShieldCheck size={17} aria-hidden="true" /> Continuar no Escudo MakerWorld
                  </button>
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

                  <fieldset className="p3-fulfillment-picker">
                    <legend>Regra de negócio: Estoque vs. Sob encomenda</legend>
                    <div className="p3-fulfillment-cards" role="radiogroup" aria-label="Modalidade de entrega e estoque">
                      {FULFILLMENT_MODE_OPTIONS.map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          role="radio"
                          aria-checked={fulfillmentMode === mode.id}
                          className={'p3-fulfillment-card' + (fulfillmentMode === mode.id ? ' is-selected' : '')}
                          onClick={() => setFulfillmentMode(mode.id)}
                        >
                          {mode.id === 'in_stock' ? (
                            <PackageCheck size={17} aria-hidden="true" />
                          ) : mode.id === 'hybrid' ? (
                            <Layers size={17} aria-hidden="true" />
                          ) : (
                            <Clock3 size={17} aria-hidden="true" />
                          )}
                          <div>
                            <strong>{mode.label}</strong>
                            <small>{mode.summary}</small>
                          </div>
                        </button>
                      ))}
                    </div>

                    <p className="p3-rule-explainer">{activeModeMeta.ruleDetail}</p>

                    <div className={fulfillmentMode === 'hybrid' ? 'p3-form-grid' : ''}>
                      {(fulfillmentMode === 'in_stock' || fulfillmentMode === 'hybrid') && (
                        <div>
                          <label>
                            Estoque inicial pronto (peças)
                            <input
                              type="number"
                              min="0"
                              max="100000"
                              value={stockQuantity}
                              onChange={(e) => setStockQuantity(e.target.value)}
                            />
                          </label>
                          {snapshot?.units && snapshot.units > 1 && Number(stockQuantity) !== snapshot.units && (
                            <button
                              type="button"
                              className="p3-text-button"
                              onClick={() => setStockQuantity(String(snapshot.units))}
                            >
                              Usar {snapshot.units} peças da mesa calculada
                            </button>
                          )}
                        </div>
                      )}

                      {(fulfillmentMode === 'made_to_order' || fulfillmentMode === 'hybrid') && (
                        <div>
                          <label>
                            {fulfillmentMode === 'hybrid'
                              ? 'Prazo se o estoque zerar (dias úteis)'
                              : 'Prazo de produção (dias úteis)'}
                            <input
                              type="number"
                              min="1"
                              max="365"
                              value={productionDays}
                              onChange={(e) => setProductionDays(e.target.value)}
                            />
                          </label>
                          <div className="p3-inline-day-chips" role="group" aria-label="Atalhos de prazo em dias">
                            {[1, 2, 3, 5, 7].map((d) => (
                              <button
                                key={d}
                                type="button"
                                className="p3-mini-chip"
                                aria-pressed={Number(productionDays) === d}
                                onClick={() => setProductionDays(String(d))}
                              >
                                {d}d
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </fieldset>

                  <fieldset className="p3-specs-builder">
                    <legend>Especificações da peça (escolhas do cliente)</legend>
                    <p className="p3-specs-hint">
                      Adicione variações de cor, material, escala ou acabamento para o cliente escolher ao comprar:
                    </p>
                    <div className="p3-preset-chips" role="group" aria-label="Adicionar especificação rápida">
                      {PRINT_SPEC_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className="p3-mini-chip p3-add-spec-chip"
                          onClick={() => addSpecFromPreset(preset)}
                        >
                          <Plus size={13} aria-hidden="true" /> {preset.buttonLabel}
                        </button>
                      ))}
                      <button type="button" className="p3-mini-chip p3-add-spec-chip" onClick={addCustomSpecGroup}>
                        <Plus size={13} aria-hidden="true" /> Outra
                      </button>
                    </div>

                    {optionGroups.length > 0 && (
                      <div className="p3-spec-groups-list">
                        {optionGroups.map((group) => (
                          <div key={group.id} className="p3-spec-group-card">
                            <div className="p3-spec-group-head">
                              <input
                                aria-label="Nome da especificação"
                                value={group.name}
                                placeholder="Ex.: Cor"
                                onChange={(e) => updateSpecGroup(group.id, { name: e.target.value })}
                              />
                              <select
                                aria-label={`Regra de escolha para ${group.name || 'especificação'}`}
                                value={group.minChoices > 0 ? 'required' : 'optional'}
                                onChange={(e) => {
                                  const req = e.target.value === 'required';
                                  updateSpecGroup(group.id, {
                                    kind: req ? 'choice' : 'addon',
                                    minChoices: req ? 1 : 0,
                                    maxChoices: req ? 1 : Math.max(1, group.items.length),
                                  });
                                }}
                              >
                                <option value="required">Obrigatória (1 opção)</option>
                                <option value="optional">Opcional / Adicional</option>
                              </select>
                              <button
                                type="button"
                                className="p3-spec-remove-btn"
                                aria-label={`Remover especificação ${group.name}`}
                                onClick={() => removeSpecGroup(group.id)}
                              >
                                <Trash2 size={15} aria-hidden="true" />
                              </button>
                            </div>

                            <div className="p3-spec-items">
                              {group.items.map((item, idx) => (
                                <div key={item.id} className="p3-spec-item-row">
                                  <input
                                    aria-label={`${group.name || 'Opção'} ${idx + 1}`}
                                    placeholder="Ex.: Preto fosco"
                                    value={item.name}
                                    onChange={(e) => updateSpecOption(group.id, item.id, { name: e.target.value })}
                                  />
                                  <label className="p3-spec-delta">
                                    <span>+R$</span>
                                    <input
                                      type="number"
                                      step="0.50"
                                      aria-label={`Acréscimo em reais para ${item.name || `opção ${idx + 1}`}`}
                                      value={item.priceDelta}
                                      onChange={(e) =>
                                        updateSpecOption(group.id, item.id, { priceDelta: Number(e.target.value) })
                                      }
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    className="p3-spec-remove-btn"
                                    disabled={group.items.length <= 1}
                                    aria-label={`Remover opção ${item.name || idx + 1}`}
                                    onClick={() => removeSpecOption(group.id, item.id)}
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                  </button>
                                </div>
                              ))}
                            </div>

                            <button
                              type="button"
                              className="p3-text-button"
                              onClick={() => addSpecOption(group.id)}
                            >
                              <Plus size={14} aria-hidden="true" /> Adicionar opção em {group.name || 'grupo'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </fieldset>

                  <label>
                    Dimensões aproximadas (opcional · vai para a descrição)
                    <input
                      maxLength={120}
                      placeholder="Ex.: 12 × 8 × 4,5 cm"
                      value={dimensions}
                      onChange={(e) => setDimensions(e.target.value)}
                    />
                  </label>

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
                              material: resolvedMaterialLabel,
                              hours: snapshot?.costs.hours,
                              fulfillmentMode,
                              productionDays: Number(productionDays) || 2,
                              dimensions: dimensions.trim() || undefined,
                              specNames: optionGroups.map((g) => g.name.trim()).filter(Boolean),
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
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => selectFiles(e.target.files)}
                      />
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
                      {!planUsage.canActivateProduct &&
                        ' (limite de produtos ativos do plano atingido — será salvo oculto)'}
                    </span>
                  </label>

                  {error && (
                    <p className="p3-error" role="alert">
                      {error}
                    </p>
                  )}

                  <div className="p3-builder-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={!canSubmitOwn}
                      onClick={() => void handleGenerateProduct()}
                    >
                      <Plus size={17} aria-hidden="true" />
                      {busy ? 'Gerando produto…' : 'Gerar produto no catálogo'}
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={handleOpenFullForm}
                    >
                      <ExternalLink size={16} aria-hidden="true" /> Abrir ficha completa já preenchida
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </aside>
  );
}

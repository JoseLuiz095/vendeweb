import CatalogSheet from '../../components/admin/CatalogSheet';
import './ux-task-clarity.css';
import './catalog-quick.css';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ExternalLink, ImagePlus, Plus, ShieldCheck, Star, Trash2, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ImageWithFallback } from '../../components/ui/ImageWithFallback';
import { LoadingState } from '../../components/ui/AsyncState';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { FloatingSaveBar } from '../../components/admin/FloatingSaveBar';
import { inventoryApi } from '../../services/inventoryApi';
import type { InventoryItem } from '../../types';
import { QuickCategorySelect } from '../../components/admin/QuickCategorySelect';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import type { OptionGroup, OptionGroupKind, OptionItem, PartyOrderConfig, Product, ProductImage } from '../../types';
import { currency, slugify } from '../../utils/format';
import { createId } from '../../utils/id';
import { createProductCopy } from '../../utils/productCopy';
import { getBusinessSegment, type BusinessSegment } from '../../segments/businessSegments';
import { useBusinessStatus } from '../../platform/useBusinessStatus';
import { externalModelsApi, type ExternalModel } from '../../printing/externalModels';
import { evaluateExternalCompliance } from '../../printing/licenseCompliance';
import { readProjectDraft, clearProjectDraft, persistProjectDraft, projectSaveIds } from '../../printing/productProjects';
import {
  FULFILLMENT_MODE_OPTIONS,
  PRINT_SPEC_PRESETS,
  fulfillmentFieldsForMode,
  isPrintingColorGroup,
  resolveFulfillmentMode,
  type PrintFulfillmentMode,
} from '../../printing/printPresets';
import '../../printing/printing-office.css';
import { ProductCalculationEditor, calculationPrice, useProductCalculation } from '../../printing/ProductCalculation';
import { productProjectsApi, type ProductCostInput } from '../../printing/productProjects';
const PrintingProductOverview = lazy(() => import('../../printing/PrintingProductOverview'));

const ExternalModelDialog = lazy(() => import('../../printing/ExternalModelDialog'));

type CalculatorPrefillState = {
  fromCalculator?: {
    name?: string;
    categoryId?: string;
    description?: string;
    price?: number;
    madeToOrder?: boolean;
    productionDays?: number;
    trackStock?: boolean;
    stockQuantity?: number;
    optionGroups?: OptionGroup[];
    projectToken?: string;
  };
} | null;

const emptyProduct = (storeId: string, segment: BusinessSegment = 'food'): Product => ({
  id: createId(), storeId, categoryId: '', name: '', slug: '', description: '', price: 0,
  imageUrl: '/assets/placeholder-food.svg', visualEmoji: segment === 'food' ? '🍔' : segment === 'confectionery' ? '🍰' : segment === 'printing3d' ? '🧩' : segment === 'rentals' ? '🎪' : '📦', gallery: [], images: [], featured: false, active: segment !== 'fitness',
  madeToOrder: false, productionDays: 0, stockStatus: 'available', availabilityStatus: 'available',
  trackStock: true, stockQuantity: 0, preparationTimeMinutes: 0, sortOrder: 0,
  optionGroups: [], variations: [], addons: [],
});

const kindLabel: Record<OptionGroupKind, string> = {
  variant: 'Variação / tamanho',
  choice: 'Escolha simples',
  addon: 'Adicional',
  removal: 'Remoção',
};

const productEmojiOptions = ['🍔','🍕','🍟','🌭','🥪','🌮','🍗','🥩','🍖','🥗','🍝','🍜','🍣','🍤','🍚','🥟','🍰','🍫','🍦','🍓','🍌','🥤','☕','🧃'];

type GroupPreset = {
  label: string;
  name: string;
  kind: OptionGroupKind;
  minChoices: number;
  maxChoices: number;
  description: string;
  items: Array<{ name: string; priceDelta: number }>;
};

const groupPresets: GroupPreset[] = [
  {label:'Adicionais',name:'Adicionais',kind:'addon',minChoices:0,maxChoices:4,description:'Escolha até 4 adicionais. Você pode repetir o mesmo adicional.',items:[{name:'Bacon extra',priceDelta:5},{name:'Queijo extra',priceDelta:4},{name:'Ovo',priceDelta:3},{name:'Banana',priceDelta:4}]},
  {label:'Remover ingredientes',name:'Remover ingredientes',kind:'removal',minChoices:0,maxChoices:4,description:'Retire ingredientes sem custo.',items:[{name:'Cebola',priceDelta:0},{name:'Tomate',priceDelta:0},{name:'Alface',priceDelta:0},{name:'Molho',priceDelta:0}]},
  {label:'Tamanho',name:'Tamanho',kind:'variant',minChoices:1,maxChoices:1,description:'Escolha o tamanho.',items:[{name:'Padrão',priceDelta:0},{name:'Grande',priceDelta:8}]},
  {label:'Ponto da carne',name:'Ponto da carne',kind:'choice',minChoices:1,maxChoices:1,description:'Escolha o ponto de preparo.',items:[{name:'Ao ponto',priceDelta:0},{name:'Bem passado',priceDelta:0}]},
];

const newGroup = (storeId: string, index: number): OptionGroup => ({
  id: createId(), storeId, name: '', kind: 'addon', minChoices: 0, maxChoices: 3, active: true,
  sortOrder: (index + 1) * 10, items: [],
});

const newOption = (storeId: string, groupId: string, index: number): OptionItem => ({
  id: createId(), groupId, storeId, name: '', priceDelta: 0, active: true, sortOrder: (index + 1) * 10,
});

// Compatibilidade para produtos que tenham sido salvos durante o rollout
// inicial. Produtos novos usam os campos dedicados da migration de festa;
// grupos técnicos antigos continuam sendo lidos e não aparecem na tela.
const PARTY_CONFIG_GROUP = '__foodweb_party_order_config__';
const defaultPartyConfig = (): PartyOrderConfig => ({
  enabled: false,
  pricePerGram: 0,
  packageWeightGrams: 100,
  minimumPackages: 1,
  leadTimeDays: 2,
  artworkInstructions: '',
});
const isPartyConfigGroup = (group: OptionGroup) => group.name === PARTY_CONFIG_GROUP;
const readPartyConfig = (groups: OptionGroup[]): PartyOrderConfig => {
  const raw = groups.find(isPartyConfigGroup)?.description;
  if (!raw) return defaultPartyConfig();
  try {
    const parsed = JSON.parse(raw) as Partial<PartyOrderConfig>;
    return {
      ...defaultPartyConfig(),
      ...parsed,
      enabled: Boolean(parsed.enabled),
      pricePerGram: Math.max(0, Number(parsed.pricePerGram) || 0),
      packageWeightGrams: Math.max(1, Math.trunc(Number(parsed.packageWeightGrams) || 100)),
      minimumPackages: Math.max(1, Math.trunc(Number(parsed.minimumPackages) || 1)),
      leadTimeDays: Math.max(0, Math.trunc(Number(parsed.leadTimeDays) || 0)),
      artworkInstructions: String(parsed.artworkInstructions || ''),
    };
  } catch {
    return defaultPartyConfig();
  }
};
const productForEditor = (product: Product): Product => ({
  ...structuredClone(product),
  optionGroups: product.optionGroups.filter((group) => !isPartyConfigGroup(group) && group.id !== product.id),
});

const mediaFields = (images: ProductImage[]): Pick<Product, 'images' | 'gallery' | 'imageUrl'> => {
  const primary = images.find((image) => image.isPrimary) || images[0];
  const ordered = primary ? [primary, ...images.filter((image) => image.id !== primary.id)] : [];
  return { images: ordered, gallery: ordered.map((image) => image.url), imageUrl: primary?.url || '/assets/placeholder-food.svg' };
};

export default function ProductForm() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const fromCalculator = !id && !searchParams.get('duplicar')
    ? (location.state as CalculatorPrefillState)?.fromCalculator
    : undefined;
  const duplicateId = id ? null : searchParams.get('duplicar');
  const { products, categories, settings, saveProduct, uploadProductImages, deleteProductImage, setPrimaryImage, reloadAdmin, planUsage, loading } = useStore();
  const {state: business} = useBusinessStatus(settings.id);
  const businessProfile = getBusinessSegment(business?.profile?.primary_segment === 'printing3d' ? 'printing3d' : settings.visualTheme);
  const foodPresentation = businessProfile.id === 'food' || businessProfile.id === 'confectionery';
  const emojiChoices = foodPresentation ? productEmojiOptions : ['📦','🎁','🧩','🔧','🎨','🏷️','🛍️','🎪','🎈','🪑','💡','⭐'];
  const optionPresets: GroupPreset[] = foodPresentation
    ? groupPresets
    : businessProfile.id === 'printing3d'
      ? PRINT_SPEC_PRESETS.filter((preset) => preset.name !== 'Cor').map((p) => ({
          label: p.buttonLabel,
          name: p.name,
          kind: p.kind,
          minChoices: p.minChoices,
          maxChoices: p.maxChoices,
          description: p.description,
          items: p.items.map((it) => ({ name: it.name, priceDelta: it.priceDelta })),
        }))
      : [
          {label:'Tamanho',name:'Tamanho',kind:'variant',minChoices:1,maxChoices:1,description:'Escolha o tamanho.',items:[{name:'Pequeno',priceDelta:0},{name:'Médio',priceDelta:0},{name:'Grande',priceDelta:0}]},
          {label:'Grade Moda (P ao GG)',name:'Tamanho',kind:'variant',minChoices:1,maxChoices:1,description:'Escolha o tamanho da peça.',items:[{name:'P',priceDelta:0},{name:'M',priceDelta:0},{name:'G',priceDelta:0},{name:'GG',priceDelta:0}]},
          {label:'Cor',name:'Cor',kind:'choice',minChoices:1,maxChoices:1,description:'Escolha a cor disponível.',items:[{name:'Branco',priceDelta:0},{name:'Preto',priceDelta:0},{name:'Azul',priceDelta:0}]},
        ];
  const { showToast } = useToast();
  const navigate = useNavigate();
  const existing = products.find((product) => product.id === id && product.storeId === settings.id);
  const duplicateSource = products.find((product) => product.id === duplicateId && product.storeId === settings.id);
  const editorKey = `${settings.id}:${id || 'novo'}:${duplicateId || ''}`;
  const initializedEditorKey = useRef('');
  const makeInitialProduct = () => {
    const base = emptyProduct(settings.id, businessProfile.id);
    if (!fromCalculator) return base;
    return {
      ...base,
      name: fromCalculator.name || '',
      categoryId: fromCalculator.categoryId || '',
      description: fromCalculator.description || '',
      price: fromCalculator.price ?? 0,
      madeToOrder: fromCalculator.madeToOrder ?? true,
      productionDays: fromCalculator.productionDays ?? 2,
      trackStock: fromCalculator.trackStock ?? false,
      stockQuantity: fromCalculator.stockQuantity ?? 0,
      optionGroups: fromCalculator.optionGroups ? structuredClone(fromCalculator.optionGroups) : [],
    };
  };
  const [product, setProduct] = useState<Product>(() => existing ? productForEditor(existing) : duplicateSource ? productForEditor(createProductCopy(duplicateSource, products)) : makeInitialProduct());
  const [partyConfig, setPartyConfig] = useState<PartyOrderConfig>(() => {
    const source = existing || duplicateSource;
    return source?.partyOrderConfig || (source ? readPartyConfig(source.optionGroups) : defaultPartyConfig());
  });
  const [palette, setPalette] = useState<InventoryItem[]>([]);
  const [paletteError, setPaletteError] = useState(false);
  const hasManualColorGroup = product.optionGroups.some(isPrintingColorGroup);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const persistedId = useRef<string | undefined>(undefined);
  const projectIds = useRef(projectSaveIds());
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [optionGroupsOpen, setOptionGroupsOpen] = useState(() => product.optionGroups.length > 0);
  const [externalSource, setExternalSource] = useState<ExternalModel>();
  const [externalReviewOpen, setExternalReviewOpen] = useState(false);
  const printingEdit = businessProfile.id === 'printing3d' && (!business?.profile || business.profile.primary_segment === 'printing3d') && Boolean(existing);
  const calculationState = useProductCalculation(settings.id, printingEdit ? existing?.id : undefined);
  const [stockOverview, setStockOverview] = useState<string>();
  const [calculationEdit, setCalculationEdit] = useState<{ key: string; data: ProductCostInput }>();
  const calculationDraft = printingEdit && calculationEdit?.key === editorKey ? calculationEdit.data : undefined;
  const costSave = useRef<{ key: string; id: string } | undefined>(undefined);

  useEffect(() => {
    if (businessProfile.id !== 'printing3d' || !settings.id) return;
    let current = true;
    setPalette([]);
    setPaletteError(false);
    void inventoryApi.listItems(settings.id, true).then((items) => {
      if (current) setPalette(items.filter((item) => item.printingColorName));
    }).catch(() => { if (current) setPaletteError(true); });
    return () => { current = false; };
  }, [businessProfile.id, settings.id]);

  useEffect(() => {
    // Background catalog refreshes (including image mutations) must not erase
    // fields that the merchant is editing. Hydrate once per route/store only.
    if (initializedEditorKey.current === editorKey || (id && !existing) || (duplicateId && !duplicateSource)) return;
    initializedEditorKey.current = editorKey;
    persistedId.current=undefined; projectIds.current=projectSaveIds();
    const source = existing || duplicateSource;
    setFiles([]);
    if (source) {
      const nextProduct = productForEditor(existing || createProductCopy(source, products));
      setProduct(nextProduct);
      setPartyConfig(source.partyOrderConfig || readPartyConfig(source.optionGroups));
      // Comece recolhido para que o cadastro seja escaneável no celular;
      // o lojista abre apenas o grupo que deseja editar.
      setOpenGroups({});
      setOptionGroupsOpen(nextProduct.optionGroups.length > 0);
    } else {
      setProduct(makeInitialProduct());
      setPartyConfig(defaultPartyConfig());
      setOptionGroupsOpen(false);
    }
  }, [editorKey, id, existing, duplicateId, duplicateSource, products, settings.id, businessProfile.id]);

  useEffect(() => {
    if (businessProfile.id !== 'printing3d' || !existing?.id || !settings.id) {
      setExternalSource(undefined);
      return;
    }
    let active = true;
    void externalModelsApi
      .list(settings.id)
      .then((rows) => {
        if (active) setExternalSource(rows.find((row) => row.product_id === existing.id));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [businessProfile.id, existing?.id, settings.id]);

  useEffect(() => {
    if (!existing || initializedEditorKey.current !== editorKey) return;
    // Images are persisted immediately, unlike the other fields in this form.
    // Merge their server state without replacing the merchant's unsaved draft.
    setProduct((current) => current.id === existing.id ? { ...current, ...mediaFields(structuredClone(existing.images)) } : current);
  }, [existing, editorKey]);

  const externalCompliance = useMemo(
    () => (externalSource ? evaluateExternalCompliance(externalSource, product.images.length > 0) : null),
    [externalSource, product.images.length],
  );

  const imageLimit = planUsage.plan.imageLimitPerProduct;
  const totalImages = product.images.length + files.length;
  const pristineProduct = useMemo(() => existing ? productForEditor(existing) : null, [existing]);
  const hasProductChanges = existing ? JSON.stringify(product) !== JSON.stringify(pristineProduct) : Boolean(product.name.trim() || product.description.trim() || product.categoryId || product.price || product.optionGroups.length || product.images.length || partyConfig.enabled);
  const hasUnsavedChanges = Boolean(calculationDraft) || files.length > 0 || hasProductChanges || JSON.stringify(partyConfig) !== JSON.stringify(existing?.partyOrderConfig || (existing ? readPartyConfig(existing.optionGroups) : defaultPartyConfig()));
  const update = <K extends keyof Product>(key: K, value: Product[K]) => setProduct((current) => ({ ...current, [key]: value }));

  const updateGroup = (groupId: string, patch: Partial<OptionGroup>) => update('optionGroups', product.optionGroups.map((group) => group.id === groupId ? { ...group, ...patch } : group));
  const updateOption = (groupId: string, optionId: string, patch: Partial<OptionItem>) => update('optionGroups', product.optionGroups.map((group) => group.id === groupId ? { ...group, items: group.items.map((item) => item.id === optionId ? { ...item, ...patch } : item) } : group));

  const addGroup = () => {
    const group = newGroup(settings.id, product.optionGroups.length);
    update('optionGroups', [...product.optionGroups, group]);
    setOpenGroups((current) => ({ ...current, [group.id]: true }));
  };

  const addPresetGroup = (preset: GroupPreset) => {
    const groupId = createId();
    const group: OptionGroup = {
      id: groupId,
      storeId: settings.id,
      name: preset.name,
      kind: preset.kind,
      minChoices: preset.minChoices,
      maxChoices: preset.maxChoices,
      description: preset.description,
      active: true,
      sortOrder: (product.optionGroups.length + 1) * 10,
      items: preset.items.map((item, index) => ({
        id: createId(),
        groupId,
        storeId: settings.id,
        name: item.name,
        priceDelta: item.priceDelta,
        active: true,
        sortOrder: (index + 1) * 10,
      })),
    };
    update('optionGroups', [...product.optionGroups, group]);
    setOpenGroups((current) => ({ ...current, [group.id]: true }));
  };

  const removeGroup = (groupId: string) => update('optionGroups', product.optionGroups.filter((group) => group.id !== groupId));
  const addOption = (group: OptionGroup) => updateGroup(group.id, { items: [...group.items, newOption(settings.id, group.id, group.items.length)] });
  const removeOption = (groupId: string, optionId: string) => updateGroup(groupId, { items: product.optionGroups.find((group) => group.id === groupId)?.items.filter((item) => item.id !== optionId) || [] });

  const selectFiles = (list: FileList | null) => {
    if (!list) return;
    const next = Array.from(list);
    if (imageLimit != null && totalImages + next.length > imageLimit) {
      showToast(`Seu plano permite até ${imageLimit} imagens por produto.`, 'error');
      return;
    }
    setFiles((current) => [...current, ...next]);
  };

  const validateGroups = () => {
    for (const group of product.optionGroups) {
      if (!group.name.trim()) return 'Informe o nome de todos os grupos de opções.';
      if (group.minChoices < 0 || group.maxChoices < 1 || group.minChoices > group.maxChoices) return `Revise os limites do grupo “${group.name}”.`;
      if (group.maxChoices === 1 && group.minChoices > 1) return `O grupo “${group.name}” aceita apenas uma escolha.`;
      const names = group.items.filter((item) => item.name.trim());
      if (!names.length) return `Adicione pelo menos uma opção ao grupo “${group.name}”.`;
      if (group.minChoices > names.length) return `O grupo “${group.name}” exige mais escolhas do que possui opções.`;
      if (group.kind === 'removal' && group.items.some((item) => item.priceDelta !== 0)) return `Remoções do grupo “${group.name}” devem ter preço R$ 0,00.`;
    }
    return '';
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const fitnessDraft = businessProfile.id === 'fitness';
    const activationConsumesSlot = !fitnessDraft && product.active && !persistedId.current && (!existing || !existing.active);
    if (activationConsumesSlot && !planUsage.canActivateProduct) {
      showToast(`Seu plano permite até ${planUsage.plan.productLimit} produtos ativos.`, 'error');
      return;
    }
    if (product.promotionalPrice != null && product.promotionalPrice > product.price) {
      showToast('O preço promocional não pode ser maior que o preço normal.', 'error');
      return;
    }
    const groupError = validateGroups();
    if (groupError) { setOptionGroupsOpen(true); showToast(groupError, 'error'); return; }

    if (calculationDraft) {
      try { calculationPrice(calculationDraft); }
      catch (error) { showToast((error as Error).message, 'error'); return; }
    }
    setSaving(true);
    try {
      const normalized: Product = {
        ...product,
        storeId: settings.id,
        active: fitnessDraft ? false : product.active,
        slug: product.slug || slugify(product.name),
        // O preço da venda normal é independente da modalidade evento.
        price: product.price,
        preparationTimeMinutes: Math.max(0, Math.trunc(product.preparationTimeMinutes || 0)),
        trackStock: product.trackStock,
        stockQuantity: product.trackStock ? Math.max(0, Math.trunc(product.stockQuantity ?? 0)) : undefined,
        printingColorItemIds: businessProfile.id === 'printing3d'
          ? hasManualColorGroup ? null : product.printingColorItemIds ?? []
          : product.printingColorItemIds,
        optionGroups: product.optionGroups.map((group, groupIndex) => ({
          ...group,
          storeId: settings.id,
          name: group.name.trim(),
          sortOrder: (groupIndex + 1) * 10,
          items: group.items.filter((item) => item.name.trim()).map((item, itemIndex) => ({ ...item, storeId: settings.id, groupId: group.id, name: item.name.trim(), priceDelta: group.kind === 'removal' ? 0 : item.priceDelta, sortOrder: (itemIndex + 1) * 10 })),
        })),
        partyOrderConfig: partyConfig.enabled ? partyConfig : undefined,
      };
      if (!calculationDraft || !existing || hasProductChanges || JSON.stringify(partyConfig) !== JSON.stringify(existing.partyOrderConfig || readPartyConfig(existing.optionGroups))) {
        await saveProduct(normalized, { isNew: !existing && persistedId.current!==normalized.id });
      }
      if(!existing) persistedId.current=normalized.id;
      if (calculationDraft) {
        // The commercial form saves first; record the reviewed calculation against
        // the resulting catalog price without a second price mutation.
        const cents = Math.round(normalized.price * 100);
        const key = JSON.stringify([editorKey, calculationDraft, cents]);
        if (costSave.current?.key !== key) costSave.current = {key, id: createId()};
        try {
          await productProjectsApi.saveCost(settings.id, normalized.id, calculationDraft, cents, cents, false, costSave.current.id);
          setCalculationEdit(undefined);
          costSave.current = undefined;
          calculationState.reload();
        } catch (error) {
          throw new Error('O cálculo não foi registrado. As eventuais mudanças comerciais já foram salvas. Tente salvar novamente. ' + (error instanceof Error ? error.message : ''));
        }
      }
      if (businessProfile.id==='printing3d' && fromCalculator?.projectToken) {
        const draft=readProjectDraft(settings.id,fromCalculator.projectToken);
        if(draft) {
          await persistProjectDraft(settings.id,normalized.id,Math.round(normalized.price*100),draft,projectIds.current);
          clearProjectDraft(settings.id,fromCalculator.projectToken);
        }
      }
      if (files.length) { const images = await uploadProductImages(normalized.id, files, normalized.images); setProduct((current) => ({ ...current, ...mediaFields(images) })); setFiles([]); }
      showToast(existing ? 'Produto atualizado.' : 'Produto cadastrado.', 'success');
      navigate('/admin/produtos');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao salvar produto.', 'error');
    } finally { setSaving(false); }
  };

  const removeImage = async (image: ProductImage) => {
    if (!confirm('Excluir esta imagem?')) return;
    try {
      await deleteProductImage(image);
      setProduct((current) => {
        let images = current.images.filter((item) => item.id !== image.id);
        if (image.isPrimary && images.length && !images.some((item) => item.isPrimary)) images = images.map((item, index) => ({ ...item, isPrimary: index === 0 }));
        return { ...current, ...mediaFields(images) };
      });
      showToast('Imagem removida.', 'success');
    }
    catch (error) { showToast(error instanceof Error ? error.message : 'Erro ao remover imagem.', 'error'); }
  };

  const primary = async (image: ProductImage) => {
    try { await setPrimaryImage(product.id, image.id); setProduct((current) => ({ ...current, ...mediaFields(current.images.map((item) => ({ ...item, isPrimary: item.id === image.id }))) })); showToast('Imagem principal atualizada.', 'success'); }
    catch (error) { showToast(error instanceof Error ? error.message : 'Erro ao definir imagem.', 'error'); }
  };

  if (loading) return <LoadingState label="Carregando produto..."/>;
  if (id && !existing) return <div className="admin-card"><h2>Produto não encontrado</h2><Link to="/admin/produtos">Voltar</Link></div>;
  if (duplicateId && !duplicateSource) return <div className="admin-card"><h2>Produto para duplicar não encontrado</h2><p>Abra a cópia a partir do catálogo da loja selecionada.</p><Link to="/admin/produtos">Voltar ao catálogo</Link></div>;

  return <>
    <div className="admin-page-title"><div><Link to="/admin/produtos" className="back-link"><ArrowLeft size={16}/>Produtos</Link><h1>{printingEdit ? 'Editar peça' : existing ? 'Editar produto' : duplicateSource ? 'Duplicar produto' : 'Novo produto'}</h1><p>{duplicateSource ? 'Revise a cópia antes de salvar. Ela começa oculta, sem estoque, reservas, imagens ou código interno. As opções são independentes do produto original.' : printingEdit ? 'Dados da peça, cálculo de impressão, preço e opções na mesma ficha.' : 'Comece com nome, categoria, preço e foto. Descrição, regras de encomenda e opções ficam em grupos separados abaixo.'}</p></div></div>
    {fromCalculator?.projectToken && !readProjectDraft(settings.id,fromCalculator.projectToken) && !persistedId.current && <p role="status" className="admin-card">O arquivo ou cálculo da sessão anterior não está mais disponível. Após salvar, abra Projeto 3D e custos no catálogo para anexar o original e registrar uma revisão.</p>}
    {fromCalculator && <div className="admin-card p3-calc-prefill-banner" role="status"><strong>Preço e dados preenchidos pela Calculadora 3D.</strong><span> Revise o nome, a categoria e adicione suas fotos antes de salvar.</span></div>}
    {externalSource && externalCompliance && (
      <section className="admin-card p3-product-shield-card" aria-label="Escudo Anti-Copyright — Origem MakerWorld">
        <div className="p3-row">
          <div>
            <strong><ShieldCheck size={17} aria-hidden="true" /> Origem MakerWorld · Escudo Anti-Copyright ({externalCompliance.completedCount}/5)</strong>
            <p className="muted">
              Autor: {externalSource.author || 'não informado'} · Licença: {externalSource.license_name || 'não informada'} ·{' '}
              <a href={externalSource.source_url} target="_blank" rel="noreferrer">Abrir modelo original <ExternalLink size={13} aria-hidden="true" /></a>
            </p>
            {externalCompliance.expiredReview && (
              <p className="p3-inline-warning"><AlertTriangle size={15} aria-hidden="true" /> Conferência da autorização vencida. Revise a vigência da licença comercial.</p>
            )}
          </div>
          <button type="button" className="secondary-button" onClick={() => setExternalReviewOpen(true)}>
            Revisar permissão e liberar publicação
          </button>
        </div>
        <ul className="p3-product-shield-list">
          {externalCompliance.items.map((item) => (
            <li key={item.id} className={item.ok ? 'is-ok' : 'is-pending'}>
              {item.ok ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </section>
    )}
    {!id && !duplicateId && !fromCalculator && ['food','confectionery','retail','florist'].includes(businessProfile.id) &&
      <CatalogSheet key={settings.id} store={settings.id} categories={categories} products={products}
        disabled={loading || saving || hasUnsavedChanges || product.storeId!==settings.id || !!product.categoryId || !!product.price}
        apply={row=>setProduct(current=>({...current,...row,active:false}))}/>}
    <form id="product-form" className="admin-form-layout" onSubmit={submit} onInvalid={(event) => { const section = (event.target as HTMLElement).closest('details'); if (section) section.open = true; }}>
      <section className="admin-card form-section">
        <div className="admin-card__header"><div><span className="eyebrow">INFORMAÇÕES</span><h2>Dados principais</h2><p>Comece pelo nome, categoria e preço. Os detalhes opcionais ficam abaixo.</p></div></div>
        <div className="form-grid">
          <label className="full">Nome do produto<input required value={product.name} onChange={(event) => update('name', event.target.value)} placeholder={`Ex.: ${businessProfile.examples[0]}`}/></label>
          <QuickCategorySelect required value={product.categoryId} onChange={id => update('categoryId', id)} disabled={saving}/>
          <label>Preço da venda normal<input required type="number" inputMode="decimal" min="0" step="0.01" value={product.price} onChange={(event) => update('price', Number(event.target.value))}/></label>
          <label>Status<select value={product.availabilityStatus} onChange={(event) => update('availabilityStatus', event.target.value as Product['availabilityStatus'])}><option value="available">Disponível</option><option value="unavailable">Indisponível temporariamente</option><option value="sold_out">Esgotado</option></select></label>
          {businessProfile.id === 'printing3d' ? (
            <div className="full p3-product-form-fulfillment">
              <fieldset className="p3-fulfillment-picker">
                <legend>Como esta peça será vendida?</legend>
                <div className="p3-fulfillment-cards" role="radiogroup" aria-label="Forma de venda da peça">
                  {FULFILLMENT_MODE_OPTIONS.map((modeOpt) => {
                    const currentMode = resolveFulfillmentMode(product);
                    return (
                      <button
                        key={modeOpt.id}
                        type="button"
                        role="radio"
                        aria-checked={currentMode === modeOpt.id}
                        className={'p3-fulfillment-card' + (currentMode === modeOpt.id ? ' is-selected' : '')}
                        onClick={() => {
                          const next = fulfillmentFieldsForMode(
                            modeOpt.id as PrintFulfillmentMode,
                            product.productionDays || 2,
                            product.stockQuantity ?? 0,
                          );
                          setProduct((cur) => ({
                            ...cur,
                            madeToOrder: next.madeToOrder,
                            trackStock: next.trackStock,
                            productionDays: next.productionDays,
                          }));
                        }}
                      >
                        <div>
                          <strong>{modeOpt.label}</strong>
                          <small>{modeOpt.summary}</small>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="p3-rule-explainer">
                  {FULFILLMENT_MODE_OPTIONS.find((m) => m.id === resolveFulfillmentMode(product))?.ruleDetail}
                </p>
                <div className="form-grid">
                  {product.trackStock && (
                    <div className="stock-physical-summary">
                      <label>
                        {existing?.trackStock ? 'Estoque físico atual (peças)' : 'Estoque físico inicial (peças)'}
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1"
                          value={existing?.trackStock ? existing.stockQuantity ?? 0 : product.stockQuantity ?? 0}
                          onChange={(event) =>
                            update('stockQuantity', Math.max(0, Math.trunc(Number(event.target.value) || 0)))
                          }
                          readOnly={Boolean(existing?.trackStock)}
                        />
                      </label>
                      {existing?.trackStock ? (
                        <small className="muted">
                          {-Number(existing.stockReservedQuantity || 0)} reservado(s) ·{' '}
                          {Number(existing.stockQuantity || 0) - Number(existing.stockReservedQuantity || 0)}{' '}
                          disponível(is). Para ajustar unidades prontas com histórico, use{' '}
                          <button type="button" className="secondary-button" onClick={()=>setStockOverview(editorKey)}>Ajustar estoque</button>.
                        </small>
                      ) : (
                        <small className="muted">
                          O saldo disponível começa igual ao físico informado aqui e registra a entrada automaticamente ao salvar.
                        </small>
                      )}
                    </div>
                  )}
                  {product.madeToOrder && (
                    <label>
                      {product.trackStock ? 'Prazo se o estoque zerar (dias úteis)' : 'Prazo de produção (dias úteis)'}
                      <input
                        type="number"
                        min="1"
                        max="365"
                        step="1"
                        value={product.productionDays || 2}
                        onChange={(event) =>
                          update('productionDays', Math.max(1, Math.min(365, Math.trunc(Number(event.target.value) || 1))))
                        }
                      />
                    </label>
                  )}
                </div>
              </fieldset>
            </div>
          ) : (
            <>
              <label className="switch-row full"><span><strong>{businessProfile.id === 'rentals' ? 'Controlar estoque físico separado da agenda' : 'Controlar estoque deste produto'}</strong><small>{businessProfile.id === 'rentals' ? 'Para locação por data, deixe desativado e defina as unidades iguais em Módulos → Aluguel.' : 'Ative para itens físicos. Serviços e produtos digitais podem ficar sem controle de quantidade.'}</small></span><input type="checkbox" checked={product.trackStock} onChange={(event) => update('trackStock', event.target.checked)} /></label>
              {product.trackStock && <div className="stock-physical-summary"><label>{existing ? 'Estoque físico atual' : 'Estoque físico inicial'}<input type="number" inputMode="numeric" min="0" step="1" value={product.stockQuantity ?? 0} onChange={(event) => update('stockQuantity', Math.max(0, Math.trunc(Number(event.target.value) || 0)))} readOnly={Boolean(existing)}/></label>{existing ? <small className="muted">{-Number(existing.stockReservedQuantity || 0)} reservado(s) · {Number(existing.stockQuantity || 0) - Number(existing.stockReservedQuantity || 0)} disponível(is). Para ajustar o saldo físico e registrar o motivo, use <Link to="/admin/estoque">Estoque e insumos</Link>.</small> : <small className="muted">O disponível começa igual ao físico. Pedidos pendentes são descontados automaticamente; produtos sem saldo poderão ser agendados conforme as regras da loja.</small>}</div>}
              {product.trackStock && businessProfile.id !== 'rentals' && businessProfile.id !== 'fitness' && <>
                <label className="switch-row full"><span><strong>Venda normal: aceitar encomendas quando zerar</strong><small>Desativado: o produto fica esgotado no catálogo comum. Ativado: o cliente pode agendar a produção. Não altera a configuração de eventos.</small></span><input type="checkbox" checked={product.madeToOrder} onChange={event => setProduct(current => ({...current, madeToOrder: event.target.checked, productionDays: event.target.checked ? Math.max(1, current.productionDays || 1) : 0}))}/></label>
                {product.madeToOrder && <label>Prazo mínimo de produção (dias)<input type="number" min="1" max="365" step="1" value={product.productionDays || 1} onChange={event => update('productionDays', Math.max(1, Math.min(365, Math.trunc(Number(event.target.value) || 1))))}/></label>}
              </>}
            </>
          )}
        </div>

        {printingEdit && <ProductCalculationEditor state={calculationState} draft={calculationDraft}
          onChange={data => setCalculationEdit(data ? {key: editorKey, data} : undefined)}
          onUsePrice={price => update('price', price)}/>}
        <SmoothCollapse
          className="catalog-disclosure"
          variant="bare"
          keepMounted
          title="Descrição e divulgação"
          summary="Descrição, promoção, código interno e visual sem foto"
        >
          <div className="catalog-disclosure__body"><div className="form-grid">
          <label>Código interno<input value={product.internalCode || ''} onChange={(event) => update('internalCode', event.target.value)} placeholder={businessProfile.id === 'rentals' ? 'Ex.: PULA01' : 'Ex.: XB001'}/></label>
          <label className="full product-emoji-field-v060"><span>Visual sem foto</span><div className="product-emoji-input-v060"><input value={product.visualEmoji || ''} onChange={(event) => update('visualEmoji', event.target.value.slice(0, 16))} placeholder={foodPresentation ? 'Ex.: 🍔' : businessProfile.id === 'rentals' ? 'Ex.: 🎪' : 'Ex.: 📦'}/><div className="product-emoji-picker-v060" role="group" aria-label="Sugestões de emoji">{emojiChoices.map((emoji) => <button type="button" key={emoji} className={product.visualEmoji === emoji ? 'selected' : ''} onClick={() => update('visualEmoji', emoji)}>{emoji}</button>)}</div></div><small>Se o produto não tiver imagem, a VendeWeb usa este emoji no {businessProfile.catalogLabel.toLowerCase()}.</small></label>
          <label>Preço promocional<input type="number" min="0" step="0.01" value={product.promotionalPrice ?? ''} onChange={(event) => update('promotionalPrice', event.target.value ? Number(event.target.value) : undefined)}/></label>
          <label className="full">Descrição (opcional)<textarea aria-label="Descrição (opcional)" rows={3} value={product.description} onChange={(event) => update('description', event.target.value)} placeholder="Informações que ajudam o cliente a escolher."/></label>
        </div>

          </div>
        </SmoothCollapse>

        <SmoothCollapse
          className="catalog-disclosure"
          variant="bare"
          keepMounted
          title={businessProfile.id === 'printing3d' ? 'Pedidos da peça' : businessProfile.id === 'rentals' ? 'Regras e agenda de locação' : 'Eventos e personalização'}
          summary={partyConfig.enabled ? `Encomenda por peso · mínimo ${partyConfig.minimumPackages} pacote(s)` : businessProfile.id === 'printing3d' ? 'Status inicial ao registrar pedido' : businessProfile.id === 'rentals' ? 'Montagem, instalação e status inicial ao receber agendamento' : 'Preparo, status inicial e encomendas por peso'}
        >
          <div className="catalog-disclosure__body"><div className="form-grid">
          {businessProfile.id !== 'printing3d' && <label>{businessProfile.id === 'rentals' ? 'Tempo adicional de montagem/instalação (min)' : 'Tempo adicional de preparo (min)'}<input type="number" min="0" step="1" value={product.preparationTimeMinutes} onChange={(event) => update('preparationTimeMinutes', Number(event.target.value))}/></label>}
          <label>Status inicial do pedido<select value={product.defaultOrderStatus || 'received'} onChange={(event) => update('defaultOrderStatus', event.target.value as Product['defaultOrderStatus'])}><option value="received">Recebido</option><option value="confirmed">Confirmado</option><option value="preparing">{businessProfile.id === 'rentals' ? 'Em montagem / separação' : businessProfile.id === 'printing3d' ? 'Em produção' : 'Em preparo'}</option><option value="ready">Pronto</option><option value="out_for_delivery">{businessProfile.id === 'rentals' ? 'Saiu para instalação' : 'Saiu para entrega'}</option></select><small>Usado como sugestão em lançamentos deste produto. Pedidos existentes não são alterados.</small></label>
          {((businessProfile.id !== 'printing3d' && businessProfile.id !== 'rentals') || partyConfig.enabled) && <div className="party-order-editor full">
            <label className="switch-row"><span><strong>Exibir em Pedidos para eventos</strong><small>Adiciona uma forma de compra exclusiva para eventos, sem alterar a venda normal. Configure gramatura, preço e antecedência próprios.</small></span><input type="checkbox" checked={partyConfig.enabled} onChange={(event) => setPartyConfig((current) => ({ ...current, enabled: event.target.checked }))} /></label>
            {partyConfig.enabled && <div className="form-grid party-order-editor__fields">
              <label>Preço por grama (R$)<input type="number" min="0" step="0.001" value={partyConfig.pricePerGram || ''} onChange={(event) => setPartyConfig((current) => ({ ...current, pricePerGram: Math.max(0, Number(event.target.value) || 0) }))}/><small>Ex.: 0,08 para R$ 8,00 a cada 100 g.</small></label>
              <label>Peso de cada pacote (g)<input type="number" min="1" step="1" value={partyConfig.packageWeightGrams} onChange={(event) => setPartyConfig((current) => ({ ...current, packageWeightGrams: Math.max(1, Math.trunc(Number(event.target.value) || 1)) }))}/></label>
              <label>Mínimo de pacotes<input type="number" min="1" step="1" value={partyConfig.minimumPackages} onChange={(event) => setPartyConfig((current) => ({ ...current, minimumPackages: Math.max(1, Math.trunc(Number(event.target.value) || 1)) }))}/></label>
              <label>Antecedência mínima (dias)<input type="number" min="0" step="1" value={partyConfig.leadTimeDays} onChange={(event) => setPartyConfig((current) => ({ ...current, leadTimeDays: Math.max(0, Math.trunc(Number(event.target.value) || 0)) }))}/></label>
              <label className="full">Arte ou referência da festa<textarea rows={3} value={partyConfig.artworkInstructions} onChange={(event) => setPartyConfig((current) => ({ ...current, artworkInstructions: event.target.value }))} placeholder="Ex.: informe tema, cores e data. Para detalhes, fale com a loja pelo Instagram."/><small>O cliente verá essa orientação no produto e poderá enviar os detalhes pelo Instagram.</small></label>
            </div>}
          </div>}
          </div></div>
        </SmoothCollapse>

        <SmoothCollapse
          id="product-option-groups"
          className="catalog-disclosure"
          variant="bare"
          open={optionGroupsOpen}
          onOpenChange={setOptionGroupsOpen}
          keepMounted
          title={businessProfile.id === 'printing3d' ? 'Especificações e opções da peça' : 'Opções do produto'}
          summary={product.optionGroups.length ? `${product.optionGroups.length} grupo(s) de personalização` : businessProfile.id === 'printing3d' ? 'Cor, material, escala e acabamento para o cliente escolher' : 'Tamanhos, escolhas e adicionais, quando necessários'}
        >
          <div className="catalog-disclosure__body">
        <div className="subform-section">
          <div className="subform-title"><div><span className="eyebrow">PERSONALIZAÇÃO</span><h3>Grupos de opções</h3><p className="muted">{foodPresentation ? 'Configure tamanho, ponto de preparo, adicionais e remoções.' : businessProfile.id === 'florist' ? 'Configure tamanho do arranjo, embalagem e cartão do presente.' : businessProfile.id === 'printing3d' ? 'Configure material, cor e acabamento da peça.' : 'Configure tamanhos, cores, escolhas e serviços adicionais.'}</p></div><button type="button" className="secondary-button" onClick={addGroup}><Plus size={16}/>Adicionar grupo</button></div>
          <div className="option-preset-bar-v060"><span>Adicionar rapidamente:</span><div>{optionPresets.map((preset) => <button type="button" key={preset.label} onClick={() => addPresetGroup(preset)}><Plus size={14}/>{preset.label}</button>)}</div></div>
          {businessProfile.id === 'printing3d' && <fieldset className="admin-card">
            <legend>Cores da loja</legend>
            {hasManualColorGroup ? <p>Este produto usa um grupo de cor próprio. Remova ou inative esse grupo para usar as cores cadastradas nos insumos.</p> : <>
              <p>Sem marcações, todas as cores ativas da loja ficam disponíveis. Marque apenas as cores que deseja oferecer nesta peça.</p>
              {paletteError && <p role="alert">Não foi possível carregar as cores da loja.</p>}
              {palette.map((item) => {
                const selected = product.printingColorItemIds ?? [];
                return <label key={item.id} className="switch-row">
                  <span>{item.printingColorName}{item.printingColorName !== item.name ? ` · ${item.name}` : ''}
                    {(!item.active || item.printingColorOffered === false) && ' (inativa na compra)'}</span>
                  <input type="checkbox" checked={selected.includes(item.id)}
                    onChange={(event) => update('printingColorItemIds', event.target.checked
                      ? [...selected, item.id] : selected.filter((id) => id !== item.id))}/>
                </label>;
              })}
            </>}
            <Link to="/admin/estoque">Gerenciar cores nos insumos</Link>
          </fieldset>}
                    {product.optionGroups.length === 0 ? <div className="option-builder-empty"><p>Este produto não possui personalizações.</p><button type="button" className="secondary-button" onClick={addGroup}><Plus size={16}/>Criar primeiro grupo</button></div> : <div className="option-builder-list">
            {product.optionGroups.map((group) => <section className="option-builder-group" key={group.id}>
              <header><button type="button" className="option-builder-toggle" aria-expanded={Boolean(openGroups[group.id])} onClick={() => setOpenGroups((current) => ({ ...current, [group.id]: !current[group.id] }))}><ChevronDown size={17} className={openGroups[group.id] ? 'is-open' : ''}/><strong>{group.name || 'Novo grupo'}</strong><span>{kindLabel[group.kind]} · {group.minChoices}-{group.maxChoices} escolha(s)</span></button><button type="button" className="row-delete" onClick={() => removeGroup(group.id)} aria-label="Excluir grupo"><Trash2 size={16}/></button></header>
              {openGroups[group.id] && <div className="option-builder-body">
                <div className="form-grid option-group-config">
                  <label>Nome do grupo<input value={group.name} onChange={(event) => updateGroup(group.id, { name: event.target.value })} placeholder="Ex.: Adicionais"/></label>
                  <label>Tipo<select value={group.kind} onChange={(event) => { const kind = event.target.value as OptionGroupKind; updateGroup(group.id, { kind, ...(kind === 'variant' || kind === 'choice' ? { maxChoices: 1, minChoices: 1 } : kind === 'removal' ? { minChoices: 0, maxChoices: Math.max(1, group.items.length || 4) } : {}) }); }}><option value="variant">Variação / tamanho</option><option value="choice">Escolha simples</option><option value="addon">Adicional</option><option value="removal">Remoção</option></select></label>
                  <label>Mínimo<input type="number" min="0" value={group.minChoices} onChange={(event) => updateGroup(group.id, { minChoices: Math.max(0, Number(event.target.value)) })}/></label>
                  <label>Máximo<input type="number" min="1" value={group.maxChoices} onChange={(event) => updateGroup(group.id, { maxChoices: Math.max(1, Number(event.target.value)) })}/></label>
                  <label className="full">Orientação ao cliente<input value={group.description || ''} onChange={(event) => updateGroup(group.id, { description: event.target.value })} placeholder="Ex.: Escolha até 3 adicionais"/></label>
                </div>
                <div className="option-builder-items">
                  <div className="option-builder-items__head"><strong>Opções</strong><button type="button" className="secondary-button" onClick={() => addOption(group)}><Plus size={15}/>Adicionar opção</button></div>
                  {group.items.length === 0 && <p className="muted">Adicione pelo menos uma opção.</p>}
                  {group.items.map((item, index) => <div className="variation-row option-item-row option-item-row-v060" key={item.id}>
                    <input aria-label={`Opção ${index + 1}`} value={item.name} onChange={(event) => updateOption(group.id, item.id, { name: event.target.value })} placeholder={foodPresentation ? (group.kind === 'removal' ? 'Ex.: Cebola' : 'Ex.: Bacon') : businessProfile.id === 'florist' ? 'Ex.: Papel kraft' : businessProfile.id === 'printing3d' ? 'Ex.: PLA branco' : 'Ex.: Azul'}/>
                    <input className="option-item-description-v060" aria-label={`Descrição da opção ${index + 1}`} value={item.description || ''} onChange={(event) => updateOption(group.id, item.id, { description: event.target.value })} placeholder="Descrição opcional"/>
                    <div className="money-input"><span>R$</span><input aria-label={`Preço da opção ${index + 1}`} type="number" step="0.01" disabled={group.kind === 'removal'} value={group.kind === 'removal' ? 0 : item.priceDelta} onChange={(event) => updateOption(group.id, item.id, { priceDelta: Number(event.target.value) })}/></div>
                    <label className="mini-check"><input type="checkbox" checked={item.active} onChange={(event) => updateOption(group.id, item.id, { active: event.target.checked })}/>Ativa</label>
                    <button type="button" className="row-delete" onClick={() => removeOption(group.id, item.id)}><Trash2 size={16}/></button>
                  </div>)}
                </div>
              </div>}
            </section>)}
          </div>}
        </div>

          </div>
        </SmoothCollapse>

        <div className="subform-section"><div className="subform-title"><div><span className="eyebrow">IMAGENS</span><h3>Galeria do produto</h3></div><span className="muted">{totalImages}/{imageLimit ?? '∞'} imagens</span></div><p className="product-media-note-v060">Imagem tem prioridade. Sem imagem cadastrada, o emoji escolhido acima aparece automaticamente para o cliente.</p><label className="upload-drop"><ImagePlus size={24}/><strong>Selecionar imagens</strong><span>JPG, PNG ou WEBP · até 5 MB cada</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(event) => selectFiles(event.target.files)}/></label>{files.length > 0 && <div className="pending-files">{files.map((file, index) => <span key={`${file.name}-${index}`}>{file.name}<button type="button" onClick={() => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={14}/></button></span>)}</div>}{product.images.length > 0 && <div className="image-admin-grid">{product.images.map((image) => <article key={image.id} className={image.isPrimary ? 'is-primary' : ''}><ImageWithFallback src={image.url} alt={image.altText || product.name}/><div><button type="button" onClick={() => void primary(image)} title="Definir como principal"><Star size={16}/>{image.isPrimary ? 'Principal' : 'Tornar principal'}</button><button type="button" onClick={() => void removeImage(image)} title="Excluir imagem"><Trash2 size={16}/></button></div></article>)}</div>}</div>
      </section>

      <aside className={printingEdit ? 'p3-catalog-edit-sidebar' : undefined}>
        <section className="admin-card form-section"><span className="eyebrow">PUBLICAÇÃO</span><h2>Disponibilidade</h2><label className="switch-row"><span><strong>Produto ativo</strong><small>{businessProfile.id==='fitness'?'Rascunho obrigatório até confirmar preço, variantes e estoque por variante.':'Aparece no '+businessProfile.catalogLabel.toLowerCase()+' público'}</small></span><input type="checkbox" checked={businessProfile.id==='fitness'?false:product.active} disabled={businessProfile.id==='fitness'} onChange={(event) => update('active', event.target.checked)}/></label><label className="switch-row"><span><strong>Destaque</strong><small>Produto em evidência</small></span><input type="checkbox" checked={product.featured} onChange={(event) => update('featured', event.target.checked)}/></label><div className="product-form-preview"><span>{businessProfile.id==='fitness'&&product.price<=0?'Preço a confirmar':'Preço atual'}</span><strong>{businessProfile.id==='fitness'&&product.price<=0?'Pendente':currency.format(product.promotionalPrice ?? product.price)}</strong>{product.visualEmoji && <span className="product-form-emoji-preview-v060" aria-label="Emoji do produto">{product.visualEmoji}</span>}{partyConfig.enabled && <small>Encomenda para festas · mínimo de {partyConfig.minimumPackages} pacote(s)</small>}<small>{product.optionGroups.length} grupo(s) de personalização</small></div></section>
        {printingEdit && existing && <section className="admin-card"><h2>Arquivos e histórico</h2><p>Consulte versões anteriores, arquivos 3D e comparação de mesas. Salve esta ficha antes de sair.</p><Link className="secondary-button" to={'/admin/produtos?projeto='+existing.id}>Abrir projeto 3D</Link></section>}
        <div className="product-form-save-hint">{hasUnsavedChanges ? 'Alterações pendentes. Use o botão flutuante para salvar.' : existing ? 'Tudo salvo.' : 'Preencha os dados para cadastrar o produto.'}</div>
      </aside>
    </form>
    {hasUnsavedChanges && <FloatingSaveBar label="Salvar produto" description="O produto tem alterações pendentes." saving={saving} onSave={() => { const form = document.getElementById('product-form'); if (form instanceof HTMLFormElement) form.requestSubmit(); }} onCancel={() => { setCalculationEdit(undefined); setFiles([]); setProduct(existing ? productForEditor(existing) : duplicateSource ? productForEditor(createProductCopy(duplicateSource, products)) : makeInitialProduct()); const source = existing || duplicateSource; setPartyConfig(source?.partyOrderConfig || (source ? readPartyConfig(source.optionGroups) : defaultPartyConfig())); }} />}
    {printingEdit && existing && stockOverview === editorKey && <Suspense fallback={<p role="status">Abrindo estoque…</p>}><PrintingProductOverview productId={existing.id} embedded close={()=>{setStockOverview(undefined); if(existing.trackStock) setProduct(current=>({...current,stockQuantity:existing.stockQuantity,stockReservedQuantity:existing.stockReservedQuantity}));}}/></Suspense>}
    {externalReviewOpen && externalSource && (
      <Suspense fallback={<p role="status">Abrindo revisão de origem…</p>}>
        <ExternalModelDialog
          key={`${settings.id}:${externalSource.product_id}`}
          model={externalSource}
          close={() => setExternalReviewOpen(false)}
          saved={async () => {
            await reloadAdmin({ silent: true, force: true });
            if (existing?.id) {
              const rows = await externalModelsApi.list(settings.id);
              setExternalSource(rows.find((row) => row.product_id === existing.id));
            }
          }}
        />
      </Suspense>
    )}
  </>;
}


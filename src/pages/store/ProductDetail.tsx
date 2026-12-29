import {restFetch} from '../../lib/supabaseRest';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Clock3, Minus, Package, Plus, Share2, ShoppingBag, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ProductMedia, hasProductImage } from '../../components/ProductMedia';
import { LoadingState } from '../../components/ui/AsyncState';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { cartItemIdFor, MAX_CART_ITEM_QUANTITY, useCart } from '../../contexts/CartContext';
import { useStore } from '../../contexts/StoreContext';
import type { OptionGroup, PartyOrderConfig, SelectedOption } from '../../types';
import { currency, formatProductName, roundMoney } from '../../utils/format';
import { useToast } from '../../contexts/ToastContext';
import { publicProductUrl, storefrontPath } from '../../utils/storefrontRoute';
import { trackPublicEvent } from '../../services/analyticsApi';
import '../../segments/product-detail-mobile.css';
import '../../segments/event-order-builder.css';
import { PickupPointSelector, PointStockNotice } from './PickupPointSelector';
import { pointStock, usePickupAvailability } from './usePickupAvailability';
import { cartLineLimit, availableStock, canScheduleStockShortage, isProductAvailable, isEventLine, purchaseBasePrice } from '../../utils/cartAvailability';
import { catalogNavigationLabels, getBusinessSegment } from '../../segments/businessSegments';
import { FitnessProductDetail } from '../../platform/FitnessCatalog';

const groupInstruction = (group: OptionGroup) => {
  if (group.minChoices === group.maxChoices && group.maxChoices === 1) return 'Escolha 1 opção';
  if (group.minChoices > 0 && group.minChoices === group.maxChoices) return `Escolha ${group.minChoices}`;
  if (group.minChoices > 0) return `Escolha de ${group.minChoices} até ${group.maxChoices}`;
  if (group.maxChoices === 1) return 'Opcional · escolha até 1';
  return `Opcional · escolha até ${group.maxChoices}`;
};

const PARTY_CONFIG_GROUP = '__foodweb_party_order_config__';
const readPartyConfig = (groups: OptionGroup[]): PartyOrderConfig | undefined => {
  const raw = groups.find((group) => group.name === PARTY_CONFIG_GROUP)?.description;
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<PartyOrderConfig>;
    if (!parsed.enabled) return undefined;
    return {
      enabled: true,
      pricePerGram: Math.max(0, Number(parsed.pricePerGram) || 0),
      packageWeightGrams: Math.max(1, Math.trunc(Number(parsed.packageWeightGrams) || 100)),
      minimumPackages: Math.max(1, Math.trunc(Number(parsed.minimumPackages) || 1)),
      leadTimeDays: Math.max(0, Math.trunc(Number(parsed.leadTimeDays) || 0)),
      artworkInstructions: String(parsed.artworkInstructions || ''),
    };
  } catch {
    return undefined;
  }
};
const instagramHref = (value: string) => {
  const normalized = value.trim();
  if (!normalized) return '';
  if (/^https?:\/\//i.test(normalized)) return normalized;
  return `https://www.instagram.com/${normalized.replace(/^@+/, '')}/`;
};
const InstagramGlyph = ({ size = 15 }: { size?: number }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".7" fill="currentColor" stroke="none"/></svg>;

export default function ProductDetail() {
  const { settings } = useStore();
  if (getBusinessSegment(settings.visualTheme).id === 'fitness') return <FitnessProductDetail/>;
  return <CommerceProductDetail/>;
}

function CommerceProductDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const quickMode = searchParams.get('compra') === 'rapida';
  const eventMode = searchParams.get('eventos') === '1';
  const returnParams=new URLSearchParams();
  if(eventMode)returnParams.set('eventos','1');
  if(searchParams.get('ponto'))returnParams.set('ponto',searchParams.get('ponto')!);
  const { products, categories, settings, loading, storeBasePath } = useStore();
  const isPrinting3d = getBusinessSegment(settings.visualTheme).id === 'printing3d';
  const catalogLabels = catalogNavigationLabels(settings.visualTheme);
  const { addItem, items } = useCart();
  const pickup = usePickupAvailability();
  const { showToast } = useToast();
  const product = products.find((item) => item.slug === slug && item.active);
  const [rentalLink,setRentalLink]=useState<{store_id:string;offer_id:string}|null>(null);
  const [rentalLinkError,setRentalLinkError]=useState('');
  useEffect(()=>{let live=true;setRentalLink(null);setRentalLinkError('');if(!product||getBusinessSegment(settings.visualTheme).id!=='rentals')return;void restFetch<{store_id:string;offer_id:string}|null>('rpc/food_catalog_rental_link_v1',{method:'POST',body:{p_product:product.id}}).then(value=>{if(live)setRentalLink(value)}).catch(()=>{if(live)setRentalLinkError('Não foi possível conferir o vínculo de aluguel. Atualize antes de contratar.')});return()=>{live=false}},[product?.id,settings.id,settings.visualTheme]);
  const partyConfig = eventMode && product ? (product.partyOrderConfig?.enabled ? product.partyOrderConfig : readPartyConfig(product.optionGroups)) : undefined;
  const [quantity, setQuantity] = useState(1);
  const [partyPackageWeightGrams, setPartyPackageWeightGrams] = useState(100);
  const [selections, setSelections] = useState<Record<string, Record<string, number>>>({});
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    if (!product) return;
    const defaults: Record<string, Record<string, number>> = {};
    product.optionGroups.filter((group) => group.active).forEach((group) => {
      const activeItems = group.items.filter((item) => item.active);
      defaults[group.id] = {};
      if (group.minChoices > 0 && group.maxChoices === 1 && activeItems[0]) defaults[group.id][activeItems[0].id] = 1;
    });
    const config = eventMode ? (product.partyOrderConfig?.enabled ? product.partyOrderConfig : readPartyConfig(product.optionGroups)) : undefined;
    setQuantity(config?.minimumPackages ?? 1);
    setPartyPackageWeightGrams(config?.packageWeightGrams ?? 100);
    setSelections(defaults);
    setImageIndex(0);
  }, [product?.id,eventMode]);

  useEffect(() => {
    if (!loading && product?.id && settings.id) void trackPublicEvent(settings.id, 'product_view', product.id);
  }, [loading, product?.id, settings.id]);

  const selectedOptions = useMemo<SelectedOption[]>(() => {
    if (!product) return [];
    return product.optionGroups.flatMap((group) => {
      const selected = selections[group.id] || {};
      return group.items
        .filter((item) => item.active && (selected[item.id] || 0) > 0)
        .map((item) => ({
          groupId: group.id,
          groupName: group.name,
          groupKind: group.kind,
          itemId: item.id,
          itemName: item.name,
          priceDelta: item.priceDelta,
          quantity: Math.max(1, selected[item.id] || 1),
        }));
    });
  }, [product, selections]);

  const total = useMemo(() => {
    if (!product) return 0;
    const selectedPartyWeight = partyConfig ? Math.max(1, Math.trunc(Number(partyPackageWeightGrams) || partyConfig.packageWeightGrams)) : undefined;
    const base = roundMoney(purchaseBasePrice(product,selectedPartyWeight));
    const optionsTotal = selectedOptions.reduce((sum, option) => sum + option.priceDelta * option.quantity, 0);
    return roundMoney((base + optionsTotal) * quantity);
  }, [product, partyConfig, partyPackageWeightGrams, selectedOptions, quantity]);

  if (loading) return <div className="page-center"><LoadingState label="Carregando produto..." /></div>;
  if (!product) return <div className="not-found"><h2>Produto não encontrado</h2><Link to={storefrontPath(storeBasePath)}>{catalogLabels.back}</Link></div>;

  const category = categories.find((item) => item.id === product.categoryId);
  const storeInstagramHref = instagramHref(settings.instagram);
  const realImage = hasProductImage(product.imageUrl, product.images.length);
  const gallery = Array.from(new Set([
    ...(realImage ? [product.imageUrl] : []),
    ...product.gallery.filter(Boolean),
  ]));
  const moveImage = (direction: number) => {
    if (gallery.length < 2) return;
    setImageIndex((current) => (current + direction + gallery.length) % gallery.length);
  };
  const unavailable = !isProductAvailable(product,eventMode) || (eventMode&&!partyConfig);
  const localStock = pickup.selectedPoint && product.trackStock ? pointStock(pickup.availability, product.id) : undefined;
  const outOfStock = pickup.selectedPoint ? Boolean(localStock && Number(localStock.available) <= 0) : product.trackStock && Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0) <= 0;
  const stock = availableStock(product, pickup.selectedPoint ? localStock ? Number(localStock.available) : null : undefined);
  const scheduled = !unavailable && (Boolean(partyConfig) || canScheduleStockShortage(product, stock) && stock === 0 || product.madeToOrder && !product.trackStock);
  const insufficientAtPoint = Boolean(localStock && Number(localStock.available) < quantity && !scheduled);
  const blocked = unavailable || (product.trackStock && stock === null) || (product.trackStock && stock !== null && stock < quantity && !scheduled);

  const toggleOption = (group: OptionGroup, itemId: string) => {
    setSelections((current) => {
      const selected = current[group.id] || {};
      const currentQty = selected[itemId] || 0;
      if (currentQty > 0) {
        const next = { ...selected };
        delete next[itemId];
        return { ...current, [group.id]: next };
      }
      if (group.maxChoices === 1) return { ...current, [group.id]: { [itemId]: 1 } };
      const distinctCount = Object.values(selected).filter((value) => value > 0).length;
      if (distinctCount >= group.maxChoices) {
        showToast(`Você pode escolher até ${group.maxChoices} opções em ${group.name}.`, 'error');
        return current;
      }
      return { ...current, [group.id]: { ...selected, [itemId]: 1 } };
    });
  };

  const changeAddonQuantity = (group: OptionGroup, itemId: string, delta: number) => {
    setSelections((current) => {
      const selected = current[group.id] || {};
      const currentQty = selected[itemId] || 0;
      const nextQty = Math.max(0, Math.min(20, currentQty + delta));
      if (currentQty === 0 && nextQty > 0) {
        const distinctCount = Object.values(selected).filter((value) => value > 0).length;
        if (distinctCount >= group.maxChoices) {
          showToast(`Você pode escolher até ${group.maxChoices} adicionais diferentes em ${group.name}.`, 'error');
          return current;
        }
      }
      const next = { ...selected };
      if (nextQty === 0) delete next[itemId]; else next[itemId] = nextQty;
      return { ...current, [group.id]: next };
    });
  };

  const validateSelections = () => {
    for (const group of product.optionGroups.filter((item) => item.active)) {
      const count = Object.values(selections[group.id] || {}).filter((value) => value > 0).length;
      if (count < group.minChoices) {
        showToast(`${group.name}: escolha pelo menos ${group.minChoices} opção${group.minChoices === 1 ? '' : 'ões'}.`, 'error');
        return false;
      }
      if (count > group.maxChoices) {
        showToast(`${group.name}: escolha no máximo ${group.maxChoices}.`, 'error');
        return false;
      }
    }
    return true;
  };

  const share = async () => {
    const url = publicProductUrl(settings.slug, product.slug)+(partyConfig?'?eventos=1':'');
    try {
      if (navigator.share) await navigator.share({ title: product.name, text: product.description, url });
      else { await navigator.clipboard.writeText(url); showToast('Link do produto copiado.', 'success'); }
    } catch { /* usuário cancelou */ }
  };

  const add = (quick = false) => {
    if (blocked || !validateSelections()) return;
    if (product.trackStock && (pickup.pickupLocationId || searchParams.get('ponto')) && (!pickup.selectedPoint || !localStock)) {
      showToast('Confirme o ponto de retirada e aguarde a consulta de disponibilidade.', 'error');
      return;
    }
    if (!scheduled && localStock && Number(localStock.available) < quantity + items.filter((item) => item.productId === product.id && !isEventLine(item)).reduce((sum, item) => sum + item.quantity, 0)) {
      showToast(`Quantidade indisponível em ${pickup.selectedPoint?.name}. Ajuste o pedido ou escolha outro ponto.`, 'error');
      return;
    }
    const selectedPartyWeight = partyConfig ? Math.max(1, Math.trunc(Number(partyPackageWeightGrams) || partyConfig.packageWeightGrams)) : undefined;
    if (partyConfig && (!selectedPartyWeight || selectedPartyWeight < 1)) { showToast('Informe a gramatura por pacote.', 'error'); return; }
    const existingQuantity = items.find(item => item.id === cartItemIdFor(product.id, selectedOptions, selectedPartyWeight))?.quantity || 0;
    if (quantity + existingQuantity > MAX_CART_ITEM_QUANTITY) {
      showToast(`Este item tem limite de ${MAX_CART_ITEM_QUANTITY} unidades por combinação de opções. Ajuste a quantidade no carrinho.`, 'error');
      return;
    }
    const availableLimit = cartLineLimit(product, items, cartItemIdFor(product.id, selectedOptions, selectedPartyWeight), localStock ? Number(localStock.available) : undefined,Boolean(partyConfig));
    if (quantity + existingQuantity > availableLimit) {
      showToast('Quantidade acima da disponibilidade. Ajuste o carrinho ou escolha outro ponto.', 'error');
      return;
    }
    addItem(product, quantity, selectedOptions, partyConfig ? { partyPackageWeightGrams: selectedPartyWeight } : undefined);
    void trackPublicEvent(settings.id, 'add_to_cart', product.id);
    if (quick) {
      const params = new URLSearchParams({ quick: cartItemIdFor(product.id, selectedOptions, selectedPartyWeight), qty: String(quantity) });
      if (searchParams.get('ponto')) params.set('ponto', searchParams.get('ponto')!);
      navigate(`${storefrontPath(storeBasePath, '/finalizar')}?${params.toString()}`);
    } else {
      showToast('Produto adicionado ao carrinho.', 'success');
      navigate(storefrontPath(storeBasePath, '/carrinho'));
    }
  };

  return <div className="simple-page storefront-product-page">
    <header className="simple-topbar container"><Link to={{pathname:storefrontPath(storeBasePath),search:returnParams.toString()}}><ArrowLeft size={19}/>{partyConfig?'Voltar aos eventos':catalogLabels.back}</Link><strong className="storefront-page-brand">VendeWeb</strong><button onClick={() => void share()}><Share2 size={18} aria-hidden="true"/><span className="vw-product-share-label">Compartilhar</span></button></header>
    <div className="container product-detail-layout">
      <section className="product-gallery">
        <div className="product-main-image">
          <ProductMedia key={gallery[imageIndex] || product.imageUrl} className="vw-gallery-photo" src={gallery[imageIndex] || product.imageUrl} loading="eager" fetchPriority="high" emoji={product.visualEmoji} imageCount={product.images.length} alt={formatProductName(product.name)} emojiClassName="product-detail-emoji-v060"/>
          {gallery.length > 1 && <>
            <button type="button" className="gallery-arrow gallery-arrow--prev" onClick={() => moveImage(-1)} aria-label="Imagem anterior"><ChevronLeft size={20}/></button>
            <button type="button" className="gallery-arrow gallery-arrow--next" onClick={() => moveImage(1)} aria-label="Próxima imagem"><ChevronRight size={20}/></button>
            <div className="gallery-dots" role="tablist" aria-label="Imagens do produto">
              {gallery.map((src, index) => <button type="button" key={`dot-${src}-${index}`} className={imageIndex === index ? "active" : ""} onClick={() => setImageIndex(index)} role="tab" aria-selected={imageIndex === index} aria-label={`Ver imagem ${index + 1}`} />)}
            </div>
          </>}
          {!isPrinting3d && product.preparationTimeMinutes > 0 && <span className="gallery-badge"><Clock3 size={14}/>+{product.preparationTimeMinutes} min</span>}
        </div>
        {gallery.length > 1 && <div className="gallery-thumbs">{gallery.map((src, index) => <button key={`${src}-${index}`} className={imageIndex === index ? 'active' : ''} onClick={() => setImageIndex(index)}><ProductMedia src={src} alt={`${product.name} ${index + 1}`}/></button>)}</div>}
      </section>

      <section className="product-detail-info">
        <span className="eyebrow">{category?.name ?? 'PRODUTO'}</span>
        <h1 className="store-product-name">{formatProductName(product.name)}</h1>
        <p className="product-long-description">{product.description}</p>
        {!partyConfig && <p className="storefront-product-price"><strong>{currency.format(product.promotionalPrice ?? product.price)}</strong>{product.promotionalPrice != null && <del>{currency.format(product.price)}</del>}</p>}
        {settings.pickupEnabled && <PickupPointSelector points={pickup.points} value={pickup.pickupLocationId} onChange={pickup.setPickupLocationId} loading={pickup.pointsLoading} error={pickup.pointsError} invalidQr={pickup.invalidQr} compact/>}
        {pickup.selectedPoint && <PointStockNotice product={product} pointName={pickup.selectedPoint.name} row={localStock} quantity={quantity} eventMode={Boolean(partyConfig)}/>}
        {pickup.selectedPoint && pickup.availabilityError && <p className="store-point-stock store-point-stock--warning" role="status">{pickup.availabilityError}</p>}
        {partyConfig && <section className="event-order-builder">
          <div className="event-order-heading"><Package size={22}/><div><strong>Monte sua encomenda</strong><small>Agende a data na finalização{partyConfig.leadTimeDays>0?` · antecedência de ${partyConfig.leadTimeDays} dia(s)`:''}.</small></div></div>
          <label>1. Peso de cada pacote (g)<input type="number" inputMode="numeric" min="1" max="10000" step="1" value={partyPackageWeightGrams} onChange={event=>setPartyPackageWeightGrams(Math.max(1, Math.min(10000, Math.trunc(Number(event.target.value)||partyConfig.packageWeightGrams))))}/><small>Padrão: {partyConfig.packageWeightGrams} g{partyConfig.pricePerGram>0?` · ${currency.format(roundMoney(partyConfig.pricePerGram*partyPackageWeightGrams))} por pacote`:''}</small></label>
          <label>2. Quantos pacotes?<input type="number" inputMode="numeric" min={partyConfig.minimumPackages} max={MAX_CART_ITEM_QUANTITY} step="1" value={quantity} onChange={event=>setQuantity(Math.max(partyConfig.minimumPackages,Math.min(MAX_CART_ITEM_QUANTITY,Math.trunc(Number(event.target.value)||partyConfig.minimumPackages))))}/><small>Mínimo: {partyConfig.minimumPackages} · Total: {quantity*partyPackageWeightGrams} g</small></label>
          {(partyConfig.artworkInstructions||storeInstagramHref)&&<SmoothCollapse variant="bare" title="Personalização e detalhes do evento">{partyConfig.artworkInstructions&&<p>{partyConfig.artworkInstructions}</p>}{storeInstagramHref&&<a className="event-instagram-button" href={storeInstagramHref} target="_blank" rel="noopener noreferrer" aria-label="Falar com a loja no Instagram (abre em nova aba)"><InstagramGlyph size={20}/><span>Falar pelo Instagram</span><ChevronRight size={17} aria-hidden="true"/></a>}</SmoothCollapse>}
        </section>}
        {!partyConfig && scheduled && <div className="made-to-order made-to-order--stock"><Clock3 size={22} aria-hidden="true"/><div><strong>Sob encomenda</strong><span>{product.trackStock ? `Prazo mínimo de ${Math.max(1,product.productionDays)} dia(s). Escolha a data ao finalizar.` : product.productionDays>0 ? `Prazo estimado de produção: ${product.productionDays} dia(s).` : 'Produzido após confirmação do pedido.'}</span></div></div>}
        {!partyConfig && blocked && outOfStock && <p className="store-point-stock store-point-stock--warning">Esgotado. Consulte outro ponto de retirada.</p>}
        {!isPrinting3d && product.preparationTimeMinutes > 0 && <div className="made-to-order"><Clock3 size={19}/><div><strong>Tempo adicional de preparo</strong><span>Este item pode acrescentar cerca de {product.preparationTimeMinutes} minutos ao prazo do pedido.</span></div></div>}

        {product.optionGroups.filter((group) => group.active).map((group) => {
          const activeItems = group.items.filter((item) => item.active);
          const selectedMap = selections[group.id] || {};
          return <div className="option-group food-option-group" key={group.id}>
            <div className="option-group__heading"><div><h3>{group.name}{group.minChoices > 0 ? ' *' : ''}</h3><p>{group.description || groupInstruction(group)}</p></div><span className="option-limit-badge">{groupInstruction(group)}</span></div>
            <div className={`variation-list ${group.kind === 'addon' ? 'addon-list-v060' : ''}`}>
              {activeItems.map((item) => {
                const optionQty = selectedMap[item.id] || 0;
                const selected = optionQty > 0;
                if (group.kind === 'addon') return <div key={item.id} className={`addon-option-v060 ${selected ? 'selected' : ''}`}>
                  <button type="button" className="addon-option-main-v060" onClick={() => changeAddonQuantity(group, item.id, selected ? -optionQty : 1)}>
                    <span>{item.name}{item.description && <small>{item.description}</small>}</span>
                    <strong>{item.priceDelta === 0 ? 'Incluso' : `+ ${currency.format(Math.abs(item.priceDelta))}`}</strong>
                  </button>
                  <div className="addon-quantity-v060">
                    <button type="button" onClick={() => changeAddonQuantity(group, item.id, -1)} disabled={!selected} aria-label={`Diminuir ${item.name}`}><Minus size={14}/></button>
                    <b>{optionQty}</b>
                    <button type="button" onClick={() => changeAddonQuantity(group, item.id, 1)} aria-label={`Adicionar ${item.name}`}><Plus size={14}/></button>
                  </div>
                </div>;
                return <button type="button" key={item.id} className={selected ? 'selected' : ''} onClick={() => toggleOption(group, item.id)}>
                  <span>{item.name}{item.description && <small>{item.description}</small>}</span>
                  <strong>{item.priceDelta === 0 ? (group.kind === 'removal' ? 'Sem custo' : 'Incluso') : `${item.priceDelta > 0 ? '+' : '-'} ${currency.format(Math.abs(item.priceDelta))}`}</strong>
                  {selected && <Check size={16}/>}
                </button>;
              })}
            </div>
          </div>;
        })}

        <div className="buy-box">
          {!partyConfig && <div className="quantity-control"><small>Quantidade</small><button onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Diminuir quantidade"><Minus size={17}/></button><span>{quantity}</span><button onClick={() => setQuantity((value) => Math.min(MAX_CART_ITEM_QUANTITY, value + 1))} disabled={quantity >= MAX_CART_ITEM_QUANTITY} aria-label="Aumentar quantidade"><Plus size={17}/></button></div>}
          <div className="buy-total"><small>Total</small><strong>{currency.format(total)}</strong></div>
          {rentalLinkError&&<p role="alert">{rentalLinkError}</p>}{rentalLink?<Link className="primary-button" to={`/modulos/eventos/${rentalLink.store_id}?offer=${rentalLink.offer_id}`}>Consultar data e solicitar aluguel</Link>:<button className="primary-button" disabled={!!rentalLinkError || blocked} onClick={() => add(Boolean(partyConfig))}><ShoppingBag size={18}/>{blocked?'Indisponível nesta quantidade':partyConfig?'Continuar e escolher data':scheduled?'Adicionar encomenda':'Adicionar ao carrinho'}</button>}
          {!rentalLink && !rentalLinkError && !blocked && !scheduled && !outOfStock && !insufficientAtPoint && <button type="button" className="secondary-button" onClick={() => add(true)}><Zap size={18}/>Comprar agora</button>}
          {quickMode && <small>Confirme a quantidade e as opções. Você seguirá direto para a finalização deste item.</small>}
        </div>
      </section>
    </div>
  </div>;
}


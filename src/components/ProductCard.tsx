import SavedProductButton from '../discovery/SavedProductButton';
import {enhancedCatalog} from '../discovery/catalogPreferences';
import '../discovery/catalog-discovery.css';
import { Clock3, Minus, Plus, Zap } from 'lucide-react';
import './product-card-quick.css';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { Category, Product } from '../types';
import { currency, formatProductName } from '../utils/format';
import { Badge } from './Badge';
import { ProductMedia } from './ProductMedia';
import { useStore } from '../contexts/StoreContext';
import { storefrontPath } from '../utils/storefrontRoute';
import { getBusinessSegment } from '../segments/businessSegments';
import { cartItemIdFor, useCart } from '../contexts/CartContext';
import { useToast } from '../contexts/ToastContext';
import { canAddWithoutOptions, cartLineLimit, canScheduleStockShortage, isProductAvailable, purchaseBasePrice } from '../utils/cartAvailability';
import { trackPublicEvent } from '../services/analyticsApi';

type ProductCardProps = { product: Product; category?: Category; pointAvailable?: number | null; eventMode?: boolean; confectionery?: boolean };

export function ProductCard({product,category,pointAvailable,eventMode=false,confectionery=false}:ProductCardProps){
  const {storeBasePath,settings}=useStore();
  const {items,addItem,updateQuantity,removeItem}=useCart();
  const {showToast}=useToast();
  const [searchParams] = useSearchParams();
  const navigate=useNavigate();
  const pointCode = searchParams.get('ponto');
  const profile=getBusinessSegment(settings.visualTheme);
  const unavailable=!isProductAvailable(product,eventMode);
  const hasPointContext = pointAvailable !== undefined;
  const checkingPointStock = product.trackStock && hasPointContext && pointAvailable === null;
  const outOfStock = product.trackStock && (hasPointContext
    ? pointAvailable !== null && Number(pointAvailable) <= 0
    : Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0) <= 0);
  const eventProduct=eventMode&&Boolean(product.partyOrderConfig?.enabled);
  const scheduled=eventProduct||(!unavailable&&outOfStock&&canScheduleStockShortage(product,0))||(!unavailable&&product.madeToOrder&&!product.trackStock);
  const eventConfig = eventProduct ? product.partyOrderConfig : undefined;
  const leadDays = eventConfig?.leadTimeDays ?? (product.trackStock ? Math.max(1, product.productionDays) : product.productionDays);
  const leadLabel = `${leadDays} ${leadDays === 1 ? 'dia' : 'dias'}`;
  const blocked=unavailable||(outOfStock&&!scheduled);
  const productPath=storefrontPath(storeBasePath,`/produto/${product.slug}`);
  const detailParams=new URLSearchParams();if(pointCode)detailParams.set('ponto',pointCode);if(eventProduct)detailParams.set('eventos','1');
  const productUrl=detailParams.size?`${productPath}?${detailParams}`:productPath;
  const quickParams = new URLSearchParams({ compra: 'rapida' });
  if (pointCode) quickParams.set('ponto', pointCode);
  const lineId=cartItemIdFor(product.id);
  const quantity=items.find(item=>item.id===lineId)?.quantity || 0;
  const limit=cartLineLimit(product,items,lineId,pointAvailable);
  const simple=canAddWithoutOptions(product,eventProduct);
  const add=()=>{
    if(unavailable||checkingPointStock||quantity>=limit)return;
    addItem(product,1);
    void trackPublicEvent(settings.id,'add_to_cart',product.id);
    if(!quantity)showToast(`${product.name} adicionado.`, 'success');
  };
  const buyNow=()=>{
    if(unavailable||checkingPointStock||outOfStock||(!quantity&&limit<1))return;
    if(!quantity)add();
    const params=new URLSearchParams({quick:lineId,qty:String(quantity||1)});
    if(pointCode)params.set('ponto',pointCode);
    navigate(`${storefrontPath(storeBasePath,'/finalizar')}?${params.toString()}`);
  };
  return <div className={"product-card-shell"+(enhancedCatalog(profile.id,settings.visualTheme.preset)?" catalog-enhanced":"")}>{enhancedCatalog(profile.id,settings.visualTheme.preset)&&<SavedProductButton store={settings.id} id={product.id} name={product.name}/>}<Link to={productUrl} className={`product-card product-card--food ${blocked?'is-unavailable':''}`}>
    <div className="product-card__content">
      {product.featured&&<span className="product-card__featured">Destaque</span>}
      <span className="product-card__category">{category?.name??profile.catalogLabel}</span>
      <h3 className="store-product-name">{formatProductName(product.name)}</h3>
      {!blocked&&scheduled&&!eventProduct&&<span className="product-card__made-to-order product-card__made-to-order--stock"><Clock3 size={16} aria-hidden="true"/>Sob encomenda{confectionery && leadDays > 0 &&
        (product.trackStock ? ` · ${leadLabel} de antecedência` : ` · Produção estimada em ${leadLabel}`)}</span>}
      {confectionery && !eventProduct && !scheduled && !blocked && !checkingPointStock &&
        <span className="product-card__made-to-order">Compra direta</span>}
      <p>{product.description}</p>
      {!blocked&&scheduled&&eventProduct&&<span className="product-card__made-to-order"><Clock3 size={14} aria-hidden="true"/>Para eventos</span>}
      {!blocked && confectionery && eventConfig && <p>
        Mínimo de {eventConfig.minimumPackages} {eventConfig.minimumPackages === 1 ? 'pacote' : 'pacotes'}
        {leadDays > 0 && ` · ${leadLabel} de antecedência`}
      </p>}
      <div className="product-card__price">{eventProduct&&product.partyOrderConfig?.pricePerGram?<strong>{currency.format(purchaseBasePrice(product,product.partyOrderConfig.packageWeightGrams))} / pacote</strong>:product.promotionalPrice!=null&&!eventProduct?<><strong>{currency.format(product.promotionalPrice)}</strong><del>{currency.format(product.price)}</del></>:<strong>{currency.format(product.price)}</strong>}</div>
    </div>
    <div className="product-card__image-wrap">
      <ProductMedia src={product.imageUrl} emoji={product.visualEmoji} imageCount={product.images.length} alt={formatProductName(product.name)} className="product-card__image" emojiClassName="product-card__emoji-v060"/>
      <div className="product-card__badges">{!eventProduct&&product.promotionalPrice!=null&&<Badge tone="rose">Oferta</Badge>}{blocked&&<Badge tone="amber">{outOfStock?'Esgotado':'Indisponível'}</Badge>}</div>
      {!blocked&&<span className="product-card__open" aria-hidden="true"><Plus size={20}/></span>}
    </div>
  </Link>{!blocked && <div className="product-card-actions">
    {simple && !scheduled && !outOfStock && !checkingPointStock ? quantity ? <div className="product-card-stepper" role="group" aria-label={`Quantidade de ${product.name}`}>
      <button type="button" aria-label={`Diminuir ${product.name}`} onClick={()=>quantity===1?removeItem(lineId):updateQuantity(lineId,quantity-1)}><Minus size={18}/></button>
      <span aria-live="polite">{quantity} no carrinho</span>
      <button type="button" aria-label={`Adicionar ${product.name}`} disabled={quantity>=limit} onClick={add}><Plus size={18}/></button>
    </div> : <button type="button" className="product-card-add" onClick={add} disabled={limit<1} aria-label={`Adicionar ${product.name}`}><Plus size={18}/><span>Adicionar</span></button>
    : checkingPointStock ? <span role="status" className="product-card-checking">Consultando disponibilidade…</span>
    : <Link className="product-card-add" to={productUrl}>{eventProduct?'Montar orçamento':scheduled?'Encomendar':'Escolher opções'}</Link>}
    {!scheduled && !outOfStock && !checkingPointStock && (simple ? <div className="product-card-quick-links"><button type="button" className="product-card-buy" onClick={buyNow} disabled={!quantity&&limit<1} aria-label={`Compra relâmpago: ${product.name}`}><Zap size={14} aria-hidden="true"/>Comprar agora</button>{quantity > 0 && <Link className="product-card-cart-link" to={storefrontPath(storeBasePath, '/carrinho')}>Ver carrinho</Link>}</div> : <Link className="product-card-buy" to={`${productPath}?${quickParams.toString()}`} aria-label={`Compra relâmpago: ${product.name}`}><Zap size={14} aria-hidden="true"/>Comprar agora</Link>)}
  </div>}{blocked && !unavailable && outOfStock && hasPointContext && <div className="product-card-actions"><Link className="product-card-add" to={productUrl}>Ver disponibilidade</Link></div>}</div>;
}

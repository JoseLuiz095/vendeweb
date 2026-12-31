import {useSavedProducts,enhancedCatalog} from '../../discovery/catalogPreferences';
import '../../discovery/catalog-discovery.css';
import { ChevronRight, Search, Sparkles, Truck } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useCart } from '../../contexts/CartContext';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { normalizeText } from '../../utils/text';
import { ProductCard } from '../../components/ProductCard';
import { StoreHeader } from '../../components/StoreHeader';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { useStore } from '../../contexts/StoreContext';
import { trackPublicEvent } from '../../services/analyticsApi';
import { currency } from '../../utils/format';
import { isFoodWebMarketingRoot } from '../../lib/config';
import { getBusinessSegment } from '../../segments/businessSegments';
import { PublicBusinessOffers } from '../../platform/PublicBusinessOffers';
import { PickupPointSelector, PointStockNotice } from './PickupPointSelector';
import { pointStock, usePickupAvailability } from './usePickupAvailability';
import { isEventProduct, canScheduleStockShortage } from '../../utils/cartAvailability';
import { storefrontAvailabilityRank } from '../../utils/storefrontAvailability';
import { getWhatsAppUrl } from '../../utils/whatsapp';
import { EventBudgetPage, EventBudgetCTA } from './EventBudgetPage';
import { clearActiveTable, getActiveTable, normalizeTableCode, setActiveTable } from '../../utils/tableSession';
const Landing=lazy(()=>import('./Landing'));
const Checkout=lazy(()=>import('./Checkout'));
const EventsPage=lazy(()=>import('../../modules/EventsPage'));
const FitnessBookingOffers=lazy(()=>import('../../platform/FitnessBookingOffers').then(m=>({default:m.FitnessBookingOffers})));
const FitnessCatalog=lazy(()=>import('../../platform/FitnessCatalog').then(m=>({default:m.FitnessCatalog})));
const FitnessExpressStorefront=lazy(()=>import('../../fitness/FitnessExpressStorefront').then(m=>({default:m.FitnessExpressStorefront})));
const BeautyBooking=lazy(()=>import('../../beauty/BeautyBooking'));
const PrintCustomRequest=lazy(()=>import('../../modules/components/PrintCustomRequest'));

export default function Home(){
  if (typeof window !== 'undefined' && isFoodWebMarketingRoot(window.location.pathname, window.location.hostname)) {
    const isStandalone = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches)
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    const adminPwa = (() => {
      try { return window.localStorage?.getItem('vendeweb:admin-pwa-active:v1') === '1'; } catch { return false; }
    })();
    if (isStandalone && adminPwa) return <Navigate to="/admin" replace />;
    return <Suspense fallback={<div className="page-center"><LoadingState label="Carregando..."/></div>}><Landing/></Suspense>;
  }
  return <StorefrontHome/>;
}

function StorefrontHome(){
  const store = useStore();
  const { settings } = store;
  if (settings.id && getBusinessSegment(settings.visualTheme).id === 'rentals') {
    return <Suspense fallback={<div className="page-center"><LoadingState label="Carregando catálogo..."/></div>}><EventsPage storeIdProp={settings.id} /></Suspense>;
  }
  return <StorefrontCatalog store={store}/>;
}

function StorefrontCatalog({ store }: { store: ReturnType<typeof useStore> }){
  const {products,categories,settings,loading,error,reloadPublic}=store;
  const {items: cartItems}=useCart();
  const segment=getBusinessSegment(settings.visualTheme);
  const traditionalPresentation=segment.id==='food'||settings.visualTheme.preset==='doce_lua';
  const confectionery = segment.id === 'confectionery' ||
    (segment.id === 'food' && settings.visualTheme.preset === 'doce_lua');
  const [selectedCategory,setSelectedCategory]=useState('all');
  const enhanced=enhancedCatalog(segment.id,settings.visualTheme.preset),{ids:saved}=useSavedProducts(settings.id);
  const [savedOnly,setSavedOnly]=useState(false),[sort,setSort]=useState('recommended');
  const savedKey=saved.join('|');
  const [query,setQuery]=useState('');
  const [fitnessType,setFitnessType]=useState<'all'|'products'|'services'|'consultations'|'content'>('all');
  const [catalogType,setCatalogType]=useState<'all'|'products'|'services'|'consultations'|'content'>('all');
  const [searchParams]=useSearchParams();
  const pickup = usePickupAvailability(segment.id!=='fitness'&&segment.id!=='beauty'&&(settings.pickupEnabled||searchParams.has('ponto')));
  const tableParam = normalizeTableCode(searchParams.get('mesa'));
  const [activeTable, setActiveTableState] = useState(() => tableParam || getActiveTable(settings.id));
  useEffect(() => {
    if (!settings.id) return;
    if (tableParam) {
      setActiveTable(settings.id, tableParam);
      setActiveTableState(tableParam);
    } else {
      setActiveTableState(getActiveTable(settings.id));
    }
  }, [settings.id, tableParam]);
  const eventMode=searchParams.get('eventos')==='1';
  const resolvingPoint=Boolean((searchParams.get('ponto') || pickup.pickupLocationId) && (pickup.pointsLoading || !pickup.selectedPoint && !pickup.invalidQr && !pickup.pointsError));
  const productCard = (product: typeof products[number], category?: typeof categories[number]) => {
    const row = pointStock(pickup.availability, product.id);
    const hasPointContext = Boolean(pickup.selectedPoint);
    const globallyEmpty = !eventMode && !hasPointContext && product.trackStock && Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0) <= 0 && canScheduleStockShortage(product,0);
    const unavailableHere = Boolean(!eventMode && hasPointContext && row && Number(row.available) < 1);
    const pointAvailable = (resolvingPoint || pickup.invalidQr || Boolean(searchParams.get('ponto') && pickup.pointsError)) && product.trackStock ? null : hasPointContext && product.trackStock
      ? pickup.availability === null ? null : Number(row?.available ?? 0)
      : undefined;
    return <div key={product.id} className={`store-point-product${globallyEmpty ? ' store-point-product--global-empty' : ''}${unavailableHere ? ' store-point-product--unavailable' : ''}`}><ProductCard product={product} category={category} pointAvailable={pointAvailable} eventMode={eventMode} confectionery={confectionery}/>{hasPointContext ? <PointStockNotice product={product} pointName={pickup.selectedPoint?.name ?? ''} row={row} eventMode={eventMode}/> : globallyEmpty ? <p className="store-point-stock store-point-stock--warning">Sob encomenda. Escolha a data ao finalizar.</p> : null}</div>;
  };

  useEffect(()=>{if(!loading&&!error&&settings.id)void trackPublicEvent(settings.id,'storefront_view')},[loading,error,settings.id]);

  const eventCount=products.filter(product=>product.active&&isEventProduct(product)).length;
  const activeProducts=useMemo(()=>products.filter(product=>product.active&&(segment.id==='fitness'||(!eventMode||isEventProduct(product)))),[products,eventMode,segment.id]);
  const availabilityRanks=useMemo(()=>new Map(activeProducts.map(product=>[product.id,
    storefrontAvailabilityRank(product,resolvingPoint||pickup.invalidQr?null:pickup.selectedPoint
      ? pickup.availability===null?null:Number(pointStock(pickup.availability,product.id)?.available||0)
      : undefined,eventMode)])),[activeProducts,resolvingPoint,pickup.invalidQr,pickup.selectedPoint,pickup.availability,eventMode]);
  const normalizedQuery=normalizeText(query);
  const visible=useMemo(()=>activeProducts.filter((product)=>{
    const categoryMatch=selectedCategory==='all'||product.categoryId===selectedCategory;
    const textMatch=!normalizedQuery||normalizeText(`${product.name} ${product.description}`).includes(normalizedQuery);
    return categoryMatch&&textMatch&&(!enhanced||!savedOnly||saved.includes(product.id));
  }).sort((a,b)=>enhanced&&sort==='price-low'?((eventMode&&a.partyOrderConfig?.pricePerGram?a.partyOrderConfig.pricePerGram*a.partyOrderConfig.packageWeightGrams:a.promotionalPrice??a.price)-(eventMode&&b.partyOrderConfig?.pricePerGram?b.partyOrderConfig.pricePerGram*b.partyOrderConfig.packageWeightGrams:b.promotionalPrice??b.price)):enhanced&&sort==='name'?a.name.localeCompare(b.name,'pt-BR'):(availabilityRanks.get(a.id)||0)-(availabilityRanks.get(b.id)||0)),[activeProducts,selectedCategory,normalizedQuery,availabilityRanks,enhanced,savedOnly,savedKey,sort,eventMode]);
  const featured=useMemo(()=>visible.filter((product)=>product.featured&&availabilityRanks.get(product.id)===0).slice(0,6),[visible,availabilityRanks]);
  const grouped=useMemo(()=>categories.filter((category)=>category.active).map((category)=>({category,items:visible.filter((product)=>product.categoryId===category.id&&(!featured.some((featuredProduct)=>featuredProduct.id===product.id)||selectedCategory!=='all'||Boolean(normalizedQuery)))})).filter((group)=>group.items.length),[categories,featured,normalizedQuery,selectedCategory,visible]);

  if(loading)return <div className="page-center"><LoadingState label={traditionalPresentation?'Carregando cardápio...':'Carregando catálogo...'}/></div>;
  if(error)return <div className="container page-center"><ErrorState message={error} onRetry={()=>void reloadPublic()}/></div>;
  if(segment.id==='fitness')return <>
    <header className="container fitness-store-header"><div className="fitness-store-intro"><span className="eyebrow">FITNESS E BEM-ESTAR</span><h1>{settings.name}</h1>{(settings.city || settings.state) && <p className="fitness-store-location">{[settings.city,settings.state].filter(Boolean).join(' · ')}</p>}<p>Conheça os treinos, serviços e conteúdos disponíveis nesta loja.</p><div className="business-actions"><a href="#cardapio" className="fitness-store-explore">Explorar opções <ChevronRight size={18} aria-hidden="true"/></a><Link className="secondary-button" to={`/fitness/${settings.id}/treinos`}>Área do aluno</Link></div></div></header>
    <section id="cardapio" className="container storefront-body">
      <Suspense fallback={<LoadingState label="Carregando opções fitness..."/>}>
        <FitnessExpressStorefront storeId={settings.id} storeName={settings.name} whatsapp={settings.whatsapp} pixKey={settings.pixKey} pixCopyPaste={settings.pixCopyPaste} pixHolderName={settings.pixReceiver || settings.name} pixReceiptMode={settings.pixReceiptMode} city={settings.city}/>
        <div className="fitness-discovery" role="search"><label className="fitness-catalog-search"><Search size={19}/><span className="sr-only">Buscar no catálogo</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar treino, músculo, equipamento ou serviço"/></label><label className="fitness-type-select">Tipo<select value={fitnessType} onChange={event=>setFitnessType(event.target.value as typeof fitnessType)}><option value="all">Tudo</option><option value="products">Treinos e produtos</option><option value="services">Serviços</option><option value="consultations">Consultas com agenda</option><option value="content">Conteúdos</option></select></label></div>
        <FitnessCatalog products={activeProducts} categories={categories} query={query} visible={fitnessType==='all'||fitnessType==='products'}/><FitnessBookingOffers query={query} type={fitnessType}/>
      </Suspense>
    </section>
  </>;

  const pointSelection = <>
      {settings.pickupEnabled && <PickupPointSelector points={pickup.points} value={pickup.pickupLocationId} onChange={pickup.setPickupLocationId} loading={pickup.pointsLoading} error={pickup.pointsError} stockError={pickup.availabilityError} onRetry={pickup.retry} invalidQr={pickup.invalidQr}/>}
  </>;
  const eventParams=new URLSearchParams(searchParams);
  eventParams.set('eventos','1');
  const catalogParams=new URLSearchParams(searchParams);
  catalogParams.delete('eventos');
  if(eventMode)return <EventBudgetPage storeName={settings.name} products={activeProducts} returnSearch={catalogParams.toString()} pointSelection={pointSelection} renderProduct={product=>productCard(product,categories.find(category=>category.id===product.categoryId))}/>;

  const orderGuide = <>
      <SmoothCollapse className="food-order-guide" variant="bare" title="Informações para comprar"><section className="food-order-summary"><div><Truck size={17}/><strong>{settings.deliveryEnabled&&settings.pickupEnabled?'Delivery ou retirada':settings.deliveryEnabled?'Delivery':'Retirada'}</strong><span>{settings.minimumOrder>0?`Pedido mínimo ${currency.format(settings.minimumOrder)}`:'Sem pedido mínimo'}</span></div><div><Sparkles size={17}/><strong>{traditionalPresentation?'Peça em poucos minutos':'Escolha com tranquilidade'}</strong><span>{traditionalPresentation?'Personalize e finalize online':'Confira os detalhes de cada item'}</span></div></section></SmoothCollapse>
  </>;

  return <>
    <StoreHeader/>
    <section id="cardapio" className="container storefront-body food-marketplace-body">
      {activeTable && (
        <div className="ops-summary-banner" role="status" style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span><strong>Atendimento na Mesa {activeTable}</strong> — escolha os itens e finalize o pedido.</span>
          <button
            type="button"
            className="secondary-button compact-button"
            onClick={() => {
              clearActiveTable(settings.id);
              setActiveTableState('');
            }}
          >
            Sair da mesa
          </button>
        </div>
      )}
      {traditionalPresentation&&<h2 className="storefront-welcome">Escolha seu favorito</h2>}
      {!traditionalPresentation&&<div className="fitness-discovery" role="search"><label className="fitness-catalog-search"><Search size={19}/><span className="sr-only">Buscar no catálogo</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={segment.id === 'printing3d' ? segment.searchPlaceholder : 'Buscar produtos, serviços e conteúdos'}/></label><label className="fitness-type-select">Tipo<select value={catalogType} onChange={event=>setCatalogType(event.target.value as typeof catalogType)}><option value="all">Tudo</option><option value="products">Produtos</option><option value="services">Serviços</option><option value="consultations">Consultas</option><option value="content">Conteúdos</option></select></label></div>}
      {enhanced&&(catalogType==='all'||catalogType==='products')&&<section className="catalog-discovery-tools" aria-label="Organizar produtos do catálogo"><label>Ordenar produtos<select aria-label="Ordenar produtos" value={sort} onChange={e=>setSort(e.target.value)}><option value="recommended">Sugestão da loja</option><option value="price-low">Menor preço</option><option value="name">Nome do produto</option></select></label><button type="button" aria-pressed={savedOnly} onClick={()=>{setSavedOnly(!savedOnly);setSelectedCategory('all');}}>Produtos salvos ({activeProducts.filter(p=>saved.includes(p.id)).length})</button><button type="button" onClick={()=>{setSavedOnly(false);setSort('recommended');setSelectedCategory('all');setQuery('');}}>Limpar filtros</button><p>{savedOnly?'Mostrando seus produtos salvos neste navegador.':'Toque no coração para guardar produtos e decidir com calma. A seleção fica separada por loja neste navegador.'}</p>{savedOnly&&visible.length===0&&!query&&<p role="status">Nenhum produto salvo disponível. Salve um produto no coração ou limpe os filtros para explorar o catálogo.</p>}</section>}
      {segment.id==='beauty' ? (catalogType!=='products'&&<Suspense fallback={<p>Carregando agenda…</p>}><BeautyBooking key={settings.id} store={settings.id} name={settings.name} whatsapp={settings.whatsapp}/></Suspense>) : !traditionalPresentation && <PublicBusinessOffers query={query} type={catalogType}/> }
      {!traditionalPresentation&&segment.id!=='beauty'&&<>{pointSelection}</>}
      {!traditionalPresentation&&(catalogType==='all'||catalogType==='products')&&<section className="segment-catalog-intro" aria-label={`Catálogo de ${segment.label}`}><div><span className="eyebrow">{segment.heroEyebrow}</span><h2>{segment.heroTitle}</h2><p>{segment.heroDescription}</p></div><a href="#catalogo-produtos" className="segment-catalog-intro__link">Explorar {segment.catalogLabel.toLocaleLowerCase('pt-BR')} <ChevronRight size={17}/></a></section>}
      {segment.id==='printing3d' && import.meta.env.VITE_PRINTING3D_PUBLIC_ENABLED!=='false' && <Suspense fallback={<p>Carregando projetos personalizados…</p>}><PrintCustomRequest key={settings.id} store={settings.id}/></Suspense>}
      {segment.id==='printing3d' && settings.showWhatsApp !== false && settings.whatsapp.replace(/\D/g,'').length >= 10 && <section className="segment-custom-quote" aria-label="Contato para projeto personalizado"><div><h2>Prefere conversar com a loja?</h2><p>Combine os detalhes do seu projeto pelo WhatsApp.</p><small>A conversa não cria um pedido automaticamente.</small></div><a href={getWhatsAppUrl(settings.whatsapp, `Olá, ${settings.name}! Gostaria de um orçamento para uma impressão 3D personalizada.`)} target="_blank" rel="noopener noreferrer">Pedir orçamento no WhatsApp <ChevronRight size={17}/></a></section>}
      {!traditionalPresentation&&segment.id!=='beauty'&&<>{orderGuide}</>}

      {(traditionalPresentation||catalogType==='all'||catalogType==='products')&&<div className="food-discovery-bar">
        {traditionalPresentation&&<label className="store-search"><Search size={20}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar item no cardápio" aria-label="Buscar no cardápio"/>{query && <button type="button" className="store-search__clear" onClick={()=>setQuery('')} aria-label="Limpar busca">Limpar</button>}</label>}
        <nav className="category-strip" aria-label="Categorias"><button type="button" aria-pressed={selectedCategory==='all'} className={selectedCategory==='all'?'active':''} onClick={()=>setSelectedCategory('all')}>Início</button>{categories.filter(c=>c.active&&activeProducts.some(p=>p.categoryId===c.id)).map(category=><button key={category.id} type="button" aria-pressed={selectedCategory===category.id} className={selectedCategory===category.id?'active':''} onClick={()=>setSelectedCategory(category.id)}>{category.name}</button>)}</nav>
      </div>}

      {traditionalPresentation&&<>{(searchParams.has('ponto') || pickup.pickupLocationId) && pointSelection}{orderGuide}</>}
      {!traditionalPresentation&&<div id="catalogo-produtos" className="segment-catalog-anchor"/>}
      {confectionery&&eventCount>0&&(traditionalPresentation||catalogType==='all'||catalogType==='products')&&<EventBudgetCTA count={eventCount} search={eventParams.toString()}/>}
      {(traditionalPresentation||catalogType==='all'||catalogType==='products')&&activeProducts.length===0&&<div className="empty-state" role="status"><Search size={28}/><h3>Nenhum produto publicado</h3><p>Confira os serviços e conteúdos disponíveis ou volte mais tarde.</p></div>}
      {(catalogType==='all'||catalogType==='products'||traditionalPresentation)&&!normalizedQuery&&selectedCategory==='all'&&(!enhanced||(!savedOnly&&sort==='recommended'))&&featured.length>0&&<section className="food-featured-section"><div className="food-section-title"><div><span>{traditionalPresentation?'Para pedir sem pensar muito':'Uma seleção para começar'}</span><h2>{traditionalPresentation?'Os queridinhos da casa':'Destaques do catálogo'}</h2></div><Sparkles size={22}/></div><div className="food-featured-rail" aria-label="Produtos em destaque">{featured.map(product=>productCard(product,categories.find(category=>category.id===product.categoryId)))}</div></section>}

      {(catalogType==='all'||catalogType==='products'||traditionalPresentation)&&(selectedCategory==='all'&&!normalizedQuery&&(!enhanced||(!savedOnly&&sort==='recommended'))?grouped.map(({category,items})=><section className="food-category-section" key={category.id}><div className="food-section-title"><div><h2>{category.name}</h2>{category.description&&<p>{category.description}</p>}</div><button type="button" onClick={()=>setSelectedCategory(category.id)}>Ver categoria <ChevronRight size={16}/></button></div><div className={'product-grid food-product-grid'+(enhanced?' catalog-enhanced-grid':'')}>{items.map(product=>productCard(product,category))}</div></section>):<section className="food-category-section"><div className="food-section-title"><div><h2 key={selectedCategory} className="storefront-filter-heading">{selectedCategory==='all'?'Resultados':categories.find(c=>c.id===selectedCategory)?.name||(traditionalPresentation?'Cardápio':segment.catalogLabel)}</h2><p>{visible.length} {visible.length===1?'item encontrado':'itens encontrados'}</p></div></div>{visible.length?<div className={'product-grid food-product-grid'+(enhanced?' catalog-enhanced-grid':'')}>{visible.map(product=>productCard(product,categories.find(category=>category.id===product.categoryId)))}</div>:<div className="empty-state"><Search size={28}/><h3>Nenhum item encontrado</h3><p>Tente outra categoria ou termo de pesquisa.</p></div>}</section>)}
      {!confectionery&&eventCount>0&&<EventBudgetCTA count={eventCount} search={eventParams.toString()}/>}
    </section>
    {traditionalPresentation && cartItems.length>0 && <section id="continuar-pedido" aria-label="Finalização do pedido"><Suspense fallback={<LoadingState label="Carregando finalização..."/>}><Checkout embedded sharedPickup={settings.pickupEnabled ? pickup : undefined} /></Suspense></section>}
  </>;
}

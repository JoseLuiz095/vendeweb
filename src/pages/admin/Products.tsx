import { BatchProductQuickCreate } from '../../components/admin/BatchProductQuickCreate';
import { CompactActions } from '../../components/admin/CompactActions';
import { InfoHint } from '../../components/ui/InfoHint';
import './products-mobile.css';
import './catalog-quick.css';
import './catalog-sale-settings.css';
import { ChevronDown, Copy, Edit3, Eye, EyeOff, Plus, Search, Sparkles, Trash2, ZoomIn } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CatalogPhotoPreview } from '../../components/admin/CatalogPhotoPreview';
import { hasProductImage, ProductMedia } from '../../components/ProductMedia';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import type { Product } from '../../types';
import { currency, slugify } from '../../utils/format';
import { createId } from '../../utils/id';
import { getBusinessSegment } from '../../segments/businessSegments';
import { catalogExamples, categoriesFromOffering } from '../../segments/CatalogSetupFields';
import { useBusinessStatus } from '../../platform/useBusinessStatus';
import { moduleIsActive } from '../../platform/api';
import { productMarketingSource } from '../../marketing/offerMarketing';
const OfferMarketingStudio=lazy(()=>import('../../marketing/OfferMarketingStudio'));

type QuickDraft = { id: string; storeId: string; price: string; promotion: string; availability: Product['availabilityStatus'] };

export default function ProductsAdmin() {
  const { products, categories, settings, deleteProduct, saveCategory, saveProduct, updateProductCommercial, planUsage, loading, error, reloadAdmin } = useStore();
  const segment = getBusinessSegment(settings.visualTheme);
  const { state: business } = useBusinessStatus(settings.id);
  const canCreateServices = moduleIsActive(business, 'appointments');
  const canCreateContent = moduleIsActive(business, 'creator');
  const segmentPresentation = segment.id !== 'food' && settings.visualTheme.preset !== 'doce_lua';
  const { showToast } = useToast();
  const [marketingId,setMarketingId]=useState('');
  const [photoProductId, setPhotoProductId] = useState('');
  const [query, setQuery] = useState('');
  const [visualCatalog, setVisualCatalog] = useState(true);
  const [status, setStatus] = useState('active');
  const [busyId, setBusyId] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const savingRef = useRef(false);
  const [draft, setDraft] = useState<QuickDraft | null>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  const [saveError, setSaveError] = useState('');
  const activeStoreRef = useRef(settings.id);
  activeStoreRef.current = settings.id;
  useEffect(() => { setMarketingId(''); setPhotoProductId(''); setDraft(null); setSaveError(''); setQuery(''); setStatus('active'); setBatchOpen(false); }, [settings.id]);
  useEffect(() => { if (draft) editorRef.current?.querySelector<HTMLInputElement>('input')?.focus(); }, [draft?.id]);
  const filtered = useMemo(() => products.filter(product => product.name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'))
    && (status === 'hidden' ? !product.active : product.active && (status === 'active' || product.availabilityStatus !== 'available' || product.stockStatus === 'unavailable'))), [products, query, status]);

  const toggle = async (product: Product) => {
    if (savingRef.current || (segment.id === 'fitness' && !product.active)) return;
    savingRef.current = true;
    setBusyId(product.id);
    try {
      await updateProductCommercial(product.id, { active: !product.active });
      if (activeStoreRef.current === product.storeId) showToast(`Produto ${product.active ? 'ocultado' : 'ativado'}.`, 'success');
    } catch (e) { showToast(e instanceof Error ? e.message : 'Erro ao atualizar.', 'error'); }
    finally { savingRef.current = false; setBusyId(''); }
  };
  const remove = async (product: Product) => {
    if (savingRef.current || !confirm(`Excluir ${product.name}? Esta ação também removerá imagens e vínculos de personalização do banco.`)) return;
    savingRef.current = true;
    setBusyId(product.id);
    try { await deleteProduct(product.id); showToast('Produto removido.', 'success'); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Erro ao excluir produto.', 'error'); }
    finally { savingRef.current = false; setBusyId(''); }
  };
  const openEditor = (product: Product) => {
    setSaveError('');
    setDraft({ id: product.id, storeId: settings.id, price: String(product.price), promotion: product.promotionalPrice == null ? '' : String(product.promotionalPrice), availability: product.availabilityStatus });
  };
  const saveQuick = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || savingRef.current) return;
    const current = products.find(product => product.id === draft.id && product.storeId === draft.storeId);
    if (!current || draft.storeId !== settings.id) { setSaveError('A loja selecionada mudou. Abra o produto novamente.'); return; }
    const price = Number(draft.price);
    const promotionalPrice = draft.promotion === '' ? undefined : Number(draft.promotion);
    if (!draft.price.trim() || !Number.isFinite(price) || price < 0 || (promotionalPrice != null && (!Number.isFinite(promotionalPrice) || promotionalPrice < 0 || promotionalPrice > price))) {
      setSaveError('Revise os preços: a promoção deve ser menor ou igual ao preço normal.'); return;
    }
    savingRef.current = true;
    setBusyId(draft.id);
    setSaveError('');
    try {
      const availabilityStatus = current.availabilityStatus === draft.availability ? undefined : draft.availability;
      await updateProductCommercial(draft.id, { price, promotionalPrice, availabilityStatus });
      if (activeStoreRef.current === draft.storeId) { setDraft(null); showToast('Preço e disponibilidade atualizados.', 'success'); }
    } catch (e) { if (activeStoreRef.current === draft.storeId) setSaveError(e instanceof Error ? e.message : 'Erro ao salvar. Seus valores foram preservados.'); }
    finally { savingRef.current = false; setBusyId(''); }
  };

  const applySegmentTemplate = async () => {
    if (templateBusy || products.length > 0) return;
    setTemplateBusy(true);
    try {
      const storeId = settings.id;
      const categoryNames = categoriesFromOffering(catalogExamples[segment.id]).slice(0, 3);
      const existingBySlug = new Map(categories.map((c) => [c.slug, c]));
      const createdCategories: Array<{ id: string; name: string }> = [];
      let catSort = Math.max(0, ...categories.map((c) => c.sortOrder));
      for (const name of categoryNames) {
        const slug = slugify(name);
        const existing = existingBySlug.get(slug);
        if (existing) {
          createdCategories.push({ id: existing.id, name: existing.name });
        } else {
          catSort += 10;
          const id = createId();
          await saveCategory({ id, storeId, name, slug, description: '', active: true, sortOrder: catSort }, { preserveDraft: true });
          createdCategories.push({ id, name });
        }
      }
      const limit = planUsage.plan.productLimit;
      let activeCount = products.filter((p) => p.active).length;
      const samplePrices = [19.9, 29.9, 39.9];
      for (let i = 0; i < createdCategories.length; i += 1) {
        if (activeStoreRef.current !== storeId) break;
        const cat = createdCategories[i];
        const canPublish = limit == null || activeCount < limit;
        if (canPublish) activeCount += 1;
        const id = createId();
        const itemName = `${cat.name} (exemplo)`;
        await saveProduct({
          id,
          storeId,
          categoryId: cat.id,
          name: itemName,
          slug: `${slugify(itemName)}-${id.slice(0, 6)}`,
          description: 'Item-exemplo editável. Ajuste nome, preço e foto como preferir.',
          price: samplePrices[i] ?? 25,
          imageUrl: '',
          images: [],
          gallery: [],
          preparationTimeMinutes: 0,
          variations: [],
          addons: [],
          featured: i === 0,
          active: canPublish,
          madeToOrder: false,
          productionDays: 0,
          stockStatus: 'available',
          availabilityStatus: 'available',
          trackStock: false,
          stockQuantity: undefined,
          stockReservedQuantity: 0,
          sortOrder: (i + 1) * 10,
          optionGroups: [],
        }, { isNew: true });
      }
      await reloadAdmin({ silent: true, force: true });
      showToast('Modelo inicial criado! Edite os itens quando quiser.', 'success');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Não foi possível criar o modelo inicial.', 'error');
    } finally {
      setTemplateBusy(false);
    }
  };

  if (loading) return <LoadingState label="Carregando produtos..."/>;
  if (error) return <ErrorState message={error} onRetry={() => void reloadAdmin()}/>;
  const activeCount = products.filter(product => product.active).length;
  const limit = planUsage.plan.productLimit;
  const editedProduct = draft && products.find(product => product.id === draft.id && product.storeId === settings.id);
  const marketingProduct=products.find(product=>product.id===marketingId&&product.storeId===settings.id);
  const saleSettings = (product: Product) => (segment.id!=='fitness'&&segment.id!=='rentals')||product.partyOrderConfig?.enabled ? <div className="catalog-sale-settings"><span><strong>Venda normal</strong><small>{product.trackStock ? product.madeToOrder ? `Sob encomenda ao zerar · ${Math.max(1,product.productionDays)} dia(s)` : 'Somente com estoque' : 'Sem controle de estoque'}</small></span><span><strong>Eventos</strong><small>{product.partyOrderConfig?.enabled ? `Ativo · ${product.partyOrderConfig.leadTimeDays} dia(s) de antecedência` : 'Desativado'}</small></span></div>:null;
  const photoProduct = products.find(product => product.id === photoProductId && product.storeId === settings.id);
  const quickEdit = (product: Product) => <button className="secondary-button" disabled={Boolean(busyId)} onClick={() => openEditor(product)} aria-label={`Editar preço e disponibilidade de ${product.name}`}><Edit3 size={16} aria-hidden="true"/>Ajuste rápido</button>;
  const actions = (product: Product, includeQuick=true) => <>
    <button disabled={Boolean(busyId) || (segment.id === 'fitness' && !product.active)} className={`status-toggle ${product.active ? 'on' : 'off'}`} onClick={() => void toggle(product)} title={segment.id === 'fitness' && !product.active ? 'Publicação Fitness depende da revisão comercial.' : undefined}>{product.active ? <Eye size={14}/> : <EyeOff size={14}/>} {product.active ? 'Ocultar' : 'Publicar'}</button>
    {canCreateContent&&product.active&&product.availabilityStatus==='available'&&product.stockStatus!=='unavailable'&&<button type="button" className="secondary-button" disabled={Boolean(busyId)} onClick={()=>setMarketingId(product.id)} aria-label={`Divulgar ${product.name}`}>Divulgar</button>}
    {includeQuick && quickEdit(product)}
  </>;
  return <>
    <div className="admin-page-title">
      <div><span className="eyebrow">OFERTAS DA LOJA</span><h1>Catálogo</h1><InfoHint>Crie cada tipo no módulo correspondente. Estoque, agenda, acesso e pagamento seguem regras próprias.</InfoHint></div>
      <div className="catalog-create-actions">
        <Link className="primary-button" to="/admin/produtos/novo"><Plus size={18} aria-hidden="true"/>Novo produto</Link>
        <button type="button" className="secondary-button" aria-expanded={batchOpen} onClick={() => setBatchOpen((open) => !open)}>
          <Plus size={16} aria-hidden="true"/>Cadastro rápido em lote
        </button>
        {(canCreateServices || canCreateContent) && (
          <CompactActions label="Mais opções de cadastro">
            {canCreateServices && <Link className="secondary-button" to="/admin/operacao?tab=services">Novo serviço ou consulta</Link>}
            {canCreateContent && <Link className="secondary-button" to="/admin/operacao?tab=links">Novo conteúdo ou link</Link>}
          </CompactActions>
        )}
      </div>
    </div>
    <section className={`admin-card no-padding catalog-products-card${visualCatalog ? ' catalog-products-card--visual' : ''}`}>
      {batchOpen && <BatchProductQuickCreate onClose={() => setBatchOpen(false)} />}
      <div className="vw-catalog-controls">
      <div className="table-toolbar catalog-toolbar"><div className="admin-search"><Search size={18}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder={segmentPresentation ? segment.searchPlaceholder : 'Buscar produto...'} aria-label={segmentPresentation ? segment.searchPlaceholder : 'Buscar produto...'}/></div><label className="catalog-status-filter"><span>Mostrar</span><select aria-label="Filtrar produtos por status" value={status} onChange={event => setStatus(event.target.value)}><option value="active">Publicados</option><option value="hidden">Inativos</option><option value="unavailable">Indisponíveis</option></select></label><span aria-live="polite">{filtered.length} itens</span></div>
      <div className="catalog-view-controls" role="group" aria-label="Visualização do catálogo"><button type="button" className="secondary-button" aria-pressed={visualCatalog} onClick={() => setVisualCatalog(true)}>Ver imagens</button><button type="button" className="secondary-button" aria-pressed={!visualCatalog} onClick={() => setVisualCatalog(false)}>Ver tabela</button></div>
        <SmoothCollapse
          className="vw-catalog-plan"
          variant="bare"
          title={<>
            {activeCount}/{limit ?? '∞'} produtos ativos
            {limit != null && !planUsage.canActivateProduct && <strong> · Limite atingido</strong>}
          </>}
        >
          <p className="vw-reveal">{limit == null ? 'Sem limite de publicação neste plano.' : planUsage.canActivateProduct
            ? `Você ainda pode publicar ${Math.max(0, limit - activeCount)} produto(s).`
            : 'Cadastre como oculto ou desative um produto para liberar espaço.'}</p>
        </SmoothCollapse>
      </div>
      {draft && editedProduct && <form ref={editorRef} className="catalog-quick-editor vw-action-reveal" onSubmit={saveQuick} aria-label={`Ajuste rápido de ${editedProduct.name}`}>
        <div><h2>Ajuste rápido</h2><p>{editedProduct.name}</p></div>{saleSettings(editedProduct)}
        <div className="form-grid"><label>Preço da venda normal<input required type="number" inputMode="decimal" min="0" step="0.01" value={draft.price} onChange={event => setDraft({ ...draft, price: event.target.value })}/></label><label>Preço promocional (opcional)<input type="number" inputMode="decimal" min="0" step="0.01" value={draft.promotion} onChange={event => setDraft({ ...draft, promotion: event.target.value })}/></label></div>{editedProduct.partyOrderConfig?.enabled && <p className="muted">O preço de eventos é independente. <Link to={`/admin/produtos/${editedProduct.id}`}>Configurar venda para eventos</Link></p>}
        <label>Disponibilidade<select value={draft.availability} onChange={event => setDraft({ ...draft, availability: event.target.value as Product['availabilityStatus'] })}><option value="available">Disponível</option><option value="unavailable">Indisponível temporariamente</option><option value="sold_out">Esgotado</option></select></label>
        <InfoHint label="Sobre o ajuste rápido">O estoque e as reservas continuam sendo validados. Este ajuste não altera quantidades.</InfoHint>{editedProduct.stockStatus === 'unavailable' && <p className="catalog-save-error">Este produto tem um bloqueio de estoque. <Link to="/admin/estoque">Revisar estoque e insumos</Link></p>}
        {saveError && <p role="alert" className="catalog-save-error">{saveError}</p>}
        <div className="catalog-quick-editor__actions"><button type="button" className="secondary-button" disabled={Boolean(busyId)} onClick={() => setDraft(null)}>Cancelar</button><button className="primary-button" disabled={Boolean(busyId)}>{busyId ? 'Salvando…' : 'Salvar ajuste'}</button></div>
      </form>}
      {!filtered.length && <div className="catalog-empty"><h2>{products.length ? 'Nenhum produto encontrado' : 'Seu catálogo começa aqui'}</h2><p>{products.length ? 'Tente outro nome ou remova o filtro de status.' : 'Adicione o primeiro item, use o cadastro rápido em lote ou comece com um modelo pronto do seu ramo.'}</p>{products.length ? <button type="button" className="secondary-button" onClick={() => { setQuery(''); setStatus('active'); }}>Limpar busca e filtros</button> : <div className="catalog-empty__actions"><Link className="primary-button" to="/admin/produtos/novo">Adicionar primeiro item</Link><button type="button" className="secondary-button" onClick={() => setBatchOpen(true)}>Cadastro rápido em lote</button><button type="button" className="secondary-button" disabled={templateBusy} onClick={() => void applySegmentTemplate()}><Sparkles size={16} aria-hidden="true"/>{templateBusy ? 'Criando modelo…' : 'Começar com modelo do ramo'}</button></div>}</div>}
      <div className="responsive-table products-desktop-table"><table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Ações rápidas</th><th><span className="sr-only">Mais ações</span></th></tr></thead><tbody>{filtered.map(product => <tr key={product.id}><td><div className="product-cell"><ProductMedia src={product.imageUrl} emoji={product.visualEmoji} imageCount={product.images.length} loading="lazy" decoding="async" alt={product.name} emojiClassName="admin-product-emoji-v060"/><div><strong>{product.name}</strong><span>{product.availabilityStatus !== 'available' || product.stockStatus === 'unavailable' ? 'Indisponível' : product.optionGroups.length ? `${product.optionGroups.length} grupo(s) de opções` : 'Disponível'}</span><small>{product.active ? 'Publicado' : 'Oculto'}</small>{saleSettings(product)}</div></div></td><td>{categories.find(category => category.id === product.categoryId)?.name ?? '—'}</td><td><strong>{currency.format(product.promotionalPrice ?? product.price)}</strong>{product.promotionalPrice != null && <small><del>{currency.format(product.price)}</del></small>}</td><td><div className="catalog-row-quick">{actions(product)}</div></td><td><div className="row-actions"><Link to={`/admin/produtos/${product.id}`} aria-label={`Editar ${product.name}`}><Edit3 size={17}/></Link><Link to={`/admin/produtos/novo?duplicar=${encodeURIComponent(product.id)}`} aria-label={`Duplicar ${product.name}`} title="Duplicar produto"><Copy size={17}/></Link><button disabled={Boolean(busyId)} onClick={() => void remove(product)} aria-label={`Excluir ${product.name}`}><Trash2 size={17}/></button></div></td></tr>)}</tbody></table></div>
      <div className="products-mobile-list" aria-label="Produtos cadastrados">{filtered.map(product => {
        const unavailable = product.availabilityStatus !== 'available' || product.stockStatus === 'unavailable';
        const thumbnail = <ProductMedia
          src={product.imageUrl} emoji={product.visualEmoji} imageCount={product.images.length}
          loading="lazy" decoding="async" width={64} height={64} alt={product.name}
          className="vw-catalog-thumbnail" emojiClassName="vw-catalog-thumbnail admin-product-emoji-v060"
        />;
        return <article className="products-mobile-card" key={product.id}><div className="products-mobile-card__top">
          {hasProductImage(product.imageUrl, product.images.length) ? (
            <button type="button" className="vw-catalog-photo" aria-label={`Ver fotos de ${product.name}`}
              aria-haspopup="dialog" onClick={() => setPhotoProductId(product.id)}>
              {thumbnail}<ZoomIn size={14} aria-hidden="true"/>
            </button>
          ) : thumbnail}
<div><strong>{product.name}</strong><small>{categories.find(category => category.id === product.categoryId)?.name ?? 'Sem categoria'}</small></div><span className={`products-mobile-card__state ${product.active ? 'is-active' : 'is-hidden'}`}>{product.active ? 'Publicado' : 'Oculto'}</span></div><div className="products-mobile-card__meta"><span><small>Preço</small><strong>{currency.format(product.promotionalPrice ?? product.price)}</strong></span><span><small>Disponibilidade</small><strong>{unavailable ? 'Indisponível' : product.trackStock ? `${Number(product.stockQuantity || 0) - Number(product.stockReservedQuantity || 0)} disponíveis` : 'Disponível'}</strong>{product.trackStock && <small>{Number(product.stockQuantity || 0)} físico · {-Number(product.stockReservedQuantity || 0)} reservado(s)</small>}</span></div><div className="vw-product-badges">{product.trackStock&&product.madeToOrder&&<span className="is-preorder">Encomenda ao zerar</span>}{product.partyOrderConfig?.enabled&&<span>Eventos</span>}</div><div className="products-mobile-card__actions">{quickEdit(product)}<CompactActions label={`Mais opções de ${product.name}`}>{actions(product,false)}<Link className="secondary-button" to={`/admin/produtos/${product.id}`}><Edit3 size={15}/>Configurar</Link><Link className="secondary-button" to={`/admin/produtos/novo?duplicar=${encodeURIComponent(product.id)}`} aria-label={`Duplicar ${product.name}`} title="Duplicar produto"><Copy size={16}/>Duplicar</Link><button className="secondary-button" disabled={Boolean(busyId)} onClick={() => void remove(product)} aria-label={`Excluir ${product.name}`}><Trash2 size={16}/>Excluir</button>{saleSettings(product)}</CompactActions></div></article>;
      })}</div>
    </section>
    {photoProduct && <CatalogPhotoPreview key={photoProduct.id} product={photoProduct} onClose={() => setPhotoProductId('')}/>}
    {canCreateContent&&marketingProduct&&marketingProduct.active&&marketingProduct.availabilityStatus==='available'&&marketingProduct.stockStatus!=='unavailable'&&<Suspense fallback={<p role="status">Abrindo divulgação…</p>}><OfferMarketingStudio key={settings.id+':'+marketingProduct.id} source={productMarketingSource(marketingProduct,settings)} settings={settings} close={()=>setMarketingId('')}/></Suspense>}
  </>;
}

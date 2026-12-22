import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  Box,
  Calculator,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../contexts/StoreContext';
import { storeApi } from '../services/storeApi';
import { currency } from '../utils/format';
import { publicStorefrontPath } from '../utils/storefrontRoute';
import { ImageWithFallback } from '../components/ui/ImageWithFallback';
import PrintingDialog from './PrintingDialog';
import PrintingProductOverview from './PrintingProductOverview';
const ProductProjectDialog = lazy(() => import('./ProductProjectDialog'));
const CatalogCostReview = lazy(() => import('./CatalogCostReview'));
import ExternalModelDialog from './ExternalModelDialog';
import { externalModelsApi, type ExternalModel } from './externalModels';
import { evaluateExternalCompliance } from './licenseCompliance';
import type { PrintCosts } from '../modules/types';
import { restFetch } from '../lib/supabaseRest';
import { useBusinessStatus } from '../platform/useBusinessStatus';
import { moduleIsActive } from '../platform/api';
import { productMarketingSource, type MarketingSource } from '../marketing/offerMarketing';
import type { InventoryItem, Product } from '../types';
import {
  FULFILLMENT_MODE_OPTIONS,
  fulfillmentFieldsForMode,
  resolveFulfillmentMode,
  type PrintFulfillmentMode,
} from './printPresets';

const OfferMarketingStudio = lazy(() => import('../marketing/OfferMarketingStudio'));

export default function PrintingCatalog({items=[]}:{items?:InventoryItem[]}) {
  const { products, categories, settings, updateProductCommercial, reloadAdmin } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('active');
  const [category, setCategory] = useState('all');
  const [editing, setEditing] = useState<Product>();
  const [project,setProject]=useState<Product>();
  const [costReview,setCostReview]=useState<string>();
  const [overview, setOverview] = useState<{productId: string; storeId: string}>();
  const [price, setPrice] = useState('');
  const [published, setPublished] = useState(true);
  const [editMode, setEditMode] = useState<PrintFulfillmentMode>('made_to_order');
  const [editDays, setEditDays] = useState('2');
  const [editStock, setEditStock] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const { state: business } = useBusinessStatus(settings.id);
  const [marketing, setMarketing] = useState<MarketingSource>();
  const [external, setExternal] = useState(false);
  const [review, setReview] = useState<ExternalModel>();
  const [sources, setSources] = useState<ExternalModel[]>([]);
  const [sourceError, setSourceError] = useState('');
  const [defaults, setDefaults] = useState<PrintCosts>();
  const [favorites, setFavorites] = useState<import('../modules/printing3d').PrintFavorites>();

  const refreshSources = async () => {
    try {
      setSources(await externalModelsApi.list(settings.id));
      setSourceError('');
    } catch {
      setSourceError(
        'Não foi possível carregar as permissões dos projetos importados. Tente novamente; a importação exige a atualização do servidor.',
      );
    }
  };

  useEffect(() => {
    let active = true;
    setSources([]);
    setDefaults(undefined);
    setFavorites(undefined);
    setSourceError('');
    void externalModelsApi
      .list(settings.id)
      .then((rows) => {
        if (active) setSources(rows);
      })
      .catch(() => {
        if (active) {
          setSourceError(
            'Não foi possível carregar as permissões dos projetos importados. Tente novamente; a importação exige a atualização do servidor.',
          );
        }
      });
    void restFetch<{ print_cost_defaults?: PrintCosts; print_calculator_favorites?: import('../modules/printing3d').PrintFavorites }[]>(
      `food_module_settings?select=*&store_id=eq.${encodeURIComponent(settings.id)}&limit=1`,
    )
      .then((rows) => {
        if (active) {setDefaults(rows[0]?.print_cost_defaults);setFavorites(rows[0]?.print_calculator_favorites); }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settings.id]);

  // Open MakerWorld dialog when navigated via ?importar=makerworld
  useEffect(() => {
    if (searchParams.get('importar') === 'makerworld' && !sourceError) {
      setReview(undefined);
      setExternal(true);
      const next = new URLSearchParams(searchParams);
      next.delete('importar');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, sourceError]);

  useEffect(()=>{
    const id=searchParams.get('projeto');
    const found=id&&products.find(p=>p.id===id&&p.storeId===settings.id);
    if(found){setProject(found);const next=new URLSearchParams(searchParams);next.delete('projeto');setSearchParams(next,{replace:true});}
  },[searchParams,products,settings.id,setSearchParams]);
  const sourceByProduct = useMemo(() => new Map(sources.map((s) => [s.product_id, s])), [sources]);

  const complianceSummary = useMemo(() => {
    let pending = 0;
    let expired = 0;
    for (const s of sources) {
      const prod = products.find((p) => p.id === s.product_id);
      const result = evaluateExternalCompliance(s, Boolean(prod && prod.images.length > 0));
      if (!result.readyToPublish) pending += 1;
      if (result.expiredReview) expired += 1;
    }
    return { total: sources.length, pending, expired };
  }, [sources, products]);

  const shown = products.filter(
    (p) =>
      (category === 'all' || p.categoryId === category) &&
      (!query ||
        [p.name, p.internalCode, p.description].some((v) =>
          v?.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')),
        )) &&
      (filter === 'hidden' ? !p.active :
        filter === 'imported' ? sourceByProduct.has(p.id) :
        p.active && (filter === 'active' ||
          (filter === 'made' && p.madeToOrder) ||
          (filter === 'ready' && !p.madeToOrder))),
  );

  return (
    <>
      <div className="p3-toolbar" data-tour="catalog-toolbar">
        <label className="p3-search">
          <Search size={18} aria-hidden="true" />
          <input
            aria-label="Buscar peça do catálogo"
            placeholder="Nome, código ou descrição da peça"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Link className="primary-button" to="/admin/produtos/novo">
          <Plus size={17} aria-hidden="true" />
          Cadastrar peça
        </Link>
        <Link className="secondary-button" to="/admin/impressao-3d/custos">
          <Calculator size={16} aria-hidden="true" />
          Calcular e criar peça
        </Link>
        <button type="button" className="secondary-button" onClick={()=>setCostReview(settings.id)}>Revisar custos dos projetos</button>
        <button
          type="button"
          className="secondary-button"
          disabled={!!sourceError}
          onClick={() => {
            setReview(undefined);
            setExternal(true);
          }}
        >
          Trazer do MakerWorld
        </button>
        <a className="secondary-button" href={publicStorefrontPath(settings.slug)} target="_blank" rel="noreferrer">
          <ExternalLink size={16} aria-hidden="true" />
          Ver vitrine
        </a>
      </div>

      <div className="p3-filters" data-tour="catalog-filters">
        <div className="p3-chips">
          {[
            ['active', 'Ativas'],
            ['ready', 'Peças prontas'],
            ['made', 'Sob encomenda'],
            ['hidden', 'Inativas'],
            ...(sources.length > 0 ? [['imported', `MakerWorld / Licenças (${sources.length})`]] : []),
          ].map(([id, label]) => (
            <button type="button" aria-pressed={filter === id} key={id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <label>
          Categoria
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <Link to="/admin/categorias">Organizar categorias</Link>
      </div>

      {complianceSummary.total > 0 && (complianceSummary.pending > 0 || complianceSummary.expired > 0) && (
        <div className="p3-active-queue" role="status">
          <span>
            <ShieldCheck size={17} aria-hidden="true" />{' '}
            <strong>Escudo Anti-Copyright:</strong>{' '}
            {complianceSummary.pending > 0
              ? `${complianceSummary.pending} modelo(s) importado(s) aguardam foto própria, licença ou revisão de preço.`
              : ''}
            {complianceSummary.expired > 0
              ? ` ${complianceSummary.expired} autorização(ões) com data de conferência vencida.`
              : ''}
          </span>
          <button type="button" className="secondary-button" onClick={() => setFilter('imported')}>
            Ver modelos importados
          </button>
        </div>
      )}

      {sourceError && (
        <div className="p3-error" role="alert">
          {sourceError}
          <button type="button" className="secondary-button" onClick={() => void refreshSources()}>
            Tentar novamente
          </button>
        </div>
      )}
      {notice && (
        <p className="p3-success" role="status">
          {notice}
        </p>
      )}

      <div className="p3-catalog-grid" data-tour="catalog-grid">
        {shown.map((p) => {
          const ext = sourceByProduct.get(p.id);
          const compliance = ext ? evaluateExternalCompliance(ext, p.images.length > 0) : null;
          const mode = resolveFulfillmentMode(p);
          const availableStock = Math.max(0, (p.stockQuantity || 0) - (p.stockReservedQuantity || 0));
          const stockBreakdown = p.trackStock ? `${p.stockQuantity ?? 0} físicas · ${p.stockReservedQuantity ?? 0} reservadas` : '';
          const badgeLabel = !p.active
            ? 'Oculta'
            : mode === 'hybrid'
              ? 'Estoque + encomenda'
              : mode === 'in_stock'
                ? 'Pronta entrega'
                : 'Sob encomenda';
          return (
            <article className="p3-product" key={p.id}>
              <div className="p3-product-image">
                <ImageWithFallback src={p.imageUrl} fallbackSrc="/assets/placeholder-catalog.svg" alt={p.name} />
                <span className={'p3-badge ' + (!p.active ? 'is-muted' : mode === 'in_stock' ? 'is-green' : '')}>
                  {badgeLabel}
                </span>
              </div>
              <div className="p3-product-body">
                <small>
                  {categories.find((c) => c.id === p.categoryId)?.name || 'Sem categoria'}
                  {p.internalCode && ' · ' + p.internalCode}
                </small>
                <h2>{p.name}</h2>
                {ext && compliance && (
                  <div
                    className={
                      'p3-external-source ' +
                      (ext.permission === 'prohibited'
                        ? 'is-blocked'
                        : compliance.readyToPublish && !compliance.expiredReview
                          ? 'is-safe'
                          : 'is-warn')
                    }
                  >
                    <small>
                      {ext.permission === 'prohibited' ? (
                        <Ban size={13} aria-hidden="true" />
                      ) : compliance.readyToPublish && !compliance.expiredReview ? (
                        <ShieldCheck size={13} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={13} aria-hidden="true" />
                      )}{' '}
                      {compliance.expiredReview ? 'Conferência da autorização vencida · ' : ''}
                      {ext.permission === 'confirmed'
                        ? compliance.readyToPublish
                          ? 'Licença e fotos conferidas'
                          : `Falta ${5 - compliance.completedCount} item(ns) para publicar`
                        : ext.permission === 'prohibited'
                          ? 'Uso comercial proibido (oculto)'
                          : 'Permissão comercial pendente / restrita'}
                    </small>
                    <button
                      type="button"
                      className="p3-text-button"
                      onClick={() => {
                        setReview(ext);
                        setExternal(true);
                      }}
                    >
                      Revisar origem e licença
                    </button>
                  </div>
                )}
                <p>
                  {mode === 'hybrid'
                    ? `${availableStock} disponível(is) · se zerar, ${p.productionDays || 2}d`
                    : mode === 'in_stock'
                      ? `${availableStock} disponível(is)`
                      : `Produção em ${p.productionDays || 2} dia(s)`}
                  {p.optionGroups.length > 0 ? ` · ${p.optionGroups.length} especificação(ões)` : ''}
                </p>
                {stockBreakdown && <small>{stockBreakdown}</small>}
                <strong>{currency.format(p.promotionalPrice ?? p.price)}</strong>
                <div className="p3-row">
                  <Link className="primary-button" to={'/admin/produtos/' + p.id}><Pencil size={15} aria-hidden="true"/> Editar produto</Link>
                  <button type="button" className="secondary-button" onClick={() => setOverview({productId: p.id, storeId: settings.id})}>Ver detalhes</button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setEditing(p);
                      setPrice(String(p.price));
                      setPublished(p.active);
                      setEditMode(resolveFulfillmentMode(p));
                      setEditDays(String(p.productionDays || 2));
                      setEditStock(String(p.stockQuantity ?? 0));
                      setError('');
                    }}
                  >
                    Preço, estoque e publicação
                  </button>
                  <button type="button" className="secondary-button" onClick={()=>setProject(p)}><Calculator size={15}/> Projeto 3D e custos</button>
                  {moduleIsActive(business, 'creator') && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        try {
                          setMarketing(productMarketingSource(p, settings));
                        } catch (e) {
                          setNotice((e as Error).message);
                        }
                      }}
                    >
                      Divulgar
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {!shown.length && (
        <div className="p3-empty">
          <Box aria-hidden="true" />
          <h2>{products.length ? 'Nenhuma peça neste filtro' : 'Monte seu catálogo de peças'}</h2>
          <p>
            Cadastre fotos, preço e prazo, use a Calculadora para gerar produtos com preço declarado ou traga projetos do MakerWorld com
            proteção jurídica.
          </p>
          <div className="p3-row">
            <Link className="primary-button" to="/admin/produtos/novo">
              Cadastrar peça
            </Link>
            <Link className="secondary-button" to="/admin/impressao-3d/custos">
              Calcular e criar peça
            </Link>
          </div>
        </div>
      )}

      {marketing && (
        <Suspense fallback={<p role="status">Preparando divulgação…</p>}>
          <OfferMarketingStudio source={marketing} settings={settings} close={() => setMarketing(undefined)} />
        </Suspense>
      )}
      {external && (
        <ExternalModelDialog
          key={settings.id + ':' + (review?.product_id || 'new')}
          model={review}
          defaults={defaults}
          favorites={favorites}
          close={() => setExternal(false)}
          saved={async () => {
            await refreshSources();
            await reloadAdmin({ silent: true, force: true });
          }}
        />
      )}
      {overview?.storeId === settings.id && <PrintingProductOverview productId={overview.productId} close={() => setOverview(undefined)}/>}
      {costReview===settings.id&&<Suspense fallback={<p role="status">Abrindo revisão de custos…</p>}><CatalogCostReview key={settings.id} products={products.filter(product=>product.storeId===settings.id)} close={()=>setCostReview(undefined)} saved={()=>reloadAdmin({silent:true,force:true})}/></Suspense>}
      {project?.storeId===settings.id&&<Suspense fallback={<p role="status">Abrindo projeto…</p>}><ProductProjectDialog key={`${project.storeId}:${project.id}`} product={project} items={items} defaults={defaults} favorites={favorites} legacyCosts={sourceByProduct.get(project.id)?.costs||undefined} close={()=>setProject(undefined)} saved={async()=>{await reloadAdmin({silent:true,force:true});}}/></Suspense>}
      {editing?.storeId === settings.id && (
        <PrintingDialog
          title={'Regra de venda, preço e publicação · ' + editing.name}
          busy={busy}
          close={() => setEditing(undefined)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setError('');
              try {
                const parsedStock = Math.max(0, Math.trunc(Number(editStock) || 0));
                const nextFulfillment = fulfillmentFieldsForMode(
                  editMode,
                  Number(editDays),
                  parsedStock,
                );
                const stockChanged =
                  nextFulfillment.trackStock &&
                  (!editing.trackStock || parsedStock !== Number(editing.stockQuantity ?? 0));
                const ruleChanged =
                  editing.madeToOrder !== nextFulfillment.madeToOrder ||
                  editing.trackStock !== nextFulfillment.trackStock ||
                  (nextFulfillment.madeToOrder && editing.productionDays !== nextFulfillment.productionDays) ||
                  stockChanged;

                const commercialChanged =
                  Number(price) !== editing.price || published !== editing.active;

                if (ruleChanged) {
                  await storeApi.setProductFulfillmentMode(settings.id, editing.id, {
                    mode: editMode,
                    productionDays: nextFulfillment.productionDays,
                    stockQuantity: stockChanged ? parsedStock : undefined,
                  });
                }
                if (commercialChanged || !ruleChanged) {
                  await updateProductCommercial(editing.id, {
                    price: Number(price),
                    promotionalPrice: editing.promotionalPrice,
                    active: published,
                  });
                }
                if (ruleChanged) {
                  await reloadAdmin({ silent: true, force: true });
                  setNotice('Regra de estoque/encomenda, saldo e preço atualizados.');
                } else {
                  setNotice('Preço e publicação atualizados no catálogo.');
                }
                setEditing(undefined);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            <label>
              Preço base da peça (R$)
              <input required type="number" min="0" step=".01" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            {editing.promotionalPrice != null && <p>Esta peça tem preço promocional. Edite a ficha para revisar a promoção.</p>}

            <fieldset className="p3-fulfillment-picker">
              <legend>Regra de negócio da peça</legend>
              <div className="p3-fulfillment-cards" role="radiogroup" aria-label="Regra de negócio da peça">
                {FULFILLMENT_MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={editMode === m.id}
                    className={'p3-fulfillment-card' + (editMode === m.id ? ' is-selected' : '')}
                    onClick={() => setEditMode(m.id)}
                  >
                    <div>
                      <strong>{m.label}</strong>
                      <small>{m.summary}</small>
                    </div>
                  </button>
                ))}
              </div>
              <p className="p3-rule-explainer">
                {FULFILLMENT_MODE_OPTIONS.find((m) => m.id === editMode)?.ruleDetail}
              </p>

              {(editMode === 'made_to_order' || editMode === 'hybrid') && (
                <label>
                  Prazo de produção (dias úteis)
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={editDays}
                    onChange={(e) => setEditDays(e.target.value)}
                  />
                </label>
              )}

              {(editMode === 'in_stock' || editMode === 'hybrid') && (
                <>
                  <label>
                    {editing.trackStock ? 'Estoque físico de peças prontas' : 'Estoque inicial de peças prontas'}
                    <input
                      type="number"
                      min={editing.stockReservedQuantity || 0}
                      max="2147483647"
                      step="1"
                      value={editStock}
                      onChange={(e) => setEditStock(e.target.value)}
                    />
                  </label>
                  <p className="p3-footnote">
                    {Number(editing.stockReservedQuantity || 0) > 0
                      ? `${editing.stockReservedQuantity} reservada(s) em pedidos · `
                      : ''}
                    Disponível após salvar:{' '}
                    <strong>
                      {Math.max(0, Math.trunc(Number(editStock) || 0) - Number(editing.stockReservedQuantity || 0))} peça(s)
                    </strong>
                    . Movimentações completas ficam em{' '}
                    <Link to="/admin/estoque?avancado=1&visao=produtos">Estoque de peças prontas</Link>.
                  </p>
                </>
              )}
            </fieldset>

            <label className="p3-check">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              Publicar no catálogo
            </label>
            {error && (
              <p role="alert" className="p3-error">
                {error}
              </p>
            )}
            <div className="p3-row">
              <button className="primary-button" disabled={busy}>
                Salvar alteração
              </button>
              <Link className="secondary-button" to={'/admin/produtos/' + editing.id}>
                <Pencil size={15} aria-hidden="true"/> Editar ficha e opções
              </Link>
            </div>
          </form>
        </PrintingDialog>
      )}
    </>
  );
}

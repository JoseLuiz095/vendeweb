import './admin-clarity.css';
import { InfoHint } from '../../components/ui/InfoHint';
import { AnimatedDrawer, SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { CheckCircle2, Edit3, EyeOff, Layers, PackageCheck, Plus, Save, Search, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { useToast } from '../../contexts/ToastContext';
import type { Category } from '../../types';
import { slugify } from '../../utils/format';
import { createId } from '../../utils/id';
import { getBusinessSegment } from '../../segments/businessSegments';
import { catalogExamples } from '../../segments/CatalogSetupFields';

const empty = (storeId: string, sortOrder: number): Category => ({ id: createId(), storeId, name: '', slug: '', description: '', active: true, sortOrder });

export default function CategoriesAdmin() {
  const { categories, products, settings, saveCategory, deleteCategory, loading, error, reloadAdmin } = useStore();
  const { showToast } = useToast();
  const [selected, setSelected] = useState<Category | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const form = selected ?? empty(settings.id, (categories.length + 1) * 10);
  const segment = getBusinessSegment(settings.visualTheme);
  const legacyFoodCategories = !['food','confectionery'].includes(segment.id) ? categories.filter(category =>
    category.active && ['lanches','porcoes','bebidas','sobremesas'].includes(category.slug) &&
    !products.some(product => product.categoryId === category.id)) : [];

  const stats = useMemo(() => ({
    total: categories.length,
    active: categories.filter((category) => category.active).length,
    linkedProducts: products.filter((product) => categories.some((category) => category.id === product.categoryId)).length,
  }), [categories, products]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return categories;
    return categories.filter((category) => [category.name, category.slug, category.description].some((value) => value?.toLowerCase().includes(normalized)));
  }, [categories, query]);

  if (loading) return <LoadingState label="Carregando categorias..." />;
  if (error) return <ErrorState message={error} onRetry={() => void reloadAdmin()} />;

  const openNewDrawer = () => {
    setSelected(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (category: Category) => {
    setSelected(structuredClone(category));
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    if (busy) return;
    setDrawerOpen(false);
    setSelected(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const formEl = event.currentTarget as HTMLFormElement;
    const fd = new FormData(formEl);
    const category: Category = {
      ...form,
      name: String(fd.get('name') || '').trim(),
      slug: String(fd.get('slug') || '').trim() || slugify(String(fd.get('name') || '')),
      description: String(fd.get('description') || '').trim(),
      active: fd.get('active') === 'on',
      sortOrder: Number(fd.get('sortOrder') || 0),
    };
    setBusy(true);
    try {
      await saveCategory(category);
      showToast(selected ? 'Categoria atualizada.' : 'Categoria cadastrada.', 'success');
      setSelected(null);
      setDrawerOpen(false);
      formEl.reset();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar categoria.', 'error');
    } finally { setBusy(false); }
  };

  const remove = async (category: Category) => {
    const count = products.filter((product) => product.categoryId === category.id).length;
    if (count) {
      showToast(`A categoria possui ${count} produto(s). Recategorize-os antes de excluir.`, 'error');
      return;
    }
    if (!confirm(`Excluir a categoria ${category.name}?`)) return;
    try {
      await deleteCategory(category.id);
      showToast('Categoria removida.', 'success');
      if (selected?.id === category.id) {
        setSelected(null);
        setDrawerOpen(false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir categoria.', 'error');
    }
  };

  return <>
    <div className="admin-page-title admin-page-title--categories">
      <div>
        <span className="eyebrow">ORGANIZAÇÃO</span>
        <h1>Categorias</h1>
        <InfoHint label="Sobre Categorias">Organize a vitrine sem poluir o catálogo. Categorias ocultas deixam de aparecer para o cliente.</InfoHint>
      </div>
      <button className="primary-button" type="button" onClick={openNewDrawer}><Plus size={18}/>Nova categoria</button>
    </div>

    {legacyFoodCategories.length > 0 && <section className="admin-card" aria-label="Revisar categorias iniciais">
      <h2>Confira as categorias do seu negócio</h2>
      <p>Estas categorias estão vazias e podem ter vindo da configuração antiga: {legacyFoodCategories.map(category=>category.name).join(', ')}.</p>
      <p>Revise os nomes ou oculte as que não usa. Seus produtos e categorias personalizados serão preservados.</p>
      <div className="row-actions">
        {legacyFoodCategories.map(category=><button type="button" className="secondary-button" key={category.id} onClick={()=>openEditDrawer(category)}>Revisar {category.name}</button>)}
      </div>
    </section>}
    <div className="category-stat-grid">
      <article><span><Layers size={18}/></span><div><small>Total</small><strong>{stats.total}</strong></div></article>
      <article><span><CheckCircle2 size={18}/></span><div><small>Ativas</small><strong>{stats.active}</strong></div></article>
      <article><span><PackageCheck size={18}/></span><div><small>Itens</small><strong>{stats.linkedProducts}</strong></div></article>
    </div>

    <div className="categories-workspace categories-workspace--single">
      <section className="admin-card category-list-card">
        <div className="category-list-toolbar">
          <div>
            <span className="eyebrow">CATÁLOGO</span>
            <h2>Suas categorias</h2>
          </div>
          <div className="admin-search category-search"><Search size={17}/><input value={query} onChange={(event)=>setQuery(event.target.value)} aria-label="Buscar categoria" placeholder="Buscar categoria..."/></div>
        </div>

        <div className="category-table-head" aria-hidden="true"><span>Categoria</span><span>Produtos</span><span>Status</span><span>Ordem</span><span>Ações</span></div>
        <div className="category-modern-list">
          {filtered.length === 0 && <div className="category-empty"><Search size={22}/><strong>Nenhuma categoria encontrada</strong><span>Tente outro termo de pesquisa.</span></div>}
          {filtered.map((category) => {
            const count = products.filter((product) => product.categoryId === category.id).length;
            return <article className={selected?.id === category.id && drawerOpen ? 'is-selected' : ''} key={category.id}>
              <div className="category-main-cell"><div className="category-avatar">{category.name.slice(0, 1).toUpperCase()}</div><div><strong>{category.name}</strong><span>/{category.slug}</span>{category.description && <small>{category.description}</small>}</div></div>
              <div className="category-count-cell"><strong>{count}</strong><span>{count === 1 ? 'produto' : 'produtos'}</span></div>
              <div><span className={`category-status ${category.active ? 'is-active' : 'is-hidden'}`}>{category.active ? <CheckCircle2 size={14}/> : <EyeOff size={14}/>} {category.active ? 'Ativa' : 'Oculta'}</span></div>
              <div className="category-order-cell">{category.sortOrder}</div>
              <div className="row-actions category-row-actions"><button type="button" onClick={() => openEditDrawer(category)} title="Editar" aria-label={`Editar ${category.name}`}><Edit3 size={16}/></button><button type="button" onClick={() => void remove(category)} title={count ? 'Remova ou recategorize os produtos primeiro' : 'Excluir'} aria-label={`Excluir ${category.name}`}><Trash2 size={16}/></button></div>
            </article>;
          })}
        </div>
      </section>
    </div>

    <AnimatedDrawer
      open={drawerOpen}
      onOpenChange={(next) => { if (!next) closeDrawer(); else setDrawerOpen(true); }}
      eyebrow={selected ? 'EDITAR CATEGORIA' : 'NOVA CATEGORIA'}
      title={selected ? 'Atualizar categoria' : 'Adicionar categoria'}
      description="Crie grupos simples para o cliente encontrar os itens. As alterações aparecem na vitrine após salvar."
      size="sm"
      busy={busy}
    >
      <form className="stack-form category-form" key={selected?.id ?? 'new'} onSubmit={submit}>
        <label>Nome<input name="name" required defaultValue={form.name} placeholder={`Ex.: ${catalogExamples[segment.id].split(',')[0]}`} /></label>
        <label className="switch-row category-active-switch"><span><strong>Visível na vitrine</strong></span><input name="active" type="checkbox" defaultChecked={form.active}/></label>
        <SmoothCollapse className="admin-secondary-details" variant="bare" title="Mais detalhes (opcional)">
          <div className="stack-form">
            <label>Endereço da categoria (slug)<input name="slug" defaultValue={form.slug} placeholder="Gerado automaticamente" /></label>
            <label>Descrição<textarea name="description" rows={3} defaultValue={form.description} /></label>
            <label>Ordem de exibição<input name="sortOrder" type="number" min="0" defaultValue={form.sortOrder} /></label>
          </div>
        </SmoothCollapse>
        <div className="row-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={closeDrawer}>Cancelar</button>
          <button className="primary-button" disabled={busy} type="submit">{selected ? <Save size={18}/> : <Plus size={18}/>} {busy ? 'Salvando...' : selected ? 'Salvar alterações' : 'Adicionar categoria'}</button>
        </div>
      </form>
    </AnimatedDrawer>
  </>;
}

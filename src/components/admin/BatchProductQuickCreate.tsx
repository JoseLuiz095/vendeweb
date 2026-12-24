import { ImagePlus, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import type { Product } from '../../types';
import { slugify } from '../../utils/format';
import { createId } from '../../utils/id';

type BatchRow = {
  key: string;
  name: string;
  categoryId: string;
  newCategory: string;
  inlineCategoryOpen: boolean;
  price: string;
  file: File | null;
  error?: string;
};

const emptyRow = (defaultCategoryId = ''): BatchRow => ({
  key: createId(),
  name: '',
  categoryId: defaultCategoryId,
  newCategory: '',
  inlineCategoryOpen: false,
  price: '',
  file: null,
});

export function BatchProductQuickCreate({ onClose }: { onClose: () => void }) {
  const { settings, categories, products, saveCategory, saveProduct, uploadProductImages, planUsage, reloadAdmin } = useStore();
  const { showToast } = useToast();
  const activeCategories = categories.filter((c) => c.storeId === settings.id && c.active);
  const [rows, setRows] = useState<BatchRow[]>(() => [
    emptyRow(activeCategories[0]?.id || ''),
    emptyRow(activeCategories[0]?.id || ''),
    emptyRow(activeCategories[0]?.id || ''),
  ]);
  const [saving, setSaving] = useState(false);
  const [creatingRowKey, setCreatingRowKey] = useState('');
  const [formError, setFormError] = useState('');
  const storeRef = useRef(settings.id);
  storeRef.current = settings.id;

  const updateRow = (key: string, patch: Partial<BatchRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch, error: undefined } : row)));
    setFormError('');
  };

  const createInlineCategory = async (row: BatchRow): Promise<string> => {
    const rawName = row.newCategory.trim();
    const slug = slugify(rawName);
    if (!slug) throw new Error('Informe um nome válido para a nova categoria.');
    const existing = categories.find((c) => c.storeId === settings.id && (c.slug === slug || slugify(c.name) === slug));
    if (existing) {
      if (!existing.active) throw new Error(`A categoria "${existing.name}" já existe, mas está oculta.`);
      return existing.id;
    }
    const id = createId();
    const maxSort = Math.max(0, ...categories.filter((c) => c.storeId === settings.id).map((c) => c.sortOrder));
    await saveCategory(
      { id, storeId: settings.id, name: rawName, slug, description: '', active: true, sortOrder: maxSort + 10 },
      { preserveDraft: true },
    );
    return id;
  };

  const handleCreateInlineCategory = async (row: BatchRow) => {
    if (creatingRowKey || saving) return;
    setCreatingRowKey(row.key);
    try {
      const id = await createInlineCategory(row);
      if (storeRef.current === settings.id) {
        updateRow(row.key, { categoryId: id, newCategory: '', inlineCategoryOpen: false });
        showToast('Categoria criada.', 'success');
      }
    } catch (cause) {
      updateRow(row.key, { error: cause instanceof Error ? cause.message : 'Erro ao criar categoria.' });
    } finally {
      setCreatingRowKey('');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const filled = rows.filter((r) => r.name.trim() || r.price.trim() || r.newCategory.trim() || r.file);
    if (!filled.length) {
      setFormError('Preencha pelo menos um item para salvar o lote.');
      return;
    }

    let hasValidationError = false;
    const validated = rows.map((row) => {
      const isFilled = Boolean(row.name.trim() || row.price.trim() || row.newCategory.trim() || row.file);
      if (!isFilled) return row;
      const price = Number(row.price);
      if (!row.name.trim()) {
        hasValidationError = true;
        return { ...row, error: 'Informe o nome.' };
      }
      if (!row.price.trim() || !Number.isFinite(price) || price < 0) {
        hasValidationError = true;
        return { ...row, error: 'Preço inválido.' };
      }
      if (!row.categoryId && !row.newCategory.trim()) {
        hasValidationError = true;
        return { ...row, error: 'Escolha ou crie uma categoria.' };
      }
      return row;
    });

    if (hasValidationError) {
      setRows(validated);
      setFormError('Revise os campos destacados antes de salvar o lote.');
      return;
    }

    setSaving(true);
    setFormError('');
    const storeId = settings.id;
    const categoryCache = new Map<string, string>();
    const limit = planUsage.plan.productLimit;
    let activeCount = products.filter((p) => p.active).length;
    let baseSort = Math.max(0, ...products.map((p) => p.sortOrder));
    let created = 0;
    const remainingRows: BatchRow[] = [];

    for (const row of filled) {
      if (storeRef.current !== storeId) break;
      try {
        let categoryId = row.categoryId;
        if (!categoryId && row.newCategory.trim()) {
          const slug = slugify(row.newCategory.trim());
          if (categoryCache.has(slug)) {
            categoryId = categoryCache.get(slug)!;
          } else {
            categoryId = await createInlineCategory(row);
            categoryCache.set(slug, categoryId);
          }
        }
        const price = Number(row.price);
        const canPublish = limit == null || activeCount < limit;
        if (canPublish) activeCount += 1;
        baseSort += 10;
        const id = createId();
        const product: Product = {
          id,
          storeId,
          categoryId,
          name: row.name.trim(),
          slug: `${slugify(row.name.trim()) || 'produto'}-${id.slice(0, 6)}`,
          description: '',
          price,
          imageUrl: '',
          images: [],
          gallery: [],
          preparationTimeMinutes: 0,
          variations: [],
          addons: [],
          featured: false,
          active: canPublish,
          madeToOrder: false,
          productionDays: 0,
          stockStatus: 'available',
          availabilityStatus: 'available',
          trackStock: false,
          stockQuantity: undefined,
          stockReservedQuantity: 0,
          sortOrder: baseSort,
          optionGroups: [],
        };
        await saveProduct(product, { isNew: true });
        if (row.file) {
          try {
            await uploadProductImages(id, [row.file], []);
          } catch {
            // Produto salvo mesmo se o upload da foto opcional falhar.
          }
        }
        created += 1;
      } catch (cause) {
        remainingRows.push({
          ...row,
          error: cause instanceof Error ? cause.message : 'Falha ao salvar este item.',
        });
      }
    }

    await reloadAdmin({ silent: true, force: true });
    setSaving(false);

    if (remainingRows.length) {
      setRows(remainingRows);
      setFormError(`${created} item(ns) salvo(s), mas ${remainingRows.length} não pôde/puderam ser salvo(s).`);
      return;
    }

    showToast(`${created} ${created === 1 ? 'produto cadastrado' : 'produtos cadastrados'} no lote.`, 'success');
    onClose();
  };

  return (
    <form className="catalog-batch-panel" onSubmit={handleSubmit} aria-label="Cadastro rápido em lote">
      <div className="catalog-batch-panel__head">
        <div>
          <span className="eyebrow">CADASTRO RÁPIDO EM LOTE</span>
          <h2>Adicionar vários itens de uma vez</h2>
          <p>Preencha apenas nome, categoria, preço e foto opcional. Detalhes avançados podem ser ajustados depois.</p>
        </div>
        <button type="button" className="secondary-button compact-button" onClick={onClose} disabled={saving} aria-label="Fechar cadastro em lote">
          <X size={16} aria-hidden="true" />Fechar
        </button>
      </div>

      <div className="catalog-batch-grid" role="table" aria-label="Itens do lote">
        <div className="catalog-batch-row catalog-batch-row--header" role="row">
          <span role="columnheader">Nome *</span>
          <span role="columnheader">Categoria *</span>
          <span role="columnheader">Preço (R$) *</span>
          <span role="columnheader">Foto opcional</span>
          <span role="columnheader"><span className="sr-only">Remover</span></span>
        </div>

        {rows.map((row, index) => (
          <div className={`catalog-batch-row ${row.error ? 'has-error' : ''}`} role="row" key={row.key}>
            <div className="catalog-batch-cell" role="cell">
              <label className="sr-only" htmlFor={`batch-name-${row.key}`}>Nome do item {index + 1}</label>
              <input
                id={`batch-name-${row.key}`}
                type="text"
                value={row.name}
                disabled={saving}
                placeholder={`Item ${index + 1}`}
                onChange={(e) => updateRow(row.key, { name: e.target.value })}
              />
            </div>

            <div className="catalog-batch-cell catalog-batch-cell--category" role="cell">
              {!row.inlineCategoryOpen ? (
                <div className="catalog-batch-category-select">
                  <label className="sr-only" htmlFor={`batch-cat-${row.key}`}>Categoria do item {index + 1}</label>
                  <select
                    id={`batch-cat-${row.key}`}
                    value={row.categoryId}
                    disabled={saving}
                    onChange={(e) => {
                      if (e.target.value === '__new__') {
                        updateRow(row.key, { inlineCategoryOpen: true, categoryId: '' });
                      } else {
                        updateRow(row.key, { categoryId: e.target.value });
                      }
                    }}
                  >
                    <option value="">Selecione…</option>
                    {activeCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                    <option value="__new__">+ Nova categoria…</option>
                  </select>
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    disabled={saving}
                    onClick={() => updateRow(row.key, { inlineCategoryOpen: true })}
                    title="Criar categoria inline"
                  >
                    <Plus size={14} aria-hidden="true" />Nova
                  </button>
                </div>
              ) : (
                <div className="catalog-batch-category-inline">
                  <label className="sr-only" htmlFor={`batch-newcat-${row.key}`}>Nova categoria do item {index + 1}</label>
                  <input
                    id={`batch-newcat-${row.key}`}
                    type="text"
                    value={row.newCategory}
                    disabled={saving || creatingRowKey === row.key}
                    placeholder="Nome da categoria"
                    onChange={(e) => updateRow(row.key, { newCategory: e.target.value })}
                  />
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    disabled={saving || creatingRowKey === row.key || !row.newCategory.trim()}
                    onClick={() => void handleCreateInlineCategory(row)}
                  >
                    {creatingRowKey === row.key ? '…' : 'Criar'}
                  </button>
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    disabled={saving}
                    onClick={() => updateRow(row.key, { inlineCategoryOpen: false, newCategory: '' })}
                    aria-label="Cancelar nova categoria"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="catalog-batch-cell" role="cell">
              <label className="sr-only" htmlFor={`batch-price-${row.key}`}>Preço do item {index + 1}</label>
              <input
                id={`batch-price-${row.key}`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={row.price}
                disabled={saving}
                placeholder="0,00"
                onChange={(e) => updateRow(row.key, { price: e.target.value })}
              />
            </div>

            <div className="catalog-batch-cell catalog-batch-cell--photo" role="cell">
              <label className="catalog-batch-photo-btn">
                <ImagePlus size={15} aria-hidden="true" />
                <span>{row.file ? row.file.name : 'Foto'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={saving}
                  onChange={(e) => updateRow(row.key, { file: e.target.files?.[0] || null })}
                />
              </label>
              {row.file && (
                <button
                  type="button"
                  className="secondary-button compact-button"
                  onClick={() => updateRow(row.key, { file: null })}
                  aria-label={`Remover foto do item ${index + 1}`}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="catalog-batch-cell catalog-batch-cell--remove" role="cell">
              <button
                type="button"
                className="secondary-button compact-button"
                disabled={saving || rows.length <= 1}
                onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                aria-label={`Remover linha ${index + 1}`}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>

            {row.error && <p className="catalog-batch-row__error" role="alert">{row.error}</p>}
          </div>
        ))}
      </div>

      {formError && <p className="catalog-save-error" role="alert">{formError}</p>}

      <div className="catalog-batch-panel__actions">
        <button
          type="button"
          className="secondary-button"
          disabled={saving || rows.length >= 20}
          onClick={() => setRows((current) => [...current, emptyRow(activeCategories[0]?.id || '')])}
        >
          <Plus size={16} aria-hidden="true" />Adicionar linha
        </button>
        <button type="submit" className="primary-button" disabled={saving}>
          <Sparkles size={16} aria-hidden="true" />{saving ? 'Salvando lote…' : 'Salvar lote'}
        </button>
      </div>
    </form>
  );
}

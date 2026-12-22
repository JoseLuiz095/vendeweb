import CodeLookupButton from '../components/admin/CodeLookupButton';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Box, Calculator, Layers3, PackagePlus, Plus, Search } from 'lucide-react';
import { useStore } from '../contexts/StoreContext';
import { inventoryApi } from '../services/inventoryApi';
import type { InventoryUnit } from '../types';
import type { PrintingSnapshot } from './usePrintingOfficeData';
import { planPrintMaterials } from '../modules/printPlanning';
import { currency } from '../utils/format';
import PrintingDialog from './PrintingDialog';
import PrintMaterialPlanning from '../modules/components/PrintMaterialPlanning';
import PrintingPartnership from './PrintingPartnership';

export default function PrintingMaterials({
  store,
  data,
  reload,
  children,
}: {
  store: string;
  data: PrintingSnapshot;
  reload: () => Promise<void>;
  children: React.ReactNode;
}) {
  const { products, reloadAdmin } = useStore();
  const [colorDraft, setColorDraft] = useState<{ id: string; name: string }>();
  const [colorBusy, setColorBusy] = useState(false);
  const [colorError, setColorError] = useState('');
  const colorLock = useRef(false);
  const saveColor = async (itemId: string, input: { printingColorName?: string; printingColorOffered?: boolean }) => {
    if (colorLock.current) return;
    colorLock.current = true;
    setColorBusy(true);
    setColorError('');
    try {
      await inventoryApi.updateItem(store, itemId, input);
      await Promise.all([reload(), reloadAdmin({ silent: true, force: true })]);
      setColorDraft(undefined);
      setNotice('Disponibilidade da cor atualizada.');
    } catch (error) {
      setColorError(error instanceof Error ? error.message : 'Não foi possível salvar a cor.');
    } finally {
      colorLock.current = false;
      setColorBusy(false);
    }
  };
  const [query, setQuery] = useState('');
  const [low, setLow] = useState(false);
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [purchases, setPurchases] = useState(false);
  const [draft, setDraft] = useState({ name: '', unit: 'g' as InventoryUnit, minimum: '100', color: '' });
  const lock = useRef(false);

  const trackedCatalogPieces = products.filter((p) => p.trackStock);
  const readyUnitsTotal = trackedCatalogPieces.reduce(
    (sum, p) => sum + Math.max(0, (p.stockQuantity || 0) - (p.stockReservedQuantity || 0)),
    0,
  );
  const plan = planPrintMaterials(data.jobs, data.items);
  const number = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const shown = data.items.filter(
    (i) =>
      i.active &&
      (!low || i.currentQuantity <= i.reorderPoint || plan.materials.some((m) => m.item.id === i.id && m.missing > 0)) &&
      (!query || i.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')) || [i.sku,i.id].some(code=>code?.toLocaleLowerCase('pt-BR')===query.trim().toLocaleLowerCase('pt-BR'))),
  );

  return (
    <>
      <div className="p3-stock-bridge" role="region" aria-label="Diferença entre filamentos e estoque de peças prontas">
        <div>
          <strong>
            <Box size={16} aria-hidden="true" /> Procura o estoque de peças prontas da vitrine?
          </strong>
          <p>
            Esta aba controla <strong>insumos (filamentos e resinas)</strong>. Você tem{' '}
            <strong>{trackedCatalogPieces.length} peça(s)</strong> configuradas com estoque físico ({readyUnitsTotal} un.
            disponíveis).
          </p>
        </div>
        <div className="p3-row">
          <Link className="secondary-button" to="/admin/estoque?avancado=1&visao=produtos">
            Ajustar saldo de peças prontas
          </Link>
          <Link className="p3-text-button" to="/admin/produtos">
            Trocar regra (Estoque ↔ Encomenda)
          </Link>
        </div>
      </div>

      <div className="p3-toolbar" data-tour="materials-toolbar">
        <label className="p3-search">
          <Search size={17} aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="PLA, PETG, cor ou embalagem"
            aria-label="Buscar filamento ou material"
          />
        </label>
        <CodeLookupButton onCode={code=>{setQuery(code);setLow(false);}}/>
        <button type="button" className="primary-button" onClick={() => setPurchases(true)}>
          <PackagePlus size={17} aria-hidden="true" />
          Compras e recebimentos
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setCreate(true);
            setError('');
          }}
        >
          <Plus size={17} aria-hidden="true" />
          Cadastrar material
        </button>
      </div>
      <div className="p3-chips">
        <button type="button" aria-pressed={!low} onClick={() => setLow(false)}>
          Todos os materiais
        </button>
        <button type="button" aria-pressed={low} onClick={() => setLow(true)}>
          Precisam de atenção
        </button>
      </div>
      {colorError && <p role="alert">{colorError}</p>}
      {notice && (
        <p role="status" className="p3-success">
          {notice}
        </p>
      )}
      <div className="p3-material-grid" data-tour="materials-grid">
        {shown.map((i) => {
          const requirement = plan.materials.find((m) => m.item.id === i.id);
          const referenceMax = Math.max(i.reorderPoint * 2, requirement?.required || 0, i.currentQuantity, 1);
          const fillPercent = Math.max(4, Math.min(100, Math.round((i.currentQuantity / referenceMax) * 100)));
          const isLow = i.currentQuantity <= i.reorderPoint || Boolean(requirement?.missing);
          const canCalculateWithMaterial = ['g', 'kg'].includes(i.unit) && i.averageUnitCost >= 0;

          return (
            <article className="p3-material-card" key={i.id}>
              <div className="p3-row">
                <div className="p3-spool" aria-hidden="true">
                  <Layers3 size={25} />
                </div>
                <span className={'p3-badge ' + (isLow ? 'is-amber' : 'is-green')}>
                  {i.currentQuantity <= i.reorderPoint
                    ? 'No mínimo'
                    : requirement?.missing
                      ? 'Falta para a fila'
                      : 'Em estoque'}
                </span>
              </div>
              <h2>{i.name}</h2>
              {i.printingColorName && <p>{i.printingColorName} · {i.printingColorOffered === false
                ? 'Inativa na compra' : i.currentQuantity > 0 ? 'Ativa na compra' : 'Ativa na compra · saldo zero'}</p>}
              {colorDraft?.id === i.id ? <div className="p3-row">
                <label>Cor para compra<input maxLength={80} value={colorDraft.name}
                  onChange={(event) => setColorDraft({ id: i.id, name: event.target.value })}/></label>
                <button type="button" className="primary-button" disabled={colorBusy}
                  onClick={() => void saveColor(i.id, { printingColorName: colorDraft.name })}>Salvar cor</button>
                <button type="button" className="secondary-button" disabled={colorBusy}
                  onClick={() => setColorDraft(undefined)}>Cancelar</button>
              </div> : <div className="p3-row">
                <button type="button" className="secondary-button" disabled={colorBusy}
                  onClick={() => setColorDraft({ id: i.id, name: i.printingColorName || '' })}>{i.printingColorName ? 'Editar cor' : 'Cadastrar cor'}</button>
                {i.printingColorName && <button type="button" className="secondary-button" disabled={colorBusy}
                  onClick={() => void saveColor(i.id, { printingColorOffered: i.printingColorOffered === false })}>
                  {i.printingColorOffered === false ? 'Ativar cor na compra' : 'Inativar cor na compra'}
                </button>}
              </div>}
              <strong className="p3-material-quantity">
                {number(i.currentQuantity)} <small>{i.unit}</small>
              </strong>
              <div className="p3-meter" aria-label={`Nível estimado de ${i.name}`}>
                <span className={isLow ? 'is-warn' : 'is-ok'} style={{ width: `${fillPercent}%` }} />
              </div>
              <dl>
                <div>
                  <dt>Previsto na fila</dt>
                  <dd>
                    {requirement ? number(requirement.required) : '0'} {i.unit}
                  </dd>
                </div>
                <div>
                  <dt>Custo médio</dt>
                  <dd>
                    {currency.format(i.averageUnitCost)} / {i.unit}
                  </dd>
                </div>
                <div>
                  <dt>Estoque mínimo</dt>
                  <dd>
                    {number(i.reorderPoint)} {i.unit}
                  </dd>
                </div>
              </dl>
              <div className="p3-row">
                <button type="button" className="secondary-button" onClick={() => setPurchases(true)}>
                  Planejar reposição / receber
                </button>
                {canCalculateWithMaterial && (
                  <Link className="p3-text-button" to={`/admin/impressao-3d/custos?material=${encodeURIComponent(i.id)}`}>
                    <Calculator size={15} aria-hidden="true" /> Usar na calculadora
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!shown.length && (
        <div className="p3-empty">
          <Layers3 aria-hidden="true" />
          <h2>{data.items.length ? 'Nenhum material neste filtro' : 'Cadastre seu primeiro filamento'}</h2>
          <p>
            Use nomes como “PLA branco” e “PETG preto”. Cadastre o material, depois registre a compra recebida para adicionar saldo e custo.
          </p>
        </div>
      )}
      <div className="food-modules">
        <PrintMaterialPlanning jobs={data.jobs} items={data.items} />
      </div>
      {purchases && (
        <PrintingDialog title="Compras e recebimentos de materiais" close={() => setPurchases(false)}>
          {children}
        </PrintingDialog>
      )}
      {create && (
        <PrintingDialog title="Cadastrar filamento ou material" busy={busy} close={() => setCreate(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setError('');
              try {
                await inventoryApi.createItem({
                  storeId: store,
                  name: draft.name,
                  itemType: 'other',
                  unit: draft.unit,
                  reorderPoint: Number(draft.minimum),
                  printingColorName: draft.color,
                });
                setCreate(false);
                setNotice('Material cadastrado. Registre a compra recebida para adicionar saldo e custo.');
                setDraft({ ...draft, name: '', color: '' });
                await Promise.all([reload(), reloadAdmin({ silent: true, force: true })]);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            <label>
              Nome do material
              <input
                required
                minLength={2}
                maxLength={200}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Ex.: PLA branco · marca e cor"
              />
            </label>
            <label>
              Cor para compra (opcional)
              <input maxLength={80} value={draft.color} placeholder="Ex.: Branco"
                onChange={(event) => setDraft({ ...draft, color: event.target.value })}/>
              <small>A cor pode ser oferecida mesmo quando o saldo está zerado.</small>
            </label>
            <div className="p3-form-grid">
              <label>
                Unidade
                <select value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value as InventoryUnit })}>
                  <option value="g">Gramas (g)</option>
                  <option value="kg">Quilogramas (kg)</option>
                  <option value="un">Unidades (un)</option>
                  <option value="pack">Pacotes</option>
                  <option value="ml">Mililitros (ml)</option>
                  <option value="l">Litros (l)</option>
                </select>
              </label>
              <label>
                Estoque mínimo
                <input
                  required
                  type="number"
                  min="0"
                  step=".001"
                  value={draft.minimum}
                  onChange={(e) => setDraft({ ...draft, minimum: e.target.value })}
                />
              </label>
            </div>
            <p>O cadastro começa com saldo zero. O recebimento de compras mantém custo e movimentação de estoque juntos.</p>
            {error && (
              <p role="alert" className="p3-error">
                {error}
              </p>
            )}
            <button className="primary-button" disabled={busy}>
              Cadastrar material
            </button>
          </form>
        </PrintingDialog>
      )}
      <PrintingPartnership storeId={store} items={data.items} />
    </>
  );
}

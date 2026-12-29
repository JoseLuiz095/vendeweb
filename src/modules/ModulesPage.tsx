import { InfoHint } from '../components/ui/InfoHint';
import { AnimatedReveal, AnimatedTabPanel, AnimatedTabs, SmoothCollapse } from '../components/ui/MotionPrimitives';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { restFetch } from '../lib/supabaseRest';
import { modulesApi } from './api';
import { disabledModules } from './types';
import ModuleSettingsForm from './components/ModuleSettingsForm';
import OffersPanel from './components/OffersPanel';
import CombosPanel from './components/CombosPanel';
import OwnCombosPanel,{CatalogSourceForm} from './components/OwnCombosPanel';
import ModuleOrdersPanel from './components/ModuleOrdersPanel';
import CustomPanel from './components/CustomPanel';
import PrintingWorkspace from './components/PrintingWorkspace';
import RentalsPanel from './components/RentalsPanel';
import type { ComboItem, ComboVersion, CustomFile, CustomRequest, ModuleOrder, ModuleOrderItem, ModuleSettings, Offer, OrderPart, Receivable, Refund, RentalAsset, RentalReservation } from './types';
import './modules.css';
import { useBusinessStatus } from '../platform/useBusinessStatus';

type PanelData = { settings: ModuleSettings; offers: Offer[]; directory: Offer[]; versions: ComboVersion[]; approvals: ComboItem[];
  orders: ModuleOrder[]; rentalOrders: ModuleOrder[]; parts: OrderPart[]; items: ModuleOrderItem[]; receivables: Receivable[]; refunds: Refund[];
  customs: CustomRequest[]; files: CustomFile[]; assets: RentalAsset[]; reservations: RentalReservation[] };
const empty = (store: string): PanelData => ({ settings: disabledModules(store), offers: [], directory: [], versions: [], approvals: [],
  orders: [], rentalOrders: [], parts: [], items: [], receivables: [], refunds: [], customs: [], files: [], assets: [], reservations: [] });

export default function ModulesPage({ master = false }: { master?: boolean }) {
  const location = useLocation();
  const [,setSearchParams] = useSearchParams();
  const { membership } = useAuth();
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [selected, setSelected] = useState('');
  const store = master ? selected : membership?.storeId || '';
  const {state:business,loading:businessLoading,error:businessError}=useBusinessStatus(store);
  useEffect(() => {
    if (!master) return;
    let active = true;
    void restFetch<{ id: string; name: string }[]>('food_stores?select=id,name&order=name&limit=500').then(data => { if (active) { setStores(data); setSelected(data[0]?.id || ''); } }).catch(e => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, [master]);
  const [data, setData] = useState<PanelData>(() => empty(store));
  const [tab, setTab] = useState('settings');
  const [rentalOrderId,setRentalOrderId]=useState<string>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canManage = master || ['owner','admin','manager'].includes(membership?.role || '');
  const load = useCallback(async (): Promise<PanelData> => {
    const settings = await modulesApi.settings(store);
    if (!settings.organization_id) return { ...empty(store), settings };
    const [offers,directory,versions,approvals,orders,parts,items,receivables,refunds,customs,files,assets,reservations,rentalOrders] = await Promise.all([
      modulesApi.offers(store), settings.combos_enabled ? modulesApi.directory() : Promise.resolve([]), modulesApi.versions(store), modulesApi.approvals(store),
      modulesApi.orders(store), modulesApi.parts(store), modulesApi.orderItems(store), modulesApi.receivables(store), modulesApi.refunds(store),
      modulesApi.customs(store), modulesApi.files(store), settings.rentals_enabled ? modulesApi.assets(store) : Promise.resolve([]), settings.rentals_enabled ? modulesApi.reservations(store) : Promise.resolve([]), settings.rentals_enabled ? modulesApi.rentalOrders(store) : Promise.resolve([]),
    ]);
    if (master) {
      const orderIds = [...new Set([...orders.map(o => o.id),...parts.map(p => p.order_id)])];
      if (orderIds.length) {
        const allOrders = await modulesApi.masterParents(orderIds);
        return { settings, offers, directory, versions, approvals, orders: allOrders, rentalOrders: allOrders, parts, items, receivables, refunds, customs, files, assets, reservations };
      }
    }
    return { settings, offers, directory, versions, approvals, orders, rentalOrders, parts, items, receivables, refunds, customs, files, assets, reservations };
  }, [store, master]);
  useEffect(() => {
    let active = true; setError(''); setNotice(''); setData(empty(store)); setTab('settings'); setRentalOrderId(undefined);
    if (!store) return;
    setLoading(true);
    void load().then(value => { if (active) setData(value); }).catch(e => { if (active) setError(`Não foi possível carregar os módulos. Verifique a implantação das migrations. ${(e as Error).message}`); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [store, load]);
  const reload = async () => setData(await load());
  const loadDetail = async (orderId: string) => {
    setBusy(true); setError('');
    try {
      const detail = await modulesApi.masterDetail(orderId);
      setData(current => ({ ...current,
        parts: [...current.parts.filter(p => p.order_id !== orderId), ...detail.parts],
        items: [...current.items.filter(i => i.order_id !== orderId), ...detail.items],
        refunds: [...current.refunds.filter(r => r.order_id !== orderId), ...detail.refunds],
        receivables: [...current.receivables.filter(r => !detail.parts.some(p => p.id === r.part_id)), ...detail.receivables],
      }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const command = async (action: string, payload: unknown): Promise<boolean> => {
    if (busy) return false;
    setBusy(true); setError(''); setNotice('');
    try { await modulesApi.command(store, action, payload); await reload(); setNotice('Alteração salva para esta loja.'); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const tabs = [{ id: 'settings', label: 'Configuração' }, { id: 'offers', label: 'Ofertas para eventos' }, { id: 'combos', label: 'Combos' },
    { id: 'orders', label: 'Pedidos e valores' }, { id: 'custom', label: 'Personalizados / 3D' }, { id: 'rentals', label: 'Aluguel' }];
  const hasModule = data.settings.events_enabled || data.settings.combos_enabled || data.settings.rentals_enabled || data.settings.custom_enabled;
  const visibleTabs=tabs.filter(t => t.id === 'orders' || (t.id === 'settings' && canManage) || (t.id === 'offers' && hasModule && canManage) || (t.id === 'combos' && data.settings.combos_enabled && canManage) || (t.id === 'custom' && data.settings.custom_enabled && canManage) || (t.id === 'rentals' && data.settings.rentals_enabled && canManage));
  const visibleTabKey=visibleTabs.map(t=>t.id).join(',');
  useEffect(()=>{
    if(master)return;
    const requested=new URLSearchParams(location.search).get('tab');
    const allowed=visibleTabKey.split(',');
    setTab(requested&&allowed.includes(requested)?requested:canManage?'settings':'orders');
  },[master,location.search,visibleTabKey,canManage,store]);
  const selectTab=(next:string)=>{
    setTab(next);
    if(!master)setSearchParams(current=>{const params=new URLSearchParams(current);if(next==='settings')params.delete('tab');else params.set('tab',next);return params;},{replace:true});
  };
  if(!master&&canManage&&business?.profile?.primary_segment==='printing3d'&&new URLSearchParams(location.search).get('tab')==='custom')return <Navigate to="/admin/impressao-3d/orcamentos" replace/>;
  const activeTab = canManage ? tab : 'orders';
  return <div className="food-modules"><header className="module-row"><div><h1>Eventos e módulos</h1><InfoHint label="Sobre Eventos e módulos">Recursos opcionais por loja.</InfoHint></div>{master && <label>Loja<select disabled={busy} value={store} onChange={e => setSelected(e.target.value)}>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}</header>
    {error && <p className="module-message module-error" role="alert">{error}</p>}{notice && <p className="module-message" role="status">{notice}</p>}
    {loading ? <p role="status">Carregando módulos...</p> : store && <>
      <nav className="module-tabs" aria-label="Seções dos módulos">
        <AnimatedTabs
          items={visibleTabs}
          value={activeTab}
          onChange={selectTab}
          ariaLabel="Seções dos módulos"
          layoutId={`modules-tabs-${master ? 'master' : store}`}
        />
      </nav>
      {activeTab !== 'rentals' && (
        <AnimatedTabPanel tabKey={activeTab}>
          {activeTab === 'settings' && canManage && <ModuleSettingsForm settings={data.settings} busy={busy} canToggle={master||business?.legacy===true} save={value => void command('settings', value)} />}
          {activeTab === 'offers' && canManage && !master && <CatalogSourceForm store={store} settings={data.settings} command={command} busy={busy}/>}
          {activeTab === 'offers' && canManage && <OffersPanel key={store} settings={data.settings} offers={data.offers} command={command} busy={busy} />}
          {activeTab === 'combos' && canManage && !master && <OwnCombosPanel store={store} offers={data.offers} versions={data.versions} command={command} busy={busy}/>}
          {activeTab === 'combos' && canManage && <SmoothCollapse title="Combos anteriores e parceiros" className="module-card"><CombosPanel directory={data.directory} approvals={data.approvals} versions={data.versions} command={command} busy={busy} canApprove={!master || membership?.storeId === store} /></SmoothCollapse>}
          {(activeTab === 'orders' || !canManage) && <ModuleOrdersPanel selectedOrderId={master?undefined:rentalOrderId} onClearSelection={()=>setRentalOrderId(undefined)} onBackToRental={!master&&rentalOrderId?()=>{selectTab("rentals");setRentalOrderId(undefined);}:undefined} orders={data.orders} parts={data.parts} items={data.items} receivables={data.receivables} refunds={data.refunds} command={command} busy={busy || !canManage} master={master} storeId={store} onDetail={loadDetail} />}
          {activeTab === 'custom' && canManage && (businessLoading ? <p role="status">Carregando recursos da loja...</p> : businessError ? <p role="alert">{businessError}</p> : business?.profile?.primary_segment === 'printing3d'
            ? <PrintingWorkspace key={store} store={store} requests={data.customs} files={data.files} command={command} busy={busy} urgencyBps={data.settings.urgency_bps} reload={reload} onError={setError}/>
            : <CustomPanel key={store} requests={data.customs} files={data.files} command={command} busy={busy} urgencyBps={data.settings.urgency_bps} reload={reload} onError={setError} />)}
        </AnimatedTabPanel>
      )}
      {activeTab === 'rentals' && canManage && !master && <AnimatedReveal><section className="module-card"><h2>Quando a data fica garantida?</h2><p>Reservas antigas são preservadas. A escolha se aplica somente a novas solicitações.</p><label className="module-check"><input type="checkbox" disabled={busy} checked={!!data.settings.rental_requires_deposit} onChange={e=>void command('rental_policy',{requires_deposit:e.target.checked})}/>Confirmar a data somente após conferir o sinal recebido</label></section></AnimatedReveal>}
      {canManage && data.settings.rentals_enabled && <div hidden={activeTab!=='rentals'}><RentalsPanel active={activeTab==='rentals'} key={store} orders={data.rentalOrders} storeId={store} refresh={reload} onOrder={orderId=>{setRentalOrderId(orderId);selectTab('orders');}} offers={data.offers} assets={data.assets} reservations={data.reservations} command={command} busy={busy} /></div>}
      {hasModule && <p><a href={`/modulos/eventos/${store}`} target="_blank" rel="noreferrer">Abrir catálogo de eventos desta loja</a></p>}
      <p className="module-caption">As seções gerais exibem até 200 registros; personalizados, arquivos, equipamentos e reservas de aluguel são paginados integralmente. Todas as consultas permanecem sujeitas às permissões da loja.</p>
    </>}
  </div>;
}

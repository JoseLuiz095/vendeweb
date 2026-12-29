import PrintingQuoteForm from '../../printing/PrintingQuoteForm';
import PrintingDialog from '../../printing/PrintingDialog';
import PrintImportPanel from './PrintImportPanel';
import { InfoHint } from '../../components/ui/InfoHint';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { Box, CalendarDays, Paperclip, Search, Sparkles } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { restFetch } from '../../lib/supabaseRest';
import PrintCalculator from './PrintCalculator';
import { moduleMoney, type PrintCostBasis } from '../calculator';
import { modulesApi } from '../api';
import type { CustomRequest, CustomFile, PrintCosts } from '../types';
import type { ModuleCommand } from './OffersPanel';
import PrintPlanFields, { PrintOrderField } from './PrintPlanFields';
import { emptyPrintPlan, type PrintPlan, type PrintOrder } from '../printing3d';
import type { InventoryItem } from '../../types';

export type CalculatorQuotePrefill = {
  description?: string;
  quantity?: number;
  size?: string;
  material?: string;
  finalReais?: string;
  costs?: PrintCosts;
  urgent?: boolean;
};

export default function CustomPanel({ requests, files, command, busy, urgencyBps, reload, onError, printTools, printingOffice=false, errorMessage, initialQuotePrefill }: { requests: CustomRequest[]; files: CustomFile[]; command: ModuleCommand; busy: boolean; urgencyBps: number; reload: () => Promise<void>; onError: (message: string) => void; printingOffice?: boolean; errorMessage?:string; initialQuotePrefill?: CalculatorQuotePrefill;
  printTools?: { items: InventoryItem[]; orders: PrintOrder[]; extendedCosts?: boolean; costDefaults?: PrintCosts; favorites?: import('../printing3d').PrintFavorites; saveDefaults?: (costs:PrintCosts)=>Promise<boolean>; save: (data: unknown) => Promise<boolean> } }) {
  const empty = { customer_name: '', customer_phone: '', quantity: 1, size: '', material: '', color: '', due_at: '', notes: '', status: 'quote', final: '' };
  const [form, setForm] = useState(() => initialQuotePrefill ? {
    ...empty,
    quantity: initialQuotePrefill.quantity && initialQuotePrefill.quantity > 0 ? initialQuotePrefill.quantity : 1,
    size: initialQuotePrefill.size || '',
    material: initialQuotePrefill.material || '',
    final: initialQuotePrefill.finalReais || '',
  } : empty);
  const [editing, setEditing] = useState<CustomRequest>();
  const [quote, setQuote] = useState<PrintCosts | undefined>(() => initialQuotePrefill?.costs);
  const [printPlan, setPrintPlan] = useState<PrintPlan>(() => initialQuotePrefill?.costs ? {
    hours: initialQuotePrefill.costs.hours || 0,
    time_basis: 'piece',
    materials: initialQuotePrefill.costs.grams > 0 ? [{ inventory_item_id: '', quantity: initialQuotePrefill.costs.grams, unit: 'g', basis: 'piece' }] : [],
  } : emptyPrintPlan());
  const [description, setDescription] = useState(() => initialQuotePrefill?.description || '');
  const [orderId, setOrderId] = useState('');
  const [calculatorKey, setCalculatorKey] = useState(0);
  const [calculatorSeed,setCalculatorSeed]=useState<Partial<PrintCosts> | undefined>(() => initialQuotePrefill?.costs);
  const [calculatorBasis,setCalculatorBasis]=useState<PrintCostBasis>({});
  const [unknownInputs,setUnknownInputs]=useState<string[]>([]);
  const [urgent, setUrgent] = useState(() => Boolean(initialQuotePrefill?.urgent));
  const [formOpen, setFormOpen] = useState(() => Boolean(initialQuotePrefill) || (!printTools && requests.length === 0));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const visibleRequests = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return requests.filter(r => (statusFilter === 'all' || r.status === statusFilter) &&
      (!term || [r.customer_name, r.customer_phone, r.material, r.color, r.notes].some(value => value.toLocaleLowerCase('pt-BR').includes(term))))
      .slice().sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
  }, [requests, search, statusFilter]);
  const [uploading, setUploading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancelLock = useRef(false);
  const cancelQuote = async (request: CustomRequest) => {
    if (cancelLock.current || !window.confirm('Cancelar este orçamento? O histórico será mantido.')) return;
    cancelLock.current = true;
    setCancelling(true);
    try {
      await restFetch('rpc/food_cancel_print_quote_v1', {
        method: 'POST', body: {p_store: request.store_id, p_request: request.id},
      });
      await reload();
    } catch (issue) {
      onError(issue instanceof Error ? issue.message : 'Não foi possível cancelar o orçamento.');
    } finally {
      cancelLock.current = false;
      setCancelling(false);
    }
  };
  const [openFiles, setOpenFiles] = useState<Record<string, boolean>>({});
  const [download, setDownload] = useState<{ id: string; url: string }>();
  const upload = async (request: CustomRequest, file?: File) => {
    if (!file) return;
    setUploading(true);
    try { await modulesApi.upload(request, file); await reload(); } catch (e) { onError((e as Error).message); } finally { setUploading(false); }
  };
  const importTools=printTools?.extendedCosts&&<PrintImportPanel onApply={(plan,source,name)=>{setUnknownInputs([...(source.estimated_grams==null?['grams']:[]),...(source.estimated_hours==null?['hours']:[]),...(!printTools.costDefaults?['cents_per_gram']:[])]);setPrintPlan(plan);setDescription(name);setCalculatorBasis({grams:'batch',hours:'batch'});setQuote(undefined);setForm(f=>({...f,final:''}));setCalculatorSeed({...printTools.costDefaults,...(source.estimated_grams==null?{}:{grams:source.estimated_grams}),...(source.estimated_hours==null?{}:{hours:source.estimated_hours})});setCalculatorKey(k=>k+1);}}/>;
  const calculator=<PrintCalculator batchQuantity={printTools ? form.quantity : undefined} initialBasis={calculatorBasis} key={calculatorKey} extended={printTools?.extendedCosts} allowStlEstimate={Boolean(printTools?.extendedCosts)} initialUnknown={unknownInputs} items={printTools?.items} initialCosts={calculatorSeed||quote||printTools?.costDefaults} initialFavorites={!editing && !quote ? printTools?.favorites : undefined} onSaveDefaults={printTools?.saveDefaults} urgencyBps={urgencyBps} onStlEstimate={(stl)=>{if(stl){if(!description.trim())setDescription(stl.filename.replace(/\.stl$/i,'').replace(/[_-]+/g,' ').trim());if(!form.size.trim())setForm(c=>({...c,size:stl.dimensionsLabel}));if(!form.material.trim())setForm(c=>({...c,material:stl.materialLabel}));}}} onApply={(costs, finalCents, isUrgent, plan) => { setQuote(costs); setUrgent(isUrgent); setForm(current=>({ ...current, final: (finalCents / 100).toFixed(2) })); if (printTools) setPrintPlan(current => ({ ...current, hours: plan.hours, time_basis: plan.timeBasis, materials: current.materials.length > 1 ? current.materials : [{ inventory_item_id: current.materials[0]?.inventory_item_id || '', quantity: plan.grams, unit: 'g', basis: plan.materialBasis }] })); }} />;
  const saveQuote=async (e:FormEvent<HTMLFormElement>) => { e.preventDefault(); const payload = { ...form, id: editing?.id, quote, urgent, final_cents: form.final === '' ? null : Math.round(Number(form.final) * 100), due_at: new Date(form.due_at).toISOString(), ...(printTools ? { print_plan: { ...printPlan, description, order_id: orderId }, description, order_id: orderId } : {}) }; if (await (printTools ? printTools.save(payload) : command('custom_save', payload))) { setEditing(undefined); setForm(empty); setCalculatorSeed(undefined);setCalculatorBasis({});setUnknownInputs([]); setQuote(undefined); setPrintPlan(emptyPrintPlan()); setDescription(''); setOrderId(''); setUrgent(false); setCalculatorKey(k=>k+1); setFormOpen(false); } };
  const projectForm=printingOffice?<PrintingQuoteForm form={form} setForm={setForm} description={description} setDescription={setDescription} editing={!!editing} busy={busy} onSubmit={saveQuote}
    onQuantityChange={value=>{setForm(current=>({...current,quantity:value,...(printTools?{final:''}:{})}));if(printTools){setQuote(undefined);}}}
    importTools={importTools} calculator={calculator} productionTools={printTools&&<><PrintOrderField orders={printTools.orders} value={orderId} onChange={setOrderId}/><PrintPlanFields plan={printPlan} onChange={setPrintPlan} quantity={form.quantity} items={printTools.items}/></>}/>:<>
      <p>Preencha os dados do cliente e da peça. O preço é definido pela loja.</p>
      {importTools}
      <SmoothCollapse title="Calcular preço sugerido (opcional)" className="module-card">{calculator}</SmoothCollapse>
      <form aria-label="Orçamento personalizado" onSubmit={saveQuote}>
        <div className="module-grid">
          <label>Cliente ou empresa<input required readOnly={!!editing} minLength={2} maxLength={120} value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} /></label>
          <label>WhatsApp<input required readOnly={!!editing} type="tel" value={form.customer_phone} onChange={e => setForm({ ...form, customer_phone: e.target.value })} /></label>
          <label>Quantidade<input required type="number" min="1" max="100000" value={form.quantity} onChange={e => {setForm({ ...form, quantity: Number(e.target.value),...(printTools?{final:''}:{}) });if(printTools){setQuote(undefined);}}} /></label>
          <label>Tamanho / dimensões<input required value={form.size} onChange={e => setForm({ ...form, size: e.target.value })} /></label>
          <label>Material<input required value={form.material} onChange={e => setForm({ ...form, material: e.target.value })} /></label>
          <label>Cor<input required value={form.color} onChange={e => setForm({ ...form, color: e.target.value })} /></label>
          <label>Prazo<input required type="datetime-local" value={form.due_at} onChange={e => setForm({ ...form, due_at: e.target.value })} /></label>
          <label>Situação<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="quote">Orçamento</option><option value="artwork_whatsapp">Arte pelo WhatsApp</option><option value="approved">Aprovado</option><option value="rejected">Recusado</option><option value="completed">Concluído</option></select></label>
          <label>Preço final por unidade (R$)<input type="number" min="0" step="0.01" value={form.final} onChange={e => setForm({ ...form, final: e.target.value })} /></label>
        </div>{editing && <p>Os dados de contato não podem ser alterados nesta edição.</p>}{printTools && <><label>Descrição da peça / projeto<input maxLength={300} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: chaveiros com duas cores"/></label><PrintOrderField orders={printTools.orders} value={orderId} onChange={setOrderId}/><PrintPlanFields plan={printPlan} onChange={setPrintPlan} quantity={form.quantity} items={printTools.items}/><p>Aprovar cria um trabalho aguardando produção, sem baixar material. Um trabalho já criado mantém sua previsão e preço originais; edite a preparação na lista de produção.</p></>}<label>Observações<textarea maxLength={2000} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label>
        <p className="custom-help"><Paperclip size={16}/> Após salvar, use a área “Arquivos do projeto” no cartão do orçamento para anexar fotos ou modelos.</p><div className="module-actions"><button className="button button-primary" disabled={busy}>{editing ? 'Atualizar pedido' : 'Salvar orçamento'}</button>{editing && <button type="button" className="button" onClick={() => { setEditing(undefined); setForm(empty); setCalculatorSeed(undefined);setCalculatorBasis({});setUnknownInputs([]); setQuote(undefined); setPrintPlan(emptyPrintPlan()); setDescription(''); setOrderId(''); setUrgent(false); setCalculatorKey(k=>k+1); }}>Novo pedido</button>}</div>
      </form>
  </>;
  return <section className={'module-card custom-workspace'+(printingOffice?' p3-project-list':'')}>{!printingOffice&&<header className="custom-heading"><span className="custom-icon"><Box size={23}/></span><div><span className="custom-eyebrow">PROJETOS PERSONALIZADOS</span><h2>Orçamentos e personalizados</h2></div><InfoHint label="Sobre orçamentos personalizados">Organize peças, brindes e encomendas. A conversa e a aprovação da arte acontecem pelo WhatsApp.</InfoHint></header>}
      {printingOffice?<div className="p3-section-heading"><div><span className="p3-eyebrow">IDEIAS QUE VIRAM PEÇAS</span><h2>Projetos e propostas</h2><p>Revise o pedido e os arquivos. O orçamento aprovado abre um lote na fila de impressão.</p></div><button className="button button-primary" onClick={()=>{setEditing(undefined);setForm(empty);setCalculatorSeed(undefined);setCalculatorBasis({});setUnknownInputs([]);setQuote(undefined);setPrintPlan(emptyPrintPlan());setDescription('');setOrderId('');setCalculatorKey(k=>k+1);setFormOpen(true);}}>Novo orçamento</button></div>:<p>Cadastre o projeto, acompanhe o prazo e combine a arte com o cliente.</p>}
      {!printingOffice&&<div className="custom-guide"><Sparkles size={19}/><div><strong>Como começar</strong><span>1. Cadastre o orçamento · 2. Anexe os arquivos no cartão salvo · 3. Acompanhe a situação</span></div></div>}
      {printingOffice?(formOpen&&<PrintingDialog title={editing?'Revisar projeto e orçamento':'Novo orçamento personalizado'} busy={busy} error={errorMessage} close={()=>setFormOpen(false)}>{projectForm}</PrintingDialog>):<SmoothCollapse className="module-card" open={formOpen} onOpenChange={setFormOpen} title={editing?'Editar orçamento':'Cadastrar orçamento'}>{projectForm}</SmoothCollapse>}
      <div className="custom-list-title"><div><span className="custom-eyebrow">ACOMPANHAMENTO</span><h3>Seus orçamentos</h3></div><span>{requests.length} {requests.length===1?'registrado':'registrados'}</span></div>
      {!!requests.length && <div className="module-grid">
        <label>Buscar pedidos<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Cliente, telefone, material ou cor" /></label>
        <label>Filtrar situação<select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">Todas</option><option value="quote">Orçamento</option><option value="artwork_whatsapp">Arte pelo WhatsApp</option><option value="approved">Aprovado</option><option value="rejected">Recusado</option><option value="completed">Concluído</option>{printingOffice && <option value="cancelled">Cancelados</option>}</select></label>
      </div>}
      {!requests.length && <div className="custom-empty"><Search size={24}/><strong>Nenhum orçamento cadastrado</strong><p>Salve o primeiro orçamento acima. Depois dele, você poderá anexar os arquivos do projeto.</p></div>}
      {!!requests.length && !visibleRequests.length && <p>Nenhum pedido encontrado com esses filtros.</p>}
      {requests.length >= 200 && <p>A lista mostra até 200 pedidos. Pedidos adicionais podem não aparecer.</p>}
      <div className={printingOffice?'p3-project-grid':undefined}>{visibleRequests.map(r => {
        const requestFiles = files.filter(f => f.request_id === r.id);
        const filesBody = <><h4><Paperclip size={17}/> Arquivos do projeto</h4><p>Envie fotos, PDF ou modelos STL, OBJ e 3MF de até 25 MiB.</p><label>Anexar arquivo<input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.stl,.obj,.3mf" disabled={uploading} onChange={e => { void upload(r, e.target.files?.[0]); e.target.value = ''; }} /></label>
        {requestFiles.map(f => <div className="module-row" key={f.id}><span>{f.name}</span>{download?.id === f.id && <a href={download.url} target="_blank" rel="noreferrer">Abrir arquivo (link válido por 60 segundos)</a>} <button type="button" className="button" onClick={() => void modulesApi.fileUrl(f.storage_path).then(url => setDownload({ id: f.id, url })).catch(e => onError((e as Error).message))}>{download?.id === f.id ? 'Renovar link' : 'Preparar download'}</button></div>)}
        {!requestFiles.length&&<p className="custom-file-empty">Nenhum arquivo anexado a este orçamento.</p>}</>;
        return <article key={r.id} className="module-card custom-project"><div className="module-row"><div><span className="custom-status">{({ quote: 'Orçamento', artwork_whatsapp: 'Arte pelo WhatsApp', approved: 'Aprovado', rejected: 'Recusado', cancelled: 'Cancelado', completed: 'Concluído' } as Record<string, string>)[r.status] || r.status}</span><h3>{r.customer_name} · {r.quantity} un.</h3>{printingOffice&&<p className="p3-project-brief">{r.print_plan?.description||r.notes||'Confira o arquivo e os detalhes do projeto.'}</p>}<p className="custom-deadline"><CalendarDays size={16}/> Prazo: {new Date(r.due_at).toLocaleString('pt-BR')}</p><strong>{r.final_cents === null ? 'Sem preço fechado' : `Total ${moduleMoney(r.final_cents * r.quantity)}`}</strong><SmoothCollapse className="custom-details" variant="bare" title="Ver detalhes da peça e valores"><p>Dimensões: {r.size} · Material: {r.material} · Cor: {r.color}</p><p>{r.final_cents === null ? 'Preço ainda não informado' : `${moduleMoney(r.final_cents)} por unidade`}</p>{r.notes&&<p>Observações: {r.notes}</p>}</SmoothCollapse></div>
        {printingOffice && ['quote', 'artwork_whatsapp'].includes(r.status) && <button type="button" className="secondary-button" disabled={busy || cancelling} onClick={() => void cancelQuote(r)}>Cancelar orçamento</button>}
        <button className="button" disabled={r.status === 'cancelled'} onClick={() => { setEditing(r); setFormOpen(true); setCalculatorSeed(undefined);setCalculatorBasis({});setUnknownInputs([]); setQuote(r.quote || undefined); setPrintPlan(r.print_plan || { hours: r.quote?.hours || 0, time_basis: 'piece', materials: r.quote ? [{ inventory_item_id: '', quantity: r.quote.grams, unit: 'g', basis: 'piece' }] : [] }); setDescription(r.print_plan?.description || ''); setOrderId(r.print_plan?.order_id || ''); setCalculatorKey(k=>k+1); const date = new Date(r.due_at); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); setForm({ customer_name: r.customer_name, customer_phone: r.customer_phone, quantity: r.quantity, size: r.size, material: r.material, color: r.color, due_at: date.toISOString().slice(0,16), notes: r.notes, status: r.status, final: r.final_cents === null ? '' : String(r.final_cents / 100) }); }}>{printingOffice?'Revisar projeto e orçamento':'Editar ficha'}</button>{printTools && <button className="button" type="button" onClick={()=>{ setEditing(undefined); setForm({ ...empty, quantity:r.quantity, size:r.size, material:r.material, color:r.color, final:r.final_cents===null?'':String(r.final_cents/100) }); setCalculatorSeed(undefined);setCalculatorBasis({});setUnknownInputs([]); setQuote(r.quote || undefined); setPrintPlan(r.print_plan || { hours:r.quote?.hours||0, time_basis:'piece', materials:r.quote?[{inventory_item_id:'',quantity:r.quote.grams,unit:'g',basis:'piece'}]:[] }); setDescription(r.print_plan?.description || '');setOrderId('');setUrgent(false);setCalculatorKey(k=>k+1);setFormOpen(true); }}>Reutilizar parâmetros</button>}</div>
        <a className="button" target="_blank" rel="noreferrer" href={`https://wa.me/${r.customer_phone.replace(/\D/g,'')}?text=${encodeURIComponent(`Olá! Vamos revisar a arte do pedido ${r.id.slice(0,8)}.`)}`}>Conversar sobre a arte</a>
        {printingOffice
          ? <SmoothCollapse className="custom-files" variant="bare" open={!!openFiles[r.id]} onOpenChange={(next)=>setOpenFiles(cur=>({...cur,[r.id]:next}))} title={`Arquivos e anexos · ${requestFiles.length}`}>{filesBody}</SmoothCollapse>
          : <div className="custom-files">{filesBody}</div>}
      </article>;})}</div>
    </section>;
}

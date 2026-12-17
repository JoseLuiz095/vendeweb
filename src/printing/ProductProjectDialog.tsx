import { useEffect, useRef, useState } from 'react';
import { Calculator, Download, FileBox, History } from 'lucide-react';
import type { Product, InventoryItem } from '../types';
import type { PrintCosts } from '../modules/types';
import PrintCalculator, { type PrintCalculatorSnapshot } from '../modules/components/PrintCalculator';
import { currency } from '../utils/format';
import { createId } from '../utils/id';
import PrintingDialog from './PrintingDialog';
import { loadPrintableModel, downloadConvertedStl } from './loadPrintableModel';
import PrintModelPreview from './PrintModelPreview';
import type { ProjectAppearance } from '../modules/printImport';
import { PROJECT_ACCEPT, projectFileExtension, productProjectsApi, type ProductCostRevision, type ProductProjectFile } from './productProjects';

export default function ProductProjectDialog({product, defaults, favorites, legacyCosts, items, close, saved}: {
  product: Product; defaults?: PrintCosts; favorites?: import('../modules/printing3d').PrintFavorites; legacyCosts?: PrintCosts; items?: InventoryItem[];
  close: () => void; saved: () => Promise<void>;
}) {
  const [files,setFiles]=useState<ProductProjectFile[]>([]);
  const [history,setHistory]=useState<ProductCostRevision[]>([]);
  const [selected,setSelected]=useState<ProductCostRevision>();
  const [pending,setPending]=useState<File>();
  const [preview,setPreview]=useState<{filename:string;buffer:ArrayBuffer;converted:boolean;appearance?:ProjectAppearance}>();
  const [previewDimensions,setPreviewDimensions]=useState<number[]>();
  const fileId=useRef(createId());
  const revision=useRef<{id:string;key:string} | undefined>(undefined);
  const snapshot=useRef<PrintCalculatorSnapshot | undefined>(undefined);
  const lock=useRef(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [price,setPrice]=useState(Math.round(product.price*100));
  const [calculatorKey,setCalculatorKey]=useState(0);
  const [tab,setTab]=useState<'files'|'costs'>('files');
  const [openedCalculator,setOpenedCalculator]=useState(false);
  const [retry,setRetry]=useState(0);
  const load=async()=>{
    const [nextFiles,nextHistory]=await Promise.all([productProjectsApi.files(product.storeId,product.id),productProjectsApi.revisions(product.storeId,product.id)]);
    return {nextFiles,nextHistory};
  };
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');
    void load().then(({nextFiles,nextHistory})=>{
      if(!active)return;
      setFiles(nextFiles);setHistory(nextHistory);setSelected(nextHistory[0]);setCalculatorKey(k=>k+1);
    }).catch(e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar o histórico. Verifique a atualização do servidor.');}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[product.storeId,product.id,retry]);
  const run=async(fn:()=>Promise<void>)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    try{await fn();}catch(e){setError(e instanceof Error?e.message:String((e as {message?:string})?.message||e));}
    finally{lock.current=false;setBusy(false);}
  };
  const choose=(file?:File)=>{
    if(!file)return;
    try{projectFileExtension(file);setPending(file);fileId.current=createId();setError('');}
    catch(e){setError((e as Error).message);}
  };
  const upload=()=>run(async()=>{
    if(!pending)return;
    await productProjectsApi.upload(product.storeId,product.id,pending,fileId.current);
    setPending(undefined);setFiles(await productProjectsApi.files(product.storeId,product.id));
    setNotice('Arquivo salvo no histórico privado do produto.');
  });
  const apply=(priceCents:number)=>run(async()=>{
    const s=snapshot.current;
    if(!s?.valid||!s.reviewed)throw new Error('Revise o cálculo antes de salvar.');
    // If the lojista imported a new original for this revision, archive it too.
    if(pending){
      await productProjectsApi.upload(product.storeId,product.id,pending,fileId.current);
      setPending(undefined);setFiles(await productProjectsApi.files(product.storeId,product.id));
    }
    const calculation={inputs:s.rawCosts,basis:s.basis,quantity:s.units||1,cycles:s.cycles,urgency_bps:s.urgencyBps};
    const key=JSON.stringify([calculation,priceCents,price]);
    if(revision.current?.key!==key)revision.current={id:createId(),key};
    const result=await productProjectsApi.saveCost(product.storeId,product.id,calculation,priceCents,price,true,revision.current.id);
    setPrice(result.price_cents);revision.current=undefined;
    setNotice('Preço atualizado no mesmo produto e revisão registrada.');
    try{
      const next=await productProjectsApi.revisions(product.storeId,product.id);setHistory(next);setSelected(next[0]);setCalculatorKey(k=>k+1);
      await saved();
    }catch{setError('Preço salvo. Recarregue o histórico para visualizar a nova revisão.');}
  });
  return <PrintingDialog title={`Projeto 3D · ${product.name}`} busy={busy} close={close}>
    <p>Preço atual do catálogo: <strong>{currency.format(price/100)}</strong>. Arquivos e custos são privados da loja.</p>
    <div className="p3-row" role="group" aria-label="Projeto de catálogo">
      <button type="button" className="secondary-button" aria-pressed={tab==='files'} onClick={()=>setTab('files')}><FileBox size={16}/> Arquivos 3D</button>
      <button type="button" className="secondary-button" aria-pressed={tab==='costs'} onClick={()=>{setOpenedCalculator(true);setTab('costs');}}><Calculator size={16}/> Recalcular preço</button>
    </div>
    {loading&&<p role="status">Carregando histórico…</p>}
    {error&&<p role="alert" className="p3-error">{error} <button type="button" className="secondary-button" disabled={busy} onClick={()=>setRetry(k=>k+1)}>Recarregar histórico</button></p>}
    {notice&&<p role="status" className="p3-success">{notice}</p>}
    <div hidden={tab!=='files'}>
      <h3>Arquivos do projeto</h3><p>Guarde STL, 3MF (inclusive de projeto não fatiado), G-code ou OBJ. Cada envio cria uma versão sem apagar as anteriores.</p>
      <label>Adicionar arquivo 3D (até 50 MiB)<input type="file" accept={PROJECT_ACCEPT} disabled={loading||busy} onChange={e=>{choose(e.target.files?.[0]);e.target.value='';}}/></label>
      {pending&&<div className="p3-row"><span>{pending.name}</span><button type="button" className="primary-button" disabled={busy} onClick={()=>void upload()}>Salvar arquivo no produto</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>setPending(undefined)}>Cancelar envio</button></div>}
      {!files.length&&!loading&&<p>Nenhum arquivo salvo neste produto.</p>}
      {files.map(f=><article key={f.id} className="print-cost-group"><strong>{f.filename}</strong><p>{new Date(f.created_at).toLocaleString('pt-BR')} · {(f.size_bytes/1024/1024).toFixed(2)} MiB</p>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>void run(()=>productProjectsApi.download(f))}><Download size={16}/> Baixar arquivo original</button>
        {/\.(stl|3mf)$/i.test(f.filename)&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>void run(async()=>{
          setPreview(undefined);setPreviewDimensions(undefined);
          const file=await productProjectsApi.getFile(f);const loaded=await loadPrintableModel(file);
          setPreview({filename:f.filename,buffer:loaded.buffer,converted:loaded.converted,appearance:loaded.appearance});
        })}>Visualizar modelo 3D</button>}
      </article>)}
      {preview&&<section aria-label="Prévia do arquivo salvo"><h4>Prévia · {preview.filename}</h4>
        <PrintModelPreview buffer={preview.buffer} appearance={preview.appearance} onDimensions={setPreviewDimensions} onError={setError}/>
        {previewDimensions&&<p>Dimensões da montagem: {previewDimensions.map(v=>v.toLocaleString('pt-BR',{maximumFractionDigits:2})).join(' × ')} {preview.converted?'mm':'unidades do STL'}.</p>}
        {preview.converted&&<><p>A prévia reúne todas as peças imprimíveis da montagem. O STL contém a geometria e não preserva cores nem configurações. O 3MF original continua salvo.</p><button type="button" className="secondary-button" onClick={()=>downloadConvertedStl(preview.buffer,preview.filename)}>Baixar STL convertido</button></>}
        <button type="button" className="secondary-button" onClick={()=>setPreview(undefined)}>Fechar prévia</button>
      </section>}
      <p className="muted">O download não inicia a impressão. Abra o arquivo em um aplicativo compatível e confira impressora, material e licença antes de imprimir.</p>
    </div>
    <div hidden={tab!=='costs'}>
      <h3><History size={16}/> Histórico de precificação</h3>
      {!history.length&&!loading&&<p>Nenhum cálculo salvo. {legacyCosts?'Os custos antigos do modelo importado serão usados como referência por peça.':'Informe os parâmetros para registrar a primeira revisão.'}</p>}
      {history.length>0&&<label>Revisão para consultar<select value={selected?.id||''} disabled={busy} onChange={e=>{setSelected(history.find(r=>r.id===e.target.value));setCalculatorKey(k=>k+1);}}>
        {history.map(r=><option key={r.id} value={r.id}>{new Date(r.created_at).toLocaleString('pt-BR')} · {currency.format(r.price_cents/100)} / un.</option>)}
      </select></label>}
      {selected&&<p>{selected.quantity} peça(s) · {selected.cycles} ciclo(s) · Custo do lote {currency.format(selected.batch_cents/100)} · Preço anterior {currency.format(selected.previous_price_cents/100)}.</p>}
      {!loading&&openedCalculator&&<fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
        <PrintCalculator key={calculatorKey} storeId={product.storeId} extended allowImport items={items}
          initialCosts={selected?.inputs||legacyCosts||defaults}
          initialFavorites={!selected&&!legacyCosts?favorites:undefined}
          initialUnknown={selected||legacyCosts?[]:['grams','hours']}
          initialBasis={selected?.basis} initialUnits={selected?.quantity} initialCycles={selected?.cycles} initialFinalCents={selected?.price_cents??price}
          urgencyBps={selected?.urgency_bps||0} initialUrgent={Boolean(selected?.urgency_bps)} applyLabel="Salvar revisão e atualizar preço"
          onSnapshotChange={s=>{snapshot.current=s;}}
          onProjectFile={choose}
          onApply={(_,cents)=>void apply(cents)}/>
      </fieldset>}
      {pending&&<p>Arquivo selecionado para guardar com a revisão: {pending.name}. <button type="button" className="secondary-button" disabled={busy} onClick={()=>setTab('files')}>Salvar nos arquivos</button></p>}
    </div>
  </PrintingDialog>;
}

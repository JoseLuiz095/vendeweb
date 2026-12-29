import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { importPrintFile, type PrintImport } from '../printImport';
import {plateWarnings} from '../../printing/quotePreparation';
import type { PrintPlan, PrintSource } from '../printing3d';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';

const ExperimentalSlicer=import.meta.env.VITE_EXPERIMENTAL_SLICER==='true'?lazy(()=>import('../../printing/ExperimentalSlicer')):()=>null;
const STLPreview=lazy(()=>import('../../printing/STLPreview'));

export default function PrintImportPanel({onApply,prepared}:{onApply:(plan:PrintPlan,source:PrintSource,description:string,file?:File)=>void;prepared?:{data:PrintImport;file:File}}) {
  const [uploaded,setData]=useState<PrintImport>();const [uploadedFile,setOriginalFile]=useState<File>();const [plate,setPlate]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const [preview,setPreview]=useState(false),[experiment,setExperiment]=useState(false);
  const sequence=useRef(0);
  const data = prepared?.data ?? uploaded;
  const originalFile = prepared?.file ?? uploadedFile;
  useEffect(() => { if (prepared) setPlate(prepared.data.plates[0].id); }, [prepared]);
  const selected = data?.plates.find(p=>p.id===plate) ?? data?.plates[0];
  const warnings=selected?plateWarnings(selected):[];const mismatch=warnings.some(w=>w.startsWith('O peso dos filamentos'));
  return <section className="print-import"><h4>Importar do Bambu Studio / slicer</h4>{!prepared && <><p>Fatie no Bambu Studio e exporte o arquivo fatiado (.gcode.3mf), ou use G-code com estimativas. O arquivo é lido neste navegador, sem executar comandos ou enviá-lo à impressora.</p><SmoothCollapse variant="bare" title="Como trazer os dados do Bambu Studio"><ol className="print-import-steps"><li>Escolha ou crie o modelo. No MakerWorld, confira a permissão de uso comercial.</li><li>Abra no Bambu Studio, escolha material, impressora e quantidade; depois fatie.</li><li>Exporte o arquivo fatiado e importe abaixo. Associe os filamentos ao seu estoque.</li></ol><p><a href="https://makerworld.com/" target="_blank" rel="noreferrer">Buscar referências no MakerWorld</a> · <a href="https://bambulab.com/en/download/studio" target="_blank" rel="noreferrer">Abrir página do Bambu Studio</a></p></SmoothCollapse><label>Arquivo fatiado<input type="file" accept=".3mf,.gcode" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;const n=++sequence.current;setBusy(true);setError('');setData(undefined);setOriginalFile(undefined);try{const next=await importPrintFile(file);if(n===sequence.current){setData(next);setOriginalFile(file);setPlate(next.plates[0].id);}}catch(err){if(n===sequence.current)setError(err instanceof Error?err.message:'Não foi possível ler o arquivo.');}finally{if(n===sequence.current)setBusy(false);}e.target.value='';}}/></label>{busy&&<p role="status">Lendo metadados…</p>}{error&&<p role="alert">{error}</p>}</>}
    {data&&selected&&<><p>Fonte: {data.filename} · estimativa do fatiador</p><label>Mesa fatiada<select value={selected.id} onChange={e=>setPlate(e.target.value)}>{data.plates.map(p=><option key={p.id} value={p.id}>Mesa {p.id} · {p.name}</option>)}</select></label><p>Tempo estimado: {selected.hours===null?'não disponível':`${selected.hours.toLocaleString('pt-BR',{maximumFractionDigits:3})} h`} · Peso estimado: {selected.grams===null?'não disponível':`${selected.grams} g`} · Impressora: {selected.printer||'não informada'}</p>{selected.filaments.map((f,n)=><p key={n}>Filamento {f.slot}: {f.type||'tipo ausente'} · {f.color||'cor ausente'} · {f.grams===null?'peso ausente':`${f.grams} g`}</p>)}{(selected.hours===null||selected.grams===null||selected.filaments.some(f=>f.grams===null))&&<p role="status" className="print-alert">Há valores ausentes neste arquivo. Complete peso e tempo manualmente após importar. Zero no formulário não representa medição real.</p>}{warnings.map(w=><p key={w} className="print-alert" role="status">{w}</p>)}<p>Importe uma mesa por trabalho. Informe quantas peças ela produz e associe os insumos. Tempo e peso continuam estimativas; confirme o consumo após a impressão.</p><button type="button" className="button" disabled={mismatch} onClick={()=>{
      const materials=selected.filaments.length?selected.filaments.map(f=>({inventory_item_id:'',quantity:f.grams??0,unit:'g' as const,basis:'batch' as const})) : selected.grams!==null?[{inventory_item_id:'',quantity:selected.grams,unit:'g' as const,basis:'batch' as const}]:[];
      onApply({hours:selected.hours??0,time_basis:'batch',materials},{sha256:data.sha256,plate:selected.id,filename:data.filename,format:data.format,printer:selected.printer,filaments:selected.filaments,estimated_hours:selected.hours,estimated_grams:selected.grams},selected.name,originalFile);
    }}>Preencher previsão com esta mesa</button></>}
  {!prepared && <>{import.meta.env.VITE_EXPERIMENTAL_SLICER==='true'&&<SmoothCollapse variant="bare" open={experiment} onOpenChange={setExperiment} title="Estimar STL sem sair do sistema (teste)">{experiment&&<Suspense fallback={<p role="status">Preparando fatiador…</p>}><ExperimentalSlicer onApply={onApply}/></Suspense>}</SmoothCollapse>}
  <SmoothCollapse variant="bare" open={preview} onOpenChange={setPreview} title="Conferir a forma de um modelo STL ou 3MF">{preview&&<Suspense fallback={<p role="status">Abrindo prévia do modelo…</p>}><STLPreview/></Suspense>}</SmoothCollapse></>}
  </section>;
}


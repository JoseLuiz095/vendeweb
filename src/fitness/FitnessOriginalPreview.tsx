import { useEffect, useRef, useState } from 'react';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import { nutritionDocumentsApi, type NutritionDocument } from '../services/fitnessNutritionDocumentsApi';
import { loadPdfReader } from '../utils/loadPdfReader';
import './fitnessDocumentTools.css';

/** The same authorized download used by the original-file button; no public URL or upload. */
export function FitnessOriginalPreview({ store, item, manager, token, close }: {
  store: string; item: NutritionDocument; manager: boolean; token?: string; close: () => void;
}) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [image, setImage] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(320);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [retry, setRetry] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(160, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    let imageUrl = '';
    let task: ReturnType<typeof import('pdfjs-dist')['getDocument']> | undefined;
    setLoading(true); setError(''); setDocument(null); setImage(''); setPageNumber(1); setZoom(1); setText('');
    void (async () => {
      try {
        const blob = await nutritionDocumentsApi.download(store, item, !manager, token);
        if (!active) return;
        if (item.mime_type !== 'application/pdf') {
          imageUrl = URL.createObjectURL(blob);
          setImage(imageUrl);
          return;
        }
        const [pdfjs, data] = await Promise.all([loadPdfReader(), blob.arrayBuffer()]);
        if (!active) return;
        task = pdfjs.getDocument({ data: new Uint8Array(data) });
        const pdf = await task.promise;
        if (active) setDocument(pdf);
      } catch {
        if (active) setError('Não foi possível abrir a prévia. Tente novamente ou baixe o arquivo original.');
      } finally { if (active) setLoading(false); }
    })();
    return () => {
      active = false;
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      void task?.destroy().catch(() => {});
    };
  // A keyed parent remounts this viewer for every identity/document scope change.
  }, [store, item.id, item.sha256, item.mime_type, manager, token, retry]);

  useEffect(() => {
    if (!document || !canvas.current) return;
    let active = true;
    let renderTask: RenderTask | undefined;
    setRendering(true); setText(''); setError('');
    void (async () => {
      try {
        const page = await document.getPage(pageNumber);
        if (!active || !canvas.current) return;
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(width / base.width, 1.5) * zoom;
        const pageViewport = page.getViewport({ scale });
        // Cap DPR to keep large originals usable on mobile devices.
        const density = Math.min(window.devicePixelRatio || 1, 2);
        const target = canvas.current;
        target.width = Math.ceil(pageViewport.width * density);
        target.height = Math.ceil(pageViewport.height * density);
        target.style.width = `${pageViewport.width}px`;
        target.style.height = `${pageViewport.height}px`;
        renderTask = page.render({ canvas: target, viewport: pageViewport, transform: density === 1 ? undefined : [density, 0, 0, density, 0, 0] });
        await renderTask.promise;
        const content = await page.getTextContent();
        if (active) setText(content.items.map(part => 'str' in part ? part.str : '').join(' '));
      } catch {
        if (active) setError('Esta página não pôde ser exibida. Tente abrir novamente ou baixe o original.');
      } finally { if (active) setRendering(false); }
    })();
    return () => { active = false; renderTask?.cancel(); };
  }, [document, pageNumber, width, zoom]);

  return <section className="fitness-original-preview" aria-label={`Arquivo original: ${item.title}`}>
    <div className="fitness-document-heading"><div><h4 ref={heading} tabIndex={-1}>{item.title}</h4><p>Conteúdo original de {item.author_name} · CRN {item.author_registration}</p></div><button type="button" className="secondary-button" onClick={close} aria-label="Fechar prévia"><X size={18} aria-hidden="true"/>Fechar</button></div>
    {document && <div className="fitness-document-toolbar" aria-label="Controles do arquivo PDF"><button type="button" className="secondary-button" disabled={pageNumber <= 1 || rendering} onClick={() => setPageNumber(value => value - 1)} aria-label="Página anterior"><ChevronLeft size={18} aria-hidden="true"/></button><span aria-live="polite">Página {pageNumber} de {document.numPages}</span><button type="button" className="secondary-button" disabled={pageNumber >= document.numPages || rendering} onClick={() => setPageNumber(value => value + 1)} aria-label="Próxima página"><ChevronRight size={18} aria-hidden="true"/></button><button type="button" className="secondary-button" disabled={zoom <= .75 || rendering} onClick={() => setZoom(value => Math.max(.75, value - .25))} aria-label="Diminuir zoom"><Minus size={18} aria-hidden="true"/></button><span>{Math.round(zoom * 100)}%</span><button type="button" className="secondary-button" disabled={zoom >= 2 || rendering} onClick={() => setZoom(value => Math.min(2, value + .25))} aria-label="Aumentar zoom"><Plus size={18} aria-hidden="true"/></button></div>}
    {loading && <p role="status">Abrindo arquivo original…</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={() => setRetry(value => value + 1)}>Tentar abrir novamente</button></div>}
    {rendering && <p role="status">Preparando página…</p>}
    <div ref={viewport} className="fitness-document-viewport" tabIndex={0} aria-label="Área de leitura do original">
      {document && <canvas ref={canvas} role="img" style={{ visibility: rendering || error ? 'hidden' : undefined }} aria-label={`Página ${pageNumber} de ${document.numPages} de ${item.title}`}/>}
      {image && <img src={image} alt={`Ficha original: ${item.title}, fornecida por ${item.author_name}`} onError={() => setError('A imagem não pôde ser exibida. Baixe o original para conferir o arquivo.')}/>}
    </div>
    {document && <SmoothCollapse className="fitness-document-text" variant="bare" title="Ler texto desta página">{rendering ? <p>Preparando texto…</p> : text ? <p>{text}</p> : <p>Não há texto extraível nesta página. Consulte a apresentação no original.</p>}<small>Texto extraído do PDF para facilitar a leitura. Consulte a apresentação e as imagens no original.</small></SmoothCollapse>}
  </section>;
}

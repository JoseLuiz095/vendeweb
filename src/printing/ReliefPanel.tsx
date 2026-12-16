import { lazy, Suspense, useEffect, useState } from 'react';
import PrintingDialog from './PrintingDialog';
import { downloadConvertedStl } from './loadPrintableModel';
import { buildRelief, exportSTL, export3MF, type ReliefMesh, type Palette } from './reliefGeometry.js';

const STLViewport = lazy(() => import('./STLViewport'));
const ignoreDimensions = () => {};
const inRange = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;

export default function ReliefPanel({ image, close, onCalculate }: { image: File; close: () => void; onCalculate: (file: File) => void }) {
  const [src, setSrc] = useState('');
  const [width, setWidth] = useState('150');
  const [height, setHeight] = useState('150');
  const [depth, setDepth] = useState('1.44');
  const [margin, setMargin] = useState(true);
  const [palette, setPalette] = useState<Palette>('brown');
  const [model, setModel] = useState<{ stl: ArrayBuffer; mesh: ReliefMesh }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const valid = inRange(Number(width), 40, 240) && inRange(Number(height), 40, 240) && inRange(Number(depth), 0.32, 3.2);
  const filename = 'quadro-' + (image.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 150) || 'relevo') + '.stl';

  useEffect(() => {
    const url = URL.createObjectURL(image);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  async function generate() {
    if (!valid || busy || !src) return;
    setBusy(true);
    setError('');
    setPreviewError('');
    try {
      const picture = new window.Image();
      picture.src = src;
      await picture.decode();
      const w = Number(width);
      const h = Number(height);
      const scale = 241 / Math.max(w, h);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(25, Math.round(w * scale));
      canvas.height = Math.max(25, Math.round(h * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('O navegador não conseguiu abrir a imagem.');
      const fit = Math.min(canvas.width / picture.naturalWidth, canvas.height / picture.naturalHeight);
      const fw = picture.naturalWidth * fit;
      const fh = picture.naturalHeight * fit;
      context.imageSmoothingQuality = 'high';
      context.drawImage(picture, (canvas.width - fw) / 2, (canvas.height - fh) / 2, fw, fh);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const mesh = buildRelief(pixels, canvas.width, canvas.height, {
        width: w, height: h, relief: Number(depth), margin, background: '#ffffff',
        tolerance: 0, isolate: false, outline: false, palette,
      });
      setModel({ stl: exportSTL(mesh), mesh });
    } catch {
      setError('Não foi possível converter a imagem. Tente outro PNG, JPG ou WebP.');
    } finally {
      setBusy(false);
    }
  }

  function download3mf() {
    if (!model) return;
    try {
      const url = URL.createObjectURL(new Blob(export3MF(model.mesh), { type: 'model/3mf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = filename.replace(/\.stl$/, '.3mf');
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setError('Não foi possível exportar o 3MF. O STL continua disponível.');
    }
  }

  return (
    <PrintingDialog title="Criar quadro em relevo" close={close} busy={busy} error={error}>
      <p>A imagem vira uma placa de base plana. Os tons mais escuros ganham altura no relevo.</p>
      {src && <img className="p3-relief-source" src={src} alt="Imagem selecionada para o quadro" />}
      <div className="p3-relief-fields">
        <label>Largura (mm)<input type="number" min={40} max={240} value={width} disabled={busy} onChange={(event) => { setWidth(event.target.value); setModel(undefined); }} /></label>
        <label>Altura do quadro (mm)<input type="number" min={40} max={240} value={height} disabled={busy} onChange={(event) => { setHeight(event.target.value); setModel(undefined); }} /></label>
        <label>Relevo (mm)<input type="number" min={0.32} max={3.2} step="any" value={depth} disabled={busy} onChange={(event) => { setDepth(event.target.value); setModel(undefined); }} /></label>
        <label>Cores do projeto 3MF
          <select value={palette} disabled={busy} onChange={(event) => { setPalette(event.target.value as Palette); setModel(undefined); }}>
            <option value="brown">Branco com marrom</option>
            <option value="white">Marrom com branco</option>
            <option value="sepia">Sépia em quatro tons</option>
          </select>
        </label>
      </div>
      <label><input type="checkbox" checked={margin} disabled={busy} onChange={(event) => { setMargin(event.target.checked); setModel(undefined); }} /> Deixar margem na placa</label>
      {!valid && <p role="status">Use 40 a 240 mm para largura e altura e 0,32 a 3,2 mm de relevo.</p>}
      <button type="button" className="primary-button" onClick={() => void generate()} disabled={busy || !valid || !src}>{busy ? 'Gerando quadro…' : 'Gerar quadro 3D'}</button>
      {model && <section aria-label="Quadro gerado" className="p3-relief-result">
        <p>{width} × {height} mm. Espessura máxima de {model.mesh.peak.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mm.</p>
        <Suspense fallback={<p role="status">Carregando prévia 3D…</p>}>
          <STLViewport buffer={model.stl} onDimensions={ignoreDimensions} onError={setPreviewError} />
        </Suspense>
        {previewError && <p role="status">{previewError} Você pode baixar o STL ou usar na calculadora.</p>}
        <div className="p3-relief-actions">
          <button type="button" className="secondary-button" onClick={() => downloadConvertedStl(model.stl, filename)}>Baixar STL</button>
          <button type="button" className="secondary-button" onClick={download3mf}>Baixar 3MF com cores</button>
          <button type="button" className="primary-button" onClick={() => onCalculate(new File([model.stl], filename, { type: 'model/stl' }))}>Usar na calculadora</button>
        </div>
      </section>}
    </PrintingDialog>
  );
}

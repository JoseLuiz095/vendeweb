import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Camera, Download, Plus, UserRound, Users } from 'lucide-react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import PrintingDialog from './PrintingDialog';
import { downloadConvertedStl } from './loadPrintableModel';
import { neutralFace } from './miniatureFace';
import type { MiniaturePerson } from './miniatureGeometry';
import './miniature-studio.css';

const STLViewport = lazy(() => import('./STLViewport'));
const minHeight = 55;
const maxHeight = 120;
const maxPeople = 4;
const hairOptions = {
  short: 'Curto',
  long: 'Comprido',
  bun: 'Coque',
  bald: 'Sem cabelo',
} as const;

type Person = MiniaturePerson & { id: number; usedPhoto: boolean; photoError?: string };
const newPerson = (id: number): Person => ({
  id, proportions: neutralFace, hair: 'short', glasses: false, beard: false, size: 'standard', usedPhoto: false,
});

export default function MiniatureStudio({ close, onCalculate, initialPhoto }: { close: () => void; onCalculate: (file: File) => void; initialPhoto?: File }) {
  const [people, setPeople] = useState(() => [newPerson(1)]);
  const [height, setHeight] = useState('85');
  const [readingId, setReadingId] = useState<number>();
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [dimensions, setDimensions] = useState<number[]>();
  const [stl, setStl] = useState<ArrayBuffer>();
  const nextId = useRef(2);
  const mounted = useRef(false);
  const worker = useRef<Worker | undefined>(undefined);
  const detector = useRef<Promise<FaceLandmarker> | undefined>(undefined);
  const generatedFileName = people.length === 1 ? 'miniatura-personalizada.stl' : 'miniaturas-em-grupo.stl';
  const busy = building || readingId !== undefined;
  const heightValue = Number(height);
  const validHeight = Number.isFinite(heightValue) && heightValue >= minHeight && heightValue <= maxHeight;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      worker.current?.terminate();
      void detector.current?.then((model) => model.close()).catch(() => {});
      detector.current = undefined;
    };
  }, []);

  function patchPerson(id: number, update: Partial<Person>) {
    setPeople((current) => current.map((person) => person.id === id ? { ...person, ...update } : person));
    setStl(undefined);
  }

  async function readPhoto(id: number, photo: File) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 12 * 1024 * 1024) {
      patchPerson(id, { photoError: 'Selecione uma imagem JPG, PNG ou WebP de até 12 MB.' });
      return;
    }
    setReadingId(id);
    patchPerson(id, { photoError: undefined });
    try {
      const { createMiniatureDetector, readMiniaturePhoto } = await import('./miniaturePhoto');
      if (!mounted.current) return;
      detector.current ??= createMiniatureDetector().catch(() => {
        detector.current = undefined;
        throw new Error('Não foi possível carregar o leitor de fotos. Tente novamente ou use os ajustes manuais.');
      });
      const proportions = await readMiniaturePhoto(photo, detector.current);
      if (mounted.current) patchPerson(id, { proportions, usedPhoto: true });
    } catch (issue) {
      if (mounted.current) patchPerson(id, { photoError: issue instanceof Error ? issue.message : 'Não foi possível ler a foto.' });
    } finally {
      if (mounted.current) setReadingId(undefined);
    }
  }

  useEffect(() => {
    if (!initialPhoto) return;
    const task = window.setTimeout(() => void readPhoto(1, initialPhoto), 0);
    return () => window.clearTimeout(task);
  }, [initialPhoto]);

  function generate() {
    if (busy || worker.current || !validHeight) return;
    setStl(undefined);
    setDimensions(undefined);
    setError('');
    setPreviewError('');
    setBuilding(true);
    const finish = () => {
      worker.current?.terminate();
      worker.current = undefined;
      setBuilding(false);
    };
    try {
      worker.current = new Worker(new URL('./miniatureGeometry.worker.ts', import.meta.url), { type: 'module' });
      worker.current.onmessage = ({ data }: MessageEvent<{ buffer?: ArrayBuffer; error?: string }>) => {
        finish();
        if (data.buffer) setStl(data.buffer);
        else setError(data.error || 'Não foi possível gerar a miniatura.');
      };
      worker.current.onerror = () => {
        finish();
        setError('Não foi possível iniciar o gerador 3D neste navegador.');
      };
      worker.current.postMessage({ people, height: heightValue });
    } catch {
      finish();
      setError('Não foi possível iniciar o gerador 3D neste navegador.');
    }
  }

  return (
    <PrintingDialog title="Criar miniaturas 3D" close={close} error={error}>
      <div className="p3-miniature-studio">
        <p>Use uma foto de frente por pessoa. O navegador mede as proporções do rosto e monta uma miniatura estilizada. Ajuste cabelo, óculos e barba antes de gerar.</p>
        <p>As fotos são processadas neste dispositivo.</p>
        <div className="p3-miniature-people">
          {people.map((person, index) => (
            <fieldset key={person.id} disabled={busy}>
              <legend>{people.length === 1 ? 'Pessoa' : 'Pessoa ' + (index + 1)}</legend>
              <div className="p3-miniature-photo">
                <label>
                  <span><Camera size={16} aria-hidden="true" /> Foto de referência</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                      const photo = event.currentTarget.files?.[0];
                      event.currentTarget.value = '';
                      if (photo) void readPhoto(person.id, photo);
                    }}
                  />
                </label>
                {readingId === person.id ? <p role="status">Lendo proporções do rosto…</p> :
                  person.usedPhoto && <p role="status">Proporções da foto aplicadas.</p>}
                {person.photoError && <p role="alert" className="vw-error">{person.photoError}</p>}
              </div>
              <div className="p3-miniature-options">
                <label>Cabelo
                  <select value={person.hair} onChange={(event) => patchPerson(person.id, { hair: event.target.value as MiniaturePerson['hair'] })}>
                    {Object.entries(hairOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>Proporção da figura
                  <select value={person.size} onChange={(event) => patchPerson(person.id, { size: event.target.value as MiniaturePerson['size'] })}>
                    <option value="standard">Padrão</option>
                    <option value="small">Menor</option>
                  </select>
                </label>
              </div>
              <div className="p3-miniature-actions">
                <label><input type="checkbox" checked={person.glasses} onChange={(event) => patchPerson(person.id, { glasses: event.target.checked })} /> Óculos</label>
                <label><input type="checkbox" checked={person.beard} onChange={(event) => patchPerson(person.id, { beard: event.target.checked })} /> Barba</label>
                {person.usedPhoto && <button type="button" className="secondary-button" onClick={() => patchPerson(person.id, { usedPhoto: false, proportions: neutralFace, photoError: undefined })}>Remover referência</button>}
                {people.length > 1 && <button type="button" className="secondary-button" onClick={() => {
                  setPeople((current) => current.filter(({ id }) => id !== person.id));
                  setStl(undefined);
                }}>Remover pessoa {index + 1}</button>}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="p3-miniature-actions">
          {people.length < maxPeople && <button type="button" className="secondary-button" disabled={busy} onClick={() => {
            const person = newPerson(nextId.current++);
            setPeople((current) => [...current, person]);
            setStl(undefined);
          }}><Plus size={16} aria-hidden="true" /> Adicionar pessoa</button>}
          <label>Altura total (mm)
            <input type="number" min={minHeight} max={maxHeight} value={height} disabled={busy} onChange={(event) => {
              setHeight(event.target.value);
              setStl(undefined);
            }}/>
          </label>
        </div>
        {!validHeight && <p role="status">Informe uma altura entre {minHeight} e {maxHeight} mm.</p>}
        <button type="button" className="primary-button" disabled={busy || !validHeight} onClick={generate}>
          {people.length > 1 ? <Users size={18} aria-hidden="true" /> : <UserRound size={18} aria-hidden="true" />}
          {building ? 'Gerando a malha…' : 'Gerar miniatura 3D'}
        </button>
        {building && <p role="status">Montando figuras e base…</p>}
        {stl && (
          <section className="p3-miniature-result" aria-label="Miniatura gerada">
            <Suspense fallback={<p role="status">Carregando prévia 3D…</p>}>
              <STLViewport buffer={stl} onDimensions={setDimensions} onError={setPreviewError} downloadPngAs="previa-miniatura.png" />
            </Suspense>
            {dimensions && <p>Dimensões da peça em mm (largura × profundidade × altura): {dimensions.map((size) => size.toLocaleString('pt-BR', { maximumFractionDigits: 1 })).join(' × ')}.</p>}
            {previewError && <p role="status">{previewError} O download do STL continua disponível.</p>}
            <div className="p3-miniature-actions">
              <button type="button" className="secondary-button" onClick={() => downloadConvertedStl(stl, generatedFileName)}><Download size={16} aria-hidden="true" /> Baixar STL</button>
              <button type="button" className="primary-button" onClick={() => onCalculate(new File([stl], generatedFileName, { type: 'model/stl' }))}>Usar na calculadora</button>
            </div>
            <p>Confira os detalhes com o cliente e revise a escala, as camadas e os suportes no fatiador antes de imprimir.</p>
          </section>
        )}
      </div>
    </PrintingDialog>
  );
}

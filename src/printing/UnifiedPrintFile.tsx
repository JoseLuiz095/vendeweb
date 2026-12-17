import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { FileBox } from 'lucide-react';
import { importPrintFile, MissingSliceInfoError, type PrintImport } from '../modules/printImport';
import './unified-print-file.css';

const ReliefPanel = lazy(() => import('./ReliefPanel'));

export type CalculatorFile =
  | { kind: 'model'; file: File }
  | { kind: 'sliced'; file: File; data: PrintImport };

export default function UnifiedPrintFile({ onReady }: { onReady: (file: CalculatorFile) => void }) {
  const [image, setImage] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const attempt = useRef(0);

  useEffect(() => () => { attempt.current++; }, []);

  async function open(file: File) {
    const current = ++attempt.current;
    setError('');
    setNotice('');
    setImage(undefined);
    if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
      if (!file.size || file.size > 12 * 1024 * 1024) {
        setError('Escolha uma imagem de até 12 MiB.');
        return;
      }
      setImage(file);
      return;
    }
    if (/\.stl$/i.test(file.name)) {
      onReady({ kind: 'model', file });
      return;
    }
    if (!/\.(3mf|gcode)$/i.test(file.name)) {
      setError('Use STL, 3MF, G-code, PNG, JPG ou WebP.');
      return;
    }
    setBusy(true);
    try {
      const data = await importPrintFile(file);
      if (current === attempt.current) onReady({ kind: 'sliced', file, data });
    } catch (issue) {
      if (current !== attempt.current) return;
      if (issue instanceof MissingSliceInfoError) {
        setNotice('Projeto sem dados de fatiamento. O cálculo usa a estimativa da geometria 3D; confira peso e tempo antes de aplicar. Para valores do fatiador, importe o G-code ou 3MF fatiado.');
        onReady({ kind: 'model', file });
      }
      else setError(issue instanceof Error ? issue.message : 'Não foi possível ler o arquivo.');
    } finally {
      if (current === attempt.current) setBusy(false);
    }
  }

  function acceptGenerated(file: File) {
    onReady({ kind: 'model', file });
    setImage(undefined);
  }

  return (
    <section className="p3-unified-import" aria-label="Importação de imagem ou projeto">
      <label>
        <span><FileBox size={17} aria-hidden="true" /> <strong>Selecionar arquivo</strong></span>
        <input
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.stl,.3mf,.gcode"
          disabled={busy}
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (selected) void open(selected);
          }}
        />
      </label>
      <small>Importe um projeto STL, 3MF ou G-code. Para criar um quadro em relevo, selecione PNG, JPG ou WebP.</small>
      {busy && <p role="status">Identificando o arquivo…</p>}
      {notice && <p role="status" className="print-alert">{notice}</p>}
      {error && <p role="alert" className="print-alert">{error}</p>}
      {image && (
        <Suspense fallback={<p role="status">Abrindo quadro em relevo…</p>}>
          <ReliefPanel image={image} close={() => setImage(undefined)} onCalculate={acceptGenerated} />
        </Suspense>
      )}
    </section>
  );
}

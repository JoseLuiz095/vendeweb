import { useEffect, useRef, useState } from 'react';

type Detector = { detect: (image: Blob) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = new () => Detector;
const detector = () => (globalThis as typeof globalThis & { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;

/** The photo is decoded locally, never uploaded. A scan is only a lookup, not a write. */
export default function CodeLookup({ onCode, maxLength, action }: { onCode: (code: string) => void; maxLength: number; action: string }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);
  const supported = Boolean(detector());
  async function read(file?: File) {
    if (!file) return;
    const version = ++sequence.current;
    setError('');
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      setBusy(false); setError('Escolha uma imagem de até 10 MB.'); return;
    }
    setBusy(true);
    try {
      const Reader = detector();
      if (!Reader) throw new Error('Leitor indisponível');
      const found = await new Reader().detect(file);
      if (sequence.current !== version) return;
      const values = [...new Set(found.map(value => value.rawValue.trim()).filter(value => value && value.length <= maxLength))];
      if (values.length !== 1) {
        setError(values.length ? 'Enquadre apenas um código.' : 'Código não encontrado. Tente outra foto ou digite o código.');
        return;
      }
      setCode(values[0]);
    } catch {
      if (sequence.current === version) setError('Não foi possível ler a foto. Digite o código abaixo.');
    } finally {
      if (sequence.current === version) setBusy(false);
    }
  }
  const submit = () => { const value = code.trim(); if (value && value.length <= maxLength) onCode(value); };
  return <section aria-label="Leitor de código" style={{ display: 'grid', gap: '.5rem', padding: '.5rem 0', minWidth: 0 }}>
    {supported ? <label>Fotografar código de barras ou QR<input type="file" accept="image/*" capture="environment" disabled={busy} style={{ width: '100%', minWidth: 0 }} onChange={event => { void read(event.target.files?.[0]); event.target.value = ''; }} /></label>
      : <p>Leitura por câmera indisponível neste navegador. Digite o código ou use um leitor externo.</p>}
    {busy && <p role="status">Lendo foto…</p>}
    {error && <p role="alert">{error}</p>}
    <label>Código<input autoFocus value={code} maxLength={maxLength} onChange={event => setCode(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); submit(); } }} /></label>
    <button type="button" className="primary-button" disabled={busy || !code.trim()} onClick={submit}>{action}</button>
  </section>;
}

import { lazy, Suspense, useState } from 'react';
import { ScanLine } from 'lucide-react';

const CodeLookup = lazy(() => import('./CodeLookup'));

/** Only opens the reader when requested; the caller supplies the existing search field. */
export default function CodeLookupButton({ onCode, maxLength = 256, action = 'Buscar código' }: { onCode: (code: string) => void; maxLength?: number; action?: string }) {
  const [open, setOpen] = useState(false);
  return <div style={{ minWidth: 0, maxWidth: '100%' }}>
    <button type="button" className="secondary-button compact-button" aria-expanded={open} onClick={() => setOpen(value => !value)}><ScanLine size={16} aria-hidden="true" />{open ? 'Fechar leitor' : 'Ler código'}</button>
    {open && <Suspense fallback={<p role="status">Abrindo leitor…</p>}><CodeLookup maxLength={maxLength} action={action} onCode={code => { onCode(code); setOpen(false); }} /></Suspense>}
  </div>;
}

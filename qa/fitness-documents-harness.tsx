import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FitnessNutritionDocuments } from '../src/fitness/FitnessNutritionDocuments';
import { FitnessWorkoutPdfButton } from '../src/fitness/FitnessWorkoutPdfButton';
import { nutritionDocumentsApi, type NutritionDocument } from '../src/services/fitnessNutritionDocumentsApi';
import type { FitnessWorkout } from '../src/services/fitnessApi';
import { loadPdfReader } from '../src/utils/loadPdfReader';
import '../src/styles.css';
import '../src/platform/business.css';
import '../src/platform/fitness.css';

// Two-page synthetic PDF with actual xref offsets: the browser exercises PDF.js, not a viewer mock.
function testPdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
    ...[1, 2].map(number => { const stream = `BT /F1 18 Tf 30 440 Td (Plano final original pagina ${number}) Tj ET`; return `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`; }),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let content = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(content.length); content += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = content.length;
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return new Blob([content + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`], { type: 'application/pdf' });
}
let accepted = !location.search.includes('locked=1');
let resolveDownload: ((blob: Blob) => void) | null = null;
const pdf = location.search.includes('image=1') ? new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD5sAAAAASUVORK5CYII='), c => c.charCodeAt(0))], { type: 'image/png' }) : testPdf();
// Inspect actual generated PDF bytes in browser; QA needs no external PDF executable.
Object.assign(window, { readExportedPdf: async (bytes: number[]) => {
  const pdfjs = await loadPdfReader();
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const document = await task.promise;
  try {
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const content = await (await document.getPage(number)).getTextContent();
      pages.push(content.items.map(item => 'str' in item ? item.str : '').join(' '));
    }
    return pages.join('\n');
  } finally { await task.destroy(); }
} });
const documentFor = (store: string): NutritionDocument => ({ id: 'document-one', client_id: 'synthetic', student_name: 'Pessoa de teste', title: `Ficha ${store}`, author_name: 'Profissional de teste', author_registration: '00000', original_name: location.search.includes('image=1') ? 'ficha-original.png' : 'ficha-original.pdf', mime_type: pdf.type, size_bytes: pdf.size, sha256: '0'.repeat(64), status: 'ready', previous_id: null, created_at: '2026-12-01T12:00:00Z', published_at: '2026-12-01T12:00:00Z', accepted_at: accepted ? '2026-12-01T12:00:00Z' : null, can_download: accepted, can_publish: false });
Object.assign(nutritionDocumentsApi, {
  list: async (store: string) => [documentFor(store)],
  action: async (store: string, _id: string, action: string) => { accepted = action === 'accept'; return documentFor(store); },
  download: async () => {
    if (sessionStorage.getItem('fail-download') === 'yes') throw new Error('Falha de teste');
    if (location.search.includes('deferred=1')) return new Promise<Blob>(resolve => { resolveDownload = resolve; });
    return pdf;
  },
});
const workout: FitnessWorkout = { id: 'workout', title: 'Treino de teste completo', level: 'basic', source: 'custom', status: 'draft', description: 'Orientacao geral preservada.', approved_at: null, professional: { user_id: 'professional', name: 'Personal de teste', council: 'CREF', registration: '00000' }, exercises: ['A', 'G'].map((day, index) => ({ id: `exercise-${index}`, day, position: index + 1, name: `Exercicio do dia ${day}`, sets: 3, repetitions: '8 a 10', rest_seconds: 45, load_or_effort: 'moderado', instructions: 'Movimento controlado.', alternative: 'Alternativa preservada.', professional_notes: 'Nota do profissional.' })) };
function Harness() {
  const [store, setStore] = useState('Loja A');
  return <main className="business-workspace" style={{ maxWidth: 900, margin: 'auto', padding: 16 }}><h1>Documentos de teste</h1><button onClick={() => setStore(value => value === 'Loja A' ? 'Loja B' : 'Loja A')}>Trocar loja de teste</button><button onClick={() => resolveDownload?.(pdf)}>Concluir consulta antiga</button><FitnessNutritionDocuments store={store}/><FitnessWorkoutPdfButton workout={workout} scope={store}/></main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);

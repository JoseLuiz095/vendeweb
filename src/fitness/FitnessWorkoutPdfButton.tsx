import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type { FitnessWorkout } from '../services/fitnessApi';
import './fitnessDocumentTools.css';

export function FitnessWorkoutPdfButton({ workout, scope, disabled = false }: { workout: FitnessWorkout; scope: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const current = useRef(scope); current.current = scope;
  const mounted = useRef(true);
  const inFlight = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setBusy(false); setError(''); }, [scope]);
  const download = async () => {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    const started = scope;
    setBusy(true); setError('');
    try {
      const { workoutPdfBlob } = await import('./workoutPdf');
      if (!mounted.current || current.current !== started) return;
      const blob = await workoutPdfBlob(workout);
      if (!mounted.current || current.current !== started) return;
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url;
      link.download = `${workout.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 100) || 'ficha-de-treino'}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (mounted.current && current.current === started) setError('Não foi possível gerar o PDF. Sua ficha permanece salva; tente novamente.');
    } finally {
      inFlight.current = false;
      if (mounted.current && current.current === started) setBusy(false);
    }
  };
  return <div className="fitness-pdf-export"><button type="button" className="secondary-button" disabled={disabled || busy} onClick={() => void download()}><Download size={18} aria-hidden="true"/>{busy ? 'Preparando PDF…' : 'Baixar ficha em PDF'}</button>{error && <p role="alert">{error}</p>}</div>;
}

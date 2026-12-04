import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { NutritionPlan } from '../services/fitnessNutritionApi';
import './fitnessDocumentTools.css';

export function FitnessNutritionPdfButton({
  plan,
  scope,
  disabled = false,
}: {
  plan: NutritionPlan;
  scope: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useRef(scope);
  current.current = scope;
  const mounted = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    setBusy(false);
    setError('');
  }, [scope]);

  const download = async () => {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    const started = scope;
    setBusy(true);
    setError('');
    try {
      const { nutritionPdfBlob } = await import('./nutritionPdf');
      if (!mounted.current || current.current !== started) return;
      const blob = await nutritionPdfBlob(plan);
      if (!mounted.current || current.current !== started) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${plan.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 100) || 'plano-alimentar'}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (mounted.current && current.current === started) {
        setError('Não foi possível gerar o PDF do cardápio. Seus dados continuam salvos; tente novamente.');
      }
    } finally {
      inFlight.current = false;
      if (mounted.current && current.current === started) setBusy(false);
    }
  };

  return (
    <div className="fitness-pdf-export">
      <button type="button" className="secondary-button" disabled={disabled || busy} onClick={() => void download()}>
        <Download size={18} aria-hidden="true" />
        {busy ? 'Preparando PDF…' : 'Baixar / Imprimir Cardápio em PDF'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

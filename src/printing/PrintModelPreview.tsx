import { lazy, Suspense, useEffect, useState } from 'react';
import type { ProjectAppearance } from '../modules/printImport';
import './stl-preview.css';

const STLViewport = lazy(() => import('./STLViewport'));

export default function PrintModelPreview({ buffer, appearance, onDimensions, onError }: {
  buffer?: ArrayBuffer;
  appearance?: ProjectAppearance;
  onDimensions: (size: number[]) => void;
  onError: (message: string) => void;
}) {
  const [imageUrl, setImageUrl] = useState('');
  const [geometry, setGeometry] = useState(false);
  const image = appearance?.previewPng;

  useEffect(() => {
    setGeometry(false);
    if (!image) {
      setImageUrl('');
      return;
    }
    const url = URL.createObjectURL(new Blob([image.slice()], { type: 'image/png' }));
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  return <>
    {imageUrl && !geometry && (
      <figure className="p3-original-plate">
        <img src={imageUrl} alt="Prévia original da mesa de impressão com as cores do projeto" onError={() => setImageUrl('')} />
        <figcaption>Prévia original da mesa</figcaption>
      </figure>
    )}
    {Boolean(appearance?.filaments.length) && (
      <ul className="p3-profile-filaments" aria-label="Filamentos configurados no 3MF">
        {appearance?.filaments.map(({ slot, color, type }) => <li key={slot}>
          {color && <span aria-hidden="true" style={{ backgroundColor: color }} />}
          {slot} · {type || 'Filamento'} {color}
        </li>)}
      </ul>
    )}
    {imageUrl && buffer && <button type="button" className="secondary-button" onClick={() => setGeometry(value => !value)}>
      {geometry ? 'Ver prévia original da mesa' : 'Girar geometria sem cores'}
    </button>}
    {buffer && (!imageUrl || geometry) && <Suspense fallback={<p role="status">Carregando geometria 3D…</p>}>
      <STLViewport buffer={buffer} onDimensions={onDimensions} onError={onError} />
    </Suspense>}
  </>;
}

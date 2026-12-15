import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import type { Product } from '../../types';

export function CatalogPhotoPreview({ product, onClose }: { product: Product; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [index, setIndex] = useState(0);
  const photos = [...product.images]
    .filter(image => image.url)
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder);
  const unique = [...new Map(photos.map(image => [image.url, image])).values()];
  const items = unique.length ? unique : [{ url: product.imageUrl, altText: product.name }];
  const position = Math.min(index, items.length - 1);
  const photo = items[position];

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  const move = (delta: number) => setIndex(Math.min(items.length - 1, Math.max(0, position + delta)));

  return (
    <dialog ref={dialog} className="vw-photo-dialog" aria-labelledby={titleId} onClose={onClose} onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
      <header>
        <h2 id={titleId}>{product.name}</h2>
        <button type="button" className="icon-button" aria-label="Fechar fotos" autoFocus onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true"/>
        </button>
      </header>
      <div className="vw-photo-stage">
        <ImageWithFallback key={photo.url} src={photo.url} fallbackSrc="/assets/placeholder-catalog.svg" alt={photo.altText || product.name} loading="eager"/>
      </div>
      {items.length > 1 && (
        <footer>
          <button type="button" className="secondary-button" disabled={position === 0} onClick={() => move(-1)}>
            <ChevronLeft size={18} aria-hidden="true"/>Anterior
          </button>
          <div className="vw-photo-position">
            <span role="status">{position + 1} de {items.length}</span>
            <progress key={position} aria-hidden="true" value={position + 1} max={items.length}/>
          </div>
          <button type="button" className="secondary-button" disabled={position === items.length - 1} onClick={() => move(1)}>
            Próxima<ChevronRight size={18} aria-hidden="true"/>
          </button>
        </footer>
      )}
    </dialog>
  );
}

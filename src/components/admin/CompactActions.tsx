import { MoreVertical } from 'lucide-react';
import type { ReactNode } from 'react';

export function CompactActions({label,children}:{label:string;children:ReactNode}) {
  return <details className="vw-compact-actions">
    <summary aria-label={label}><MoreVertical size={18} aria-hidden="true"/><span>Mais opções</span></summary>
    <div className="vw-compact-actions__list">{children}</div>
  </details>;
}

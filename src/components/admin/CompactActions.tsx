import { AnimatePresence, motion } from 'motion/react';
import { MoreVertical } from 'lucide-react';
import { useState, type ReactNode } from 'react';

export function CompactActions({label,children}:{label:string;children:ReactNode}) {
  const [open, setOpen] = useState(false);
  return <div className={`vw-compact-actions${open ? ' is-open' : ''}`}>
    <button
      type="button"
      className="vw-compact-actions__trigger"
      aria-label={label}
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
    >
      <MoreVertical size={18} aria-hidden="true"/><span>Mais opções</span>
    </button>
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className="vw-compact-actions__list"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          style={{ overflow: 'hidden' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  </div>;
}

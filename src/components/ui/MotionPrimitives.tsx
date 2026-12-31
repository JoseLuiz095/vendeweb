import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import './motion-primitives.css';

const EASE = [0.22, 1, 0.36, 1] as const;

export type AnimatedDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: 'right' | 'bottom' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'wide';
  busy?: boolean;
  className?: string;
  id?: string;
  closeLabel?: string;
};

export function AnimatedDrawer({
  open,
  onOpenChange,
  title,
  description,
  eyebrow,
  children,
  footer,
  side = 'right',
  size = 'md',
  busy = false,
  className = '',
  id,
  closeLabel = 'Fechar painel',
}: AnimatedDrawerProps) {
  const reduce = useReducedMotion();

  const initial = reduce
    ? { opacity: 1 }
    : side === 'center'
      ? { opacity: 0, scale: 0.97, y: 10 }
      : side === 'bottom'
        ? { opacity: 0, y: 24 }
        : { opacity: 0, x: 28 };

  const animate = reduce
    ? { opacity: 1 }
    : side === 'center'
      ? { opacity: 1, scale: 1, y: 0 }
      : { opacity: 1, x: 0, y: 0 };

  const exit = reduce
    ? { opacity: 0 }
    : side === 'center'
      ? { opacity: 0, scale: 0.98, y: 6 }
      : side === 'bottom'
        ? { opacity: 0, y: 20 }
        : { opacity: 0, x: 24 };

  const overlayClass = [
    'vw-drawer-overlay',
    side === 'center' ? 'vw-drawer-overlay--center' : '',
    side === 'bottom' ? 'vw-drawer-overlay--bottom' : '',
  ].filter(Boolean).join(' ');

  const drawerClass = [
    'vw-drawer',
    `vw-drawer--${size}`,
    side === 'center' ? 'vw-drawer--center' : '',
    side === 'bottom' ? 'vw-drawer--bottom' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                className={overlayClass}
                initial={{ opacity: reduce ? 1 : 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: reduce ? 1 : 0 }}
                transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
              >
                <Dialog.Content
                  asChild
                  id={id}
                  {...(!description && { 'aria-describedby': undefined })}
                  onEscapeKeyDown={(event) => {
                    if (busy) event.preventDefault();
                  }}
                  onInteractOutside={(event) => {
                    if (busy) event.preventDefault();
                  }}
                >
                  <motion.div
                    className={drawerClass}
                    initial={initial}
                    animate={animate}
                    exit={exit}
                    transition={{ duration: reduce ? 0 : 0.22, ease: EASE }}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <header className="vw-drawer__header">
                      <div className="vw-drawer__heading">
                        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
                        <Dialog.Title asChild>
                          <h2>{title}</h2>
                        </Dialog.Title>
                        {description && (
                          <Dialog.Description asChild>
                            <p className="vw-drawer__description">{description}</p>
                          </Dialog.Description>
                        )}
                      </div>
                      <Dialog.Close asChild>
                        <button
                          type="button"
                          className="vw-drawer__close"
                          aria-label={closeLabel}
                          disabled={busy}
                        >
                          <X size={19} aria-hidden="true" />
                        </button>
                      </Dialog.Close>
                    </header>
                    <div className="vw-drawer__body">{children}</div>
                    {footer && <footer className="vw-drawer__footer">{footer}</footer>}
                  </motion.div>
                </Dialog.Content>
              </motion.div>
            </Dialog.Overlay>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

export type AnimatedTabItem = {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
};

export type AnimatedTabsProps = {
  items: ReadonlyArray<AnimatedTabItem>;
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
  layoutId?: string;
  variant?: 'pill' | 'segmented';
  className?: string;
};

export function AnimatedTabs({
  items,
  value,
  onChange,
  ariaLabel,
  layoutId,
  variant = 'pill',
  className = '',
}: AnimatedTabsProps) {
  const autoId = useId();
  const reduce = useReducedMotion();
  const pillId = layoutId || `vw-tabs-${autoId}`;

  return (
    <div
      className={['vw-tabs', variant === 'segmented' ? 'vw-tabs--segmented' : '', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={ariaLabel}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            className={`vw-tabs__item${active ? ' is-active' : ''}`}
            aria-pressed={active}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                className="vw-tabs__indicator"
                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="vw-tabs__label">
              {item.icon}
              <span>{item.label}</span>
            </span>
            {item.badge !== undefined && item.badge !== null && item.badge !== false && (
              <span className="vw-tabs__badge">{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export type AnimatedTabPanelProps = {
  tabKey: string;
  children: ReactNode;
  className?: string;
};

export function AnimatedTabPanel({ tabKey, children, className = '' }: AnimatedTabPanelProps) {
  const reduce = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tabKey}
        className={className}
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -4 }}
        transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export type SmoothCollapseProps = {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  title?: ReactNode;
  summary?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
  bodyClassName?: string;
  variant?: 'card' | 'bare';
  keepMounted?: boolean;
  id?: string;
};

export function SmoothCollapse({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  title,
  summary,
  badge,
  children,
  className = '',
  triggerClassName = '',
  bodyClassName = '',
  variant = 'card',
  keepMounted = true,
  id,
}: SmoothCollapseProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const reduce = useReducedMotion();
  const contentId = useId();
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;
  const heading =
    title !== undefined
      ? typeof title === 'string' && summary !== undefined && summary !== title
        ? (
          <span className="vw-collapse__trigger-copy">
            <strong>{title}</strong>
            <small>{summary}</small>
          </span>
        )
        : typeof title === 'string'
          ? <strong>{title}</strong>
          : title
      : summary;

  const setOpen = (next: boolean) => {
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const containerClass = [
    'vw-collapse',
    variant === 'card' ? 'vw-collapse--card' : 'vw-collapse--bare',
    isOpen ? 'is-open' : 'is-closed',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div
      id={id}
      className={containerClass}
      onInvalidCapture={event => {
        if (isOpen || !keepMounted) return;
        const field = event.target;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
        // O navegador não consegue indicar o erro enquanto o grupo está inerte.
        setOpen(true);
        event.preventDefault();
        const first = field.form?.querySelector('input:invalid, select:invalid, textarea:invalid');
        if (first && first !== field) return;
        requestAnimationFrame(() => {
          if (!field.isConnected || field.closest('[inert]') || field.validity.valid) return;
          field.focus();
          field.reportValidity();
        });
      }}
    >
      {heading !== undefined && (
        <button
          type="button"
          className={`vw-collapse__trigger${triggerClassName ? ` ${triggerClassName}` : ''}`}
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={() => setOpen(!isOpen)}
        >
          <span className="vw-collapse__trigger-title">{heading}</span>
          <span className="vw-collapse__trigger-meta">
            {badge}
            <ChevronDown size={17} className="vw-collapse__chevron" aria-hidden="true" />
          </span>
        </button>
      )}
      {keepMounted ? (
        <motion.div
          id={contentId}
          className="vw-collapse__content"
          initial={false}
          animate={
            isOpen
              ? { height: 'auto', opacity: 1 }
              : { height: 0, opacity: 0 }
          }
          transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
          aria-hidden={!isOpen || undefined}
          inert={!isOpen ? true : undefined}
        >
          <div className={`vw-collapse__inner${bodyClassName ? ` ${bodyClassName}` : ''}`}>
            {children}
          </div>
        </motion.div>
      ) : (
        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div
              id={contentId}
              className="vw-collapse__content"
              initial={reduce ? false : { height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={reduce ? undefined : { height: 0, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
            >
              <div className={`vw-collapse__inner${bodyClassName ? ` ${bodyClassName}` : ''}`}>
                {children}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

export type AnimatedRevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
};

export function AnimatedReveal({ children, className = '', delay = 0 }: AnimatedRevealProps) {
  const reduce = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.18, delay: reduce ? 0 : delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

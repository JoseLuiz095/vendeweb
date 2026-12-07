import { Camera, Check, ChevronDown, ExternalLink, LogOut, Store, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import './user-profile-menu.css';

export type ProfileMenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  to?: string;
  href?: string;
  external?: boolean;
  onSelect?: () => void;
};

export type ProfileStoreOption = {
  id: string;
  name: string;
  active?: boolean;
};

type UserProfileMenuProps = {
  initials: string;
  avatarUrl?: string;
  title: string;
  subtitle?: string;
  roleBadge?: string;
  className?: string;
  ariaLabel?: string;
  items?: ProfileMenuItem[];
  stores?: ProfileStoreOption[];
  onSelectStore?: (storeId: string) => void;
  onChangeAvatar?: (file: File) => void | Promise<void>;
  avatarBusy?: boolean;
  onLogout: () => void | Promise<void>;
  logoutLabel?: string;
  busy?: boolean;
};

export function UserProfileMenu({
  initials,
  avatarUrl,
  title,
  subtitle,
  roleBadge,
  className = 'admin-user',
  ariaLabel,
  items = [],
  stores = [],
  onSelectStore,
  onChangeAvatar,
  avatarBusy = false,
  onLogout,
  logoutLabel = 'Sair da conta',
  busy = false,
}: UserProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const closeMenu = () => setOpen(false);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file && onChangeAvatar) {
      void onChangeAvatar(file);
    }
  };

  return (
    <div className="user-profile-menu" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`${className} user-profile-trigger`.trim()}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={ariaLabel || `Conta de ${title}`}
        title={`${title}${subtitle ? ` · ${subtitle}` : ''} — Abrir menu da conta`}
        onClick={() => setOpen((current) => !current)}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="user-profile-trigger__avatar" />
        ) : (
          <span>{initials}</span>
        )}
        <div>
          <strong>{title}</strong>
          {subtitle && <small>{subtitle}</small>}
        </div>
        <ChevronDown className="user-profile-trigger__chevron" size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          className="user-profile-menu__popover"
          role="menu"
          aria-label="Opções da conta"
        >
          <div className="user-profile-menu__header">
            <div className="user-profile-menu__header-top">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="user-profile-menu__header-avatar" />
              ) : (
                <span className="user-profile-menu__header-initials">{initials}</span>
              )}
              <div className="user-profile-menu__header-info">
                <strong>{title}</strong>
                {subtitle && <small>{subtitle}</small>}
                {roleBadge && <span className="user-profile-menu__badge">{roleBadge}</span>}
              </div>
            </div>
            {onChangeAvatar && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handleFileChange}
                />
                <button
                  type="button"
                  className="user-profile-menu__avatar-btn"
                  disabled={avatarBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera size={14} aria-hidden="true" />
                  <span>{avatarBusy ? 'Salvando logo…' : 'Alterar logo'}</span>
                </button>
              </>
            )}
          </div>

          {stores.length > 1 && onSelectStore && (
            <>
              <div className="user-profile-menu__divider" role="separator" />
              <span className="user-profile-menu__section-label">Trocar de loja</span>
              <div className="user-profile-menu__stores">
                {stores.map((store) => (
                  <button
                    key={store.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={Boolean(store.active)}
                    className={`user-profile-menu__item ${store.active ? 'is-active' : ''}`}
                    onClick={() => {
                      onSelectStore(store.id);
                      closeMenu();
                    }}
                  >
                    <Store size={16} aria-hidden="true" />
                    <span>{store.name}</span>
                    {store.active && <Check size={15} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </>
          )}

          {items.length > 0 && (
            <>
              <div className="user-profile-menu__divider" role="separator" />
              <div className="user-profile-menu__items">
                {items.map((item) => {
                  const Icon = item.icon;
                  if (item.href) {
                    return (
                      <a
                        key={item.id}
                        role="menuitem"
                        className="user-profile-menu__item"
                        href={item.href}
                        target={item.external ? '_blank' : undefined}
                        rel={item.external ? 'noreferrer' : undefined}
                        onClick={closeMenu}
                      >
                        {Icon && <Icon size={16} aria-hidden="true" />}
                        <span>{item.label}</span>
                        {item.external && <ExternalLink size={14} aria-hidden="true" />}
                      </a>
                    );
                  }
                  if (item.to) {
                    return (
                      <Link
                        key={item.id}
                        role="menuitem"
                        className="user-profile-menu__item"
                        to={item.to}
                        onClick={closeMenu}
                      >
                        {Icon && <Icon size={16} aria-hidden="true" />}
                        <span>{item.label}</span>
                      </Link>
                    );
                  }
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      className="user-profile-menu__item"
                      onClick={() => {
                        item.onSelect?.();
                        closeMenu();
                      }}
                    >
                      {Icon && <Icon size={16} aria-hidden="true" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="user-profile-menu__divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="user-profile-menu__item user-profile-menu__logout"
            disabled={busy}
            onClick={() => {
              closeMenu();
              void onLogout();
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>{logoutLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
}

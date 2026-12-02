type NavigationStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Presentation preference only; never stores identities, grants or account data. */
export function navigationFolderKey(scope: string, label: string): string {
  return `vendeweb:navigation-folder:${encodeURIComponent(scope)}:${encodeURIComponent(label)}`;
}

export function readNavigationFolder(storage: Pick<NavigationStorage, 'getItem'> | null, key: string, fallback: boolean): boolean {
  try {
    const value = storage?.getItem(key);
    return value === 'open' ? true : value === 'closed' ? false : fallback;
  } catch {
    return fallback;
  }
}

export function writeNavigationFolder(storage: Pick<NavigationStorage, 'setItem'> | null, key: string, open: boolean): void {
  try { storage?.setItem(key, open ? 'open' : 'closed'); } catch { /* Preference remains usable for this visit. */ }
}

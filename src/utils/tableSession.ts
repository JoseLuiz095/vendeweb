const keyFor = (storeId: string) => `vendeweb_table_session_v1:${storeId}`;

export function normalizeTableCode(raw: string | null | undefined): string {
  const clean = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  return clean;
}

export function getActiveTable(storeId: string): string {
  if (!storeId || typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(keyFor(storeId)) || '';
  } catch {
    return '';
  }
}

export function setActiveTable(storeId: string, tableCode: string): void {
  if (!storeId || typeof window === 'undefined') return;
  const clean = normalizeTableCode(tableCode);
  try {
    if (clean) window.sessionStorage.setItem(keyFor(storeId), clean);
    else window.sessionStorage.removeItem(keyFor(storeId));
  } catch {
    /* sessionStorage indisponível */
  }
}

export function clearActiveTable(storeId: string): void {
  setActiveTable(storeId, '');
}

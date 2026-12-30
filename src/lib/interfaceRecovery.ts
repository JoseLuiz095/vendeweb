export function recoveryLogin(path: string) {
  if (/^\/admin-master(?:\/|$)/.test(path)) return '/admin-master/login';
  if (/^\/admin(?:\/|$)/.test(path)) return '/admin/login';
  return undefined;
}

export async function refreshShell() {
  async function update() {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.filter(key => /^(?:foodweb|vendeweb)-/.test(key)).map(key => window.caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.allSettled(registrations.map(reg => reg.update()));
    }
  }
  // A atualização do service worker pode ficar pendente em rede instável.
  let timer: number | undefined;
  try {
    await Promise.race([update(), new Promise<void>(resolve => { timer = window.setTimeout(resolve, 2500); })]);
  } catch { /* Cache indisponível não pode impedir a recuperação. */ }
  finally { window.clearTimeout(timer); }
}

export async function recoverPage(login = false) {
  const target = login && recoveryLogin(window.location.pathname);
  if (!navigator.onLine) return;
  await refreshShell();
  if (!navigator.onLine) return;
  if (target) window.location.assign(target);
  else window.location.reload();
}

/**
 * Where the login is kept on this device.
 * - "Keep me signed in" on: localStorage, for up to 30 days (the installed app uses this).
 * - off: sessionStorage, forgotten when the tab closes.
 */
const TOKEN = 'em_token';
const USER = 'em_user';
const REMEMBER = 'em_remember';
const DATA_CACHE = 'hisab-data';

/** Opened from the home screen, not in a browser tab. */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;

const home = (): Storage => (sessionStorage.getItem(TOKEN) ? sessionStorage : localStorage);

export const getToken = () => home().getItem(TOKEN);
export const getUserRaw = () => home().getItem(USER);
/** Is this device's login a "keep me signed in" one? */
export const isRemembered = () => !sessionStorage.getItem(TOKEN) && !!localStorage.getItem(TOKEN);

/** What the checkbox starts as: your last choice, else on in the installed app and off in a browser. */
export const rememberDefault = () => {
  const saved = localStorage.getItem(REMEMBER);
  return saved ? saved === '1' : isStandalone();
};

export function storeSession(token: string, user: unknown, remember: boolean) {
  clearSession();
  localStorage.setItem(REMEMBER, remember ? '1' : '0');
  const s = remember ? localStorage : sessionStorage;
  s.setItem(TOKEN, token);
  s.setItem(USER, JSON.stringify(user));
}
export const replaceUser = (user: unknown) => home().setItem(USER, JSON.stringify(user));
export const replaceToken = (token: string) => home().setItem(TOKEN, token);

/** Log out: forget the login and the entries saved for offline viewing. */
export function clearSession() {
  for (const s of [sessionStorage, localStorage]) { s.removeItem(TOKEN); s.removeItem(USER); }
  if ('caches' in window) caches.delete(DATA_CACHE).catch(() => {});
}

// ---------------------------------------------------------------- last-seen data, for offline
const MAX_SAVED = 60;
/** Only for a remembered login, so nothing is left behind on a shared computer. */
const canSave = (url: string) => 'caches' in window && isRemembered() && !/\/(auth|admin)\.php/.test(url);

export async function saveForOffline(url: string, data: unknown, token: string | null) {
  if (!canSave(url)) return;
  try {
    const cache = await caches.open(DATA_CACHE);
    await cache.put(url, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
    // Logged out (or switched account) while this was on its way: don't leave it behind.
    if (getToken() !== token) { await caches.delete(DATA_CACHE); return; }
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_SAVED)).map((k) => cache.delete(k)));
  } catch { /* storage full or blocked: offline viewing just won't have this page */ }
}
export async function readOffline(url: string): Promise<unknown | undefined> {
  if (!canSave(url)) return undefined;
  try { return await (await (await caches.open(DATA_CACHE)).match(url))?.json(); } catch { return undefined; }
}

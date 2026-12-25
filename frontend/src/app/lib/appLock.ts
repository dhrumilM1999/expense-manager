/**
 * App lock: a 4-digit PIN kept on this device only (a salted SHA-256 hash in localStorage).
 * It keeps a shared phone private; it is not a replacement for the account password.
 */
const KEY = 'em_lock';
const UNLOCKED = 'em_unlocked_at';
export const LOCK_AFTER_MS = 2 * 60 * 1000; // hidden for 2 minutes → ask again

interface Stored { salt: string; hash: string }

export const lockSupported = () => typeof crypto !== 'undefined' && !!crypto.subtle;
const read = (): Stored | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export const lockEnabled = () => !!read();

async function digest(pin: string, salt: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function setPin(pin: string) {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await digest(pin, salt) }));
  markUnlocked();
}
export async function checkPin(pin: string): Promise<boolean> {
  const s = read();
  return !!s && (await digest(pin, s.salt)) === s.hash;
}
export const clearPin = () => { localStorage.removeItem(KEY); sessionStorage.removeItem(UNLOCKED); };
export const markUnlocked = () => sessionStorage.setItem(UNLOCKED, String(Date.now()));
/** Locked if a PIN is set and this tab hasn't been unlocked (or was away too long). */
export const needsUnlock = () => {
  if (!lockEnabled()) return false;
  const at = Number(sessionStorage.getItem(UNLOCKED) || 0);
  return !at || Date.now() - at > LOCK_AFTER_MS;
};

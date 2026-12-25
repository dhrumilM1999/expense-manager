import { create } from 'zustand';
import { User } from '@/types';
import { api, apiErrorMessage } from '@/lib/api';
import { useThemeStore } from '@/store/themeStore';
import { clearSession, getToken, getUserRaw, replaceToken, replaceUser, storeSession } from '@/lib/session';

/** Only adopt the account's saved theme if this browser has no local choice yet — avoids clobbering a preference the user just set on this device. */
function adoptAccountTheme(user: User) {
  if (!localStorage.getItem('em_theme')) {
    useThemeStore.getState().setTheme(user.theme, { sync: false });
  }
}

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  /** The profile has been checked with the server since the app opened. */
  checked: boolean;
  error: string | null;
  login: (email: string, password: string, remember: boolean) => Promise<void>;
  register: (name: string, email: string, password: string, remember: boolean) => Promise<void>;
  logout: () => void;
  /** Swap in a fresh token (e.g. after changing the password). */
  setToken: (token: string) => void;
  hydrate: () => void;
  /** Pick up changes made after logging in, such as being made superadmin. */
  refreshUser: () => Promise<void>;
}

function isValidSession(token: unknown, user: unknown): boolean {
  return typeof token === 'string' && token.length > 20 && !!user && typeof user === 'object' && 'id' in (user as object);
}

function saveSession(data: any, remember: boolean) {
  if (!isValidSession(data?.token, data?.user)) {
    throw new Error('The server sent an unexpected reply. Please reload the page and try again.');
  }
  storeSession(data.token, data.user, remember);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  loading: false,
  checked: false,
  error: null,

  hydrate: () => {
    const token = getToken();
    const userRaw = getUserRaw();
    if (!token || !userRaw) return;
    try {
      const user = JSON.parse(userRaw);
      if (!isValidSession(token, user)) throw new Error('bad session');
      adoptAccountTheme(user);
      set({ token, user });
    } catch {
      // Broken saved login (e.g. "undefined" from a bad server reply) — clear it and show the login page.
      clearSession();
    }
  },

  login: async (email, password, remember) => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.post('/auth.php?action=login', { email, password, remember });
      saveSession(data, remember);
      adoptAccountTheme(data.user);
      set({ user: data.user, token: data.token, loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error && err.message.startsWith('The server') ? err.message : apiErrorMessage(err, 'Could not log in.') });
      throw err;
    }
  },

  register: async (name, email, password, remember) => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.post('/auth.php?action=register', { name, email, password, remember });
      saveSession(data, remember);
      adoptAccountTheme(data.user);
      set({ user: data.user, token: data.token, loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error && err.message.startsWith('The server') ? err.message : apiErrorMessage(err, 'Could not create account.') });
      throw err;
    }
  },

  refreshUser: async () => {
    const token = getToken();
    if (!token) return;
    try {
      const { data } = await api.get('/auth.php?action=me');
      const { user } = get();
      // Logged out or switched account meanwhile: drop the reply.
      if (getToken() !== token || !user || Number(data?.user?.id) !== Number(user.id)) return;
      const next: User = { ...user, name: data.user.name, email: data.user.email, is_superadmin: data.user.is_superadmin === true };
      replaceUser(next);
      set({ user: next });
    } catch { /* offline or busy server: keep what we have */ } finally { set({ checked: true }); }
  },

  setToken: (token) => {
    replaceToken(token);
    set({ token });
  },

  logout: () => {
    clearSession();
    set({ user: null, token: null });
  },
}));

// Logged out in another tab: log out here too (a remembered login is shared by all tabs).
window.addEventListener('storage', (e) => {
  if (e.key === 'em_token' && !e.newValue && !getToken() && useAuthStore.getState().token) useAuthStore.setState({ user: null, token: null });
});

import axios, { AxiosResponse } from 'axios';
import { clearSession, getToken, readOffline, saveForOffline } from '@/lib/session';

export const API_URL = import.meta.env.VITE_API_URL || '/backend/api';

export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Free hosts (InfinityFree) sometimes answer with an HTML anti-bot page instead of our JSON.
 * Treat any non-JSON reply as an error so it never gets stored as login data, and reload
 * once so the browser can pass the host's check (it sets a cookie), then the user retries.
 */
function isHostChallenge(data: unknown): boolean {
  return typeof data === 'string' && /aes\.js|slowAES|__test|<html/i.test(data);
}

api.interceptors.response.use(
  (res) => {
    if (isHostChallenge(res.data)) {
      const last = Number(sessionStorage.getItem('em_challenge_reload') || 0);
      if (Date.now() - last > 30_000) {
        sessionStorage.setItem('em_challenge_reload', String(Date.now()));
        setTimeout(() => location.reload(), 1500);
      }
      return Promise.reject(Object.assign(new Error('host-challenge'), {
        isAxiosError: true,
        response: { ...res, data: { message: 'The server is doing a quick security check. The page will reload — then please try again.' } },
      }));
    }
    // Keep the last reply of each screen, so the installed app still shows your balances offline.
    if (res.config.method === 'get') void saveForOffline(axios.getUri(res.config), res.data, getToken());
    return res;
  },
  async (err) => {
    if (!err?.response && err?.config?.method === 'get' && err?.code !== 'ERR_CANCELED') {
      const saved = await readOffline(axios.getUri(err.config));
      if (saved !== undefined) return { data: saved, status: 200, statusText: 'offline copy', headers: {}, config: err.config } as AxiosResponse;
    }
    if (err?.response?.status === 401) {
      clearSession();
      if (!location.pathname.startsWith('/login')) {
        location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export function apiErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return navigator.onLine
        ? "Couldn't reach the server. Check your internet, and check the list before trying again."
        : (err.config?.method === 'get' ? "You're offline, and this page hasn't been saved on this device yet." : "You're offline, so this wasn't saved. Try again once you're back online.");
    }
    return (err.response.data as any)?.message || fallback;
  }
  return fallback;
}

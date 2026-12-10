import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost/expense-manager/backend/api';

export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = useAuthToken();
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
    return res;
  },
  (err) => {
    if (err?.response?.status === 401) {
      sessionStorage.removeItem('em_token');
      sessionStorage.removeItem('em_user');
      if (!location.pathname.startsWith('/login')) {
        location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

// Token kept in memory + sessionStorage (not localStorage) is fine here since this
// is a real deployed app (not a Claude.ai artifact) served from your own domain.
function useAuthToken(): string | null {
  return sessionStorage.getItem('em_token');
}

export function apiErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as any)?.message || fallback;
  }
  return fallback;
}

import { create } from 'zustand';
import { isStandalone } from './session';

/** Chrome's "you may offer to install this" event (Android, Windows, Mac). iPhones don't have it. */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const useInstall = create<{ event: InstallEvent | null; installed: boolean; install: () => Promise<void> }>((set, get) => ({
  event: null,
  installed: isStandalone(),
  install: async () => {
    const e = get().event;
    if (!e) return;
    await e.prompt();
    await e.userChoice;
    set({ event: null }); // the browser allows each event to be used once
  },
}));

/** Call once, as early as possible: the event can come before the first screen is drawn. */
export function startPwa() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ event: e as InstallEvent }); });
  window.addEventListener('appinstalled', () => useInstall.setState({ event: null, installed: true }));
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {}); });
  }
}

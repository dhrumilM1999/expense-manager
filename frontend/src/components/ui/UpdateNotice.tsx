import { useEffect, useState } from 'react';
import { Sparkles, ShieldCheck, RotateCw } from 'lucide-react';
import { useLockScroll } from '@/lib/viewport';

/**
 * "A new version is ready" prompt. Each build writes /version.json with the name of its entry
 * script (see vite.config.ts). We compare it with the script this tab is actually running; if
 * they differ, a newer version has been uploaded and we offer a reload. Big releases
 * ("major": true in release.json) also list what's new.
 */

interface VersionInfo { entry: string; version?: string; major?: boolean; title?: string; notes?: string[] }

const SNOOZE_KEY = 'em_update_snooze';
const CHECK_EVERY_MS = 10 * 60 * 1000;

/** The entry script this tab loaded, e.g. "assets/index-Bfd6oS_s.js". Empty in development. */
function runningEntry(): string {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return s ? new URL(s.src).pathname.replace(/^\//, '') : '';
}

export default function UpdateNotice() {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [reloading, setReloading] = useState(false);
  useLockScroll(!!info);

  useEffect(() => {
    const mine = runningEntry();
    if (!mine) return; // dev server: nothing to compare
    let stopped = false;

    const check = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const v: VersionInfo = await res.json();
        if (stopped || !v.entry || v.entry === mine) return;
        const snooze = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}');
        if (snooze.entry === v.entry && Date.now() < snooze.until) return;
        setInfo(v);
      } catch { /* offline or the host's security check — try again later */ }
    };

    const first = setTimeout(check, 4000);
    const timer = setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; clearTimeout(first); clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  if (!info) return null;

  const later = () => {
    // Ask again in an hour (or when the next version comes out).
    localStorage.setItem(SNOOZE_KEY, JSON.stringify({ entry: info.entry, until: Date.now() + 60 * 60 * 1000 }));
    setInfo(null);
  };
  const reload = () => { setReloading(true); window.location.reload(); };
  const showNotes = !!info.major && !!info.notes?.length;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <div className="absolute inset-0 bg-black/40" onClick={later} />
      <div className="relative w-full sm:max-w-md bg-surface rounded-t-2xl sm:rounded-2xl shadow-soft max-h-[90dvh] overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
            <Sparkles size={22} />
          </span>
          <div className="min-w-0">
            <h2 id="update-title" className="font-display text-lg font-semibold leading-tight">
              {showNotes ? info.title ?? 'A big update is ready' : 'A new version is ready'}
            </h2>
            <p className="text-sm text-muted">Reload to start using it.</p>
          </div>
        </div>

        {showNotes && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted mb-2">What's new{info.version ? ` in ${info.version}` : ''}</p>
            <ul className="space-y-2 text-sm">
              {info.notes!.map((n) => (
                <li key={n} className="flex gap-2"><span className="text-brand mt-0.5">•</span><span>{n}</span></li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex gap-2.5 rounded-xl bg-income/10 text-ink px-3 py-2.5 text-sm">
          <ShieldCheck size={18} className="text-income shrink-0 mt-0.5" />
          <p>
            <strong className="font-semibold">Your data is safe.</strong> Every entry is already saved on the server.
            Reloading only refreshes the app. If you're typing an entry right now, save it first.
          </p>
        </div>

        <div className="mt-4 flex gap-2">
          <button onClick={later} className="btn-secondary flex-1">Later</button>
          <button onClick={reload} disabled={reloading} className="btn-primary flex-[2] py-2.5">
            <RotateCw size={16} className={reloading ? 'animate-spin' : ''} /> {reloading ? 'Reloading…' : 'Reload now'}
          </button>
        </div>
      </div>
    </div>
  );
}

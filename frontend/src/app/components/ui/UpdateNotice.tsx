import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ShieldCheck, RotateCw, X } from 'lucide-react';
import { useLockScroll } from '@/lib/viewport';

/**
 * "A new version is ready" prompt. Each build writes /version.json with the name of its entry
 * script (see vite.config.ts). We compare it with the script this tab is actually running; if
 * they differ, a newer version has been uploaded and we offer a reload, with that release's
 * notes from changelog.json. After an update, a small "Updated to x.y" note links to What's new.
 */

interface VersionInfo { entry: string; version?: string; major?: boolean; title?: string; notes?: string[] }

const SNOOZE_KEY = 'em_update_snooze';
const SEEN_KEY = 'em_seen_version';
const CHECK_EVERY_MS = 10 * 60 * 1000;

/** The entry script this tab loaded, e.g. "assets/index-Bfd6oS_s.js". Empty in development. */
function runningEntry(): string {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return s ? new URL(s.src).pathname.replace(/^\//, '') : '';
}

export default function UpdateNotice() {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [reloading, setReloading] = useState(false);
  const [updatedTo, setUpdatedTo] = useState<VersionInfo | null>(null);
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
        if (stopped || !v.entry) return;
        if (v.entry === mine) {
          // Running the newest version. If it's newer than the one this browser last saw, say so once.
          const seen = localStorage.getItem(SEEN_KEY);
          if (v.version && seen !== v.version) {
            localStorage.setItem(SEEN_KEY, v.version);
            if (seen) setUpdatedTo(v); // first visit ever: nothing to announce
          }
          return;
        }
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

  if (!info) {
    if (!updatedTo) return null;
    return (
      <div className="fixed z-[55] left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 w-[calc(100%-1.5rem)] max-w-sm" role="status">
        <div className="flex items-center gap-2.5 rounded-2xl bg-ink text-paper shadow-soft pl-3.5 pr-1.5 py-2">
          <Sparkles size={17} className="shrink-0 text-emerald-300" />
          <p className="text-sm flex-1 min-w-0 truncate">Updated to Hisab {updatedTo.version}</p>
          <Link to="/whats-new" onClick={() => setUpdatedTo(null)} className="text-sm font-semibold text-emerald-300 px-2 py-1 rounded-lg hover:bg-white/10 whitespace-nowrap">What's new</Link>
          <button onClick={() => setUpdatedTo(null)} className="p-1.5 rounded-lg hover:bg-white/10" aria-label="Dismiss"><X size={15} /></button>
        </div>
      </div>
    );
  }

  const later = () => {
    // Ask again in an hour (or when the next version comes out).
    localStorage.setItem(SNOOZE_KEY, JSON.stringify({ entry: info.entry, until: Date.now() + 60 * 60 * 1000 }));
    setInfo(null);
  };
  const reload = () => {
    if (info.version) localStorage.setItem(SEEN_KEY, info.version); // they've just read the notes
    setReloading(true); window.location.reload();
  };
  const showNotes = !!info.notes?.length;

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
              {info.major && info.title ? info.title : info.version ? `Hisab ${info.version} is ready` : 'A new version is ready'}
            </h2>
            <p className="text-sm text-muted">Reload to start using it.</p>
          </div>
        </div>

        {showNotes && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted mb-2">{info.major ? "What's new" : 'Small changes'}{info.version ? ` in ${info.version}` : ''}</p>
            <ul className={info.major ? 'space-y-2 text-sm' : 'space-y-1.5 text-[13px] text-ink/85'}>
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

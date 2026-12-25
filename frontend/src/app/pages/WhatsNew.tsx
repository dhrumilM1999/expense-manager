import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import clsx from 'clsx';

interface Release { version: string; date?: string; major?: boolean; title?: string; notes: string[] }

/** Every update, newest first, from /changelog.json (written by the build from changelog.json). */
export default function WhatsNew() {
  const [list, setList] = useState<Release[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch(`/changelog.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setList)
      .catch(() => setFailed(true));
  }, []);

  const fmt = (d?: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  return (
    <div className="space-y-3 sm:space-y-5 max-w-2xl">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold">What's new</h1>
        <p className="text-xs sm:text-sm text-muted">Every change to Hisab, newest first. Your entries are never touched by an update.</p>
      </div>
      {failed && <p className="text-sm text-muted">Couldn't load the list right now. Try again in a moment.</p>}
      {!list && !failed && <p className="text-sm text-muted">Loading…</p>}
      <ol className="relative border-l border-line ml-2 space-y-4 sm:space-y-6">
        {list?.map((r, i) => (
          <li key={r.version} className="pl-5 relative">
            <span className={clsx('absolute -left-[7px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-paper', i === 0 ? 'bg-brand' : 'bg-line')} />
            <div className="card">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={clsx('text-xs font-semibold px-2 py-0.5 rounded-full', r.major ? 'bg-brand text-white' : 'bg-brand/10 text-brand')}>v{r.version}</span>
                <h2 className="font-medium">{r.title ?? `Hisab ${r.version}`}</h2>
                {i === 0 && <span className="text-[11px] text-brand flex items-center gap-1"><Sparkles size={12} /> You're on this one</span>}
                <span className="text-xs text-muted ml-auto">{fmt(r.date)}</span>
              </div>
              <ul className="mt-2.5 space-y-1.5 text-sm">
                {r.notes.map((n) => <li key={n} className="flex gap-2"><span className="text-brand">•</span><span>{n}</span></li>)}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

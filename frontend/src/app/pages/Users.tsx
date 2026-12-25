import { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { api, apiErrorMessage } from '@/lib/api';

interface AppUser {
  id: number; name: string; email: string; created_at: string;
  last_login_at: string | null; is_superadmin: boolean; entries: number; last_entry: string | null;
}

const DAY = 864e5;
const at = (d: string) => new Date(d.replace(' ', 'T'));
const fmt = (d: string | null) => (d ? at(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
/** The later of last login and last entry: a login can stay open for hours. */
const lastActive = (u: AppUser) => [u.last_login_at, u.last_entry].filter(Boolean).sort().pop() ?? null;

/**
 * Superadmin only: who has signed up and whether they use the app. The server checks the role
 * (backend/api/admin.php) and never sends balances or entries, only how many there are.
 */
export default function Users() {
  const [users, setUsers] = useState<AppUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.get('/admin.php').then((r) => setUsers(r.data.users ?? [])).catch((err) => setError(apiErrorMessage(err, 'Could not load the users.')));
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users ?? []).filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, search]);
  const since = (days: number, d: string | null) => !!d && Date.now() - at(d).getTime() < days * DAY;

  return (
    <div className="space-y-3 sm:space-y-5 max-w-5xl">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold">Users</h1>
        <p className="text-xs sm:text-sm text-muted">Everyone who has signed up. Their entries and balances stay private and aren't shown here.</p>
      </div>
      {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
      {!users && !error && <p className="text-sm text-muted">Loading…</p>}
      {users && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {[['Total users', users.length], ['New, 30 days', users.filter((u) => since(30, u.created_at)).length], ['Active, 7 days', users.filter((u) => since(7, lastActive(u))).length]].map(([label, n]) => (
              <div key={label} className="card"><p className="text-xs text-muted">{label}</p><p className="amount text-xl sm:text-2xl font-semibold">{n}</p></div>
            ))}
          </div>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <input className="input !pl-9" placeholder="Search name or email" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="card !p-0 overflow-hidden divide-y divide-line">
            {shown.map((u) => (
              <div key={u.id} className="flex items-center gap-3 px-3 py-3 sm:px-5">
                <span className="w-10 h-10 rounded-full bg-brand/10 text-brand font-semibold flex items-center justify-center shrink-0">{u.name.trim().charAt(0).toUpperCase()}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate flex items-center gap-1.5">
                    <span className="truncate">{u.name}</span>
                    {u.is_superadmin && <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-brand bg-brand/10 rounded-full px-2 py-0.5"><ShieldCheck size={11} /> Superadmin</span>}
                  </p>
                  <p className="text-xs text-muted truncate">{u.email}</p>
                  <p className="text-xs text-muted sm:hidden">Joined {fmt(u.created_at)}</p>
                </div>
                <div className="hidden sm:block text-right text-xs text-muted w-28"><span className="block">Joined</span><span className="text-ink">{fmt(u.created_at)}</span></div>
                <div className="text-right text-xs text-muted w-24 sm:w-28 shrink-0"><span className="block">Last active</span><span className="text-ink">{fmt(lastActive(u))}</span></div>
                <div className="hidden sm:block text-right text-xs text-muted w-16"><span className="block">Entries</span><span className="amount text-ink">{u.entries}</span></div>
              </div>
            ))}
            {!shown.length && <p className="text-sm text-muted text-center py-8">No user matches "{search}".</p>}
          </div>
        </>
      )}
    </div>
  );
}

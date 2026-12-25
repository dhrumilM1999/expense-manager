import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, ChevronRight, Search, ShieldCheck, ShieldOff, UserCheck } from 'lucide-react';
import clsx from 'clsx';
import { api, apiErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import Modal from '@/components/ui/Modal';
import PasswordInput from '@/components/ui/PasswordInput';

interface AppUser {
  id: number; name: string; email: string; created_at: string; last_login_at: string | null;
  is_superadmin: boolean; is_blocked: boolean; entries: number; last_entry: string | null;
}
type Action = 'block' | 'unblock' | 'grant' | 'revoke';

const DAY = 864e5;
const at = (d: string) => new Date(d.replace(' ', 'T'));
const fmt = (d: string | null) => (d ? at(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
/** The later of last login and last entry: a login can stay open for weeks. */
const lastActive = (u: AppUser) => [u.last_login_at, u.last_entry].filter(Boolean).sort().pop() ?? null;
const since = (days: number, d: string | null) => !!d && Date.now() - at(d).getTime() < days * DAY;

const FILTERS: { key: string; label: string; match: (u: AppUser) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'new', label: 'New, 30 days', match: (u) => since(30, u.created_at) },
  { key: 'active', label: 'Active, 7 days', match: (u) => since(7, lastActive(u)) },
  { key: 'quiet', label: 'Not active, 30 days', match: (u) => !since(30, lastActive(u)) },
  { key: 'blocked', label: 'Blocked', match: (u) => u.is_blocked },
];

const ACTIONS: Record<Action, { label: string; busy: string; explain: (name: string) => string; password?: boolean; danger?: boolean }> = {
  block: { label: 'Block user', busy: 'Blocking…', danger: true, explain: (n) => `${n} will be logged out and can't log in until you unblock them. None of their data is deleted.` },
  unblock: { label: 'Unblock user', busy: 'Unblocking…', explain: (n) => `${n} will be able to log in again.` },
  grant: { label: 'Make superadmin', busy: 'Saving…', password: true, explain: (n) => `${n} will see this page and be able to block people and choose superadmins, including removing you.` },
  revoke: { label: 'Remove superadmin', busy: 'Saving…', password: true, danger: true, explain: (n) => `${n} will no longer see this page. Their own Hisab keeps working.` },
};

function Badges({ u }: { u: AppUser }) {
  return (
    <>
      {u.is_superadmin && <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-brand bg-brand/10 rounded-full px-2 py-0.5"><ShieldCheck size={11} /> Superadmin</span>}
      {u.is_blocked && <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-expense bg-expense/10 rounded-full px-2 py-0.5"><Ban size={11} /> Blocked</span>}
    </>
  );
}

/** One user: when they joined, how much they use the app, and the superadmin's actions. */
function UserDetails({ u, isMe, onDone }: { u: AppUser; isMe: boolean; onDone: () => Promise<void> }) {
  const [action, setAction] = useState<Action | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => { setAction(null); setPassword(''); setError(null); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!action) return;
    setBusy(true); setError(null);
    try {
      await api.put(`/admin.php?id=${u.id}`, { action, password: ACTIONS[action].password ? password : undefined });
      await onDone();
      cancel();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save this.'));
    } finally { setBusy(false); }
  };

  const facts: [string, string | number][] = [
    ['Joined', fmt(u.created_at)], ['Last login', fmt(u.last_login_at)],
    ['Entries', u.entries], ['Last entry added', fmt(u.last_entry)],
  ];
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="font-medium text-base flex flex-wrap items-center gap-1.5 break-words"><span className="min-w-0 break-words">{u.name}</span><Badges u={u} /></p>
        <a href={`mailto:${u.email}`} className="text-brand hover:underline break-all">{u.email}</a>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-ink/5 p-3">
        {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {isMe && <p className="text-muted">This is you. Another superadmin has to block you or remove your role.</p>}
      {!isMe && !action && (
        <div className="flex flex-col sm:flex-row gap-2">
          {!u.is_blocked && <button className="btn-secondary flex-1" onClick={() => setAction(u.is_superadmin ? 'revoke' : 'grant')}>
            {u.is_superadmin ? <ShieldOff size={16} /> : <ShieldCheck size={16} />} {ACTIONS[u.is_superadmin ? 'revoke' : 'grant'].label}
          </button>}
          {!u.is_superadmin && <button className={clsx('btn-secondary flex-1', !u.is_blocked && '!text-expense')} onClick={() => setAction(u.is_blocked ? 'unblock' : 'block')}>
            {u.is_blocked ? <UserCheck size={16} /> : <Ban size={16} />} {ACTIONS[u.is_blocked ? 'unblock' : 'block'].label}
          </button>}
        </div>
      )}
      {!isMe && action && (
        <form onSubmit={submit} className="space-y-3 border-t border-line pt-3">
          <p>{ACTIONS[action].explain(u.name)}</p>
          {ACTIONS[action].password && (
            <div>
              <label className="label" htmlFor="admin-pass">Your own password</label>
              <PasswordInput id="admin-pass" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          )}
          {error && <p className="text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary flex-1" onClick={cancel}>Cancel</button>
            <button type="submit" disabled={busy} className={clsx('btn-primary flex-1', ACTIONS[action].danger && '!bg-expense hover:!bg-expense/90')}>
              {busy ? ACTIONS[action].busy : ACTIONS[action].label}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/**
 * Superadmin page: who has signed up, whether they use the app, and blocking or promoting them.
 * The server checks the role (backend/api/admin.php) and never sends balances or entries, only how many there are.
 */
export default function Users() {
  const myId = useAuthStore((s) => s.user?.id);
  const [users, setUsers] = useState<AppUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/admin.php');
      setUsers(r.data.users ?? []); setError(null);
    } catch (err) { setError(apiErrorMessage(err, 'Could not load the users.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const { match } = FILTERS.find((f) => f.key === filter)!;
    return (users ?? []).filter((u) => match(u) && (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)));
  }, [users, search, filter]);
  const open = users?.find((u) => u.id === openId);

  return (
    <div className="space-y-3 sm:space-y-5 max-w-5xl">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold flex items-center gap-2"><ShieldCheck size={22} className="text-brand" /> Superadmin</h1>
        <p className="text-xs sm:text-sm text-muted">Everyone who has signed up. Their entries and balances stay private and aren't shown here.</p>
      </div>
      {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
      {!users && !error && <p className="text-sm text-muted">Loading…</p>}
      {users && (
        <>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <input className="input !pl-9" placeholder="Search name or email" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}
                className={clsx('text-sm rounded-full border px-3 py-1.5', filter === f.key ? 'border-brand bg-brand/10 text-brand' : 'border-line text-muted hover:text-ink')}>
                {f.label} <span className="font-semibold">{users.filter(f.match).length}</span>
              </button>
            ))}
          </div>
          <div className="card !p-0 overflow-hidden divide-y divide-line">
            {shown.map((u) => (
              <button key={u.id} type="button" onClick={() => setOpenId(u.id)} className="w-full text-left flex items-center gap-3 px-3 py-3 sm:px-5 hover:bg-ink/5">
                <span className="w-10 h-10 rounded-full bg-brand/10 text-brand font-semibold flex items-center justify-center shrink-0">{u.name.trim().charAt(0).toUpperCase()}</span>
                <span className="flex-1 min-w-0">
                  <span className="font-medium flex items-center gap-1.5"><span className="truncate">{u.name}</span><Badges u={u} /></span>
                  <span className="block text-xs text-muted truncate">{u.email}</span>
                </span>
                <span className="hidden sm:block text-right text-xs text-muted w-28"><span className="block">Joined</span><span className="text-ink">{fmt(u.created_at)}</span></span>
                <span className="text-right text-xs text-muted w-20 sm:w-28 shrink-0"><span className="block">Last active</span><span className="text-ink">{fmt(lastActive(u))}</span></span>
                <span className="hidden sm:block text-right text-xs text-muted w-16"><span className="block">Entries</span><span className="amount text-ink">{u.entries}</span></span>
                <ChevronRight size={16} className="text-muted shrink-0" />
              </button>
            ))}
            {!shown.length && <p className="text-sm text-muted text-center py-8">No users to show here.</p>}
          </div>
        </>
      )}
      <Modal open={!!open} onClose={() => setOpenId(null)} title="User details">
        {open && <UserDetails key={open.id} u={open} isMe={open.id === myId} onDone={load} />}
      </Modal>
    </div>
  );
}

import DateInput from '@/components/ui/DateInput';
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Plus, ArrowUpRight, ArrowDownLeft, MessageCircle, ChevronDown, Trash2, HandCoins } from 'lucide-react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { usePrefs } from '@/store/featureStore';
import { formatMoney } from '@/lib/format';
import Modal from '@/components/ui/Modal';
import AmountInput from '@/components/ui/AmountInput';
import { Account, Transaction } from '@/types';
import { todayStr } from '@/lib/bills';

/**
 * Udhaar: money you lent to people and money you borrowed.
 * Each person is an account of type "person". Giving money is a transfer from your account to
 * theirs (their balance goes up: they owe you); getting money back is the reverse. So your bank,
 * cash and UPI balances stay exact, and lending never shows up as spending.
 */

type Person = Account & { last_txn?: string | null };
type Move = { person: Person; dir: 'gave' | 'got' };

const fmtDate = (d?: string | null) => (d ? new Date(d.replace(' ', 'T')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');

export default function Udhaar() {
  const { accounts, refreshAccounts } = useAppStore();
  const prefs = usePrefs();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [move, setMove] = useState<Move | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);

  const load = () => api.get('/accounts.php', { params: { people: 1 } }).then((r) => setPeople(r.data.people ?? [])).catch(() => setPeople([]));
  useEffect(() => { load(); if (!accounts.length) refreshAccounts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const owedToYou = (people ?? []).filter((p) => Number(p.current_balance) > 0).reduce((s, p) => s + Number(p.current_balance), 0);
  const youOwe = (people ?? []).filter((p) => Number(p.current_balance) < 0).reduce((s, p) => s - Number(p.current_balance), 0);

  const remind = (p: Person) => {
    const amt = formatMoney(Number(p.current_balance)).replace('.00', '');
    const text = `Hi ${p.name}, just a small reminder: ${amt} is pending from our hisab${p.last_txn ? ` (last on ${fmtDate(p.last_txn)})` : ''}. Please send it when you can. Thank you!`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <div className="space-y-3 sm:space-y-5 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-semibold">Udhaar</h1>
          <p className="text-xs sm:text-sm text-muted">Money you lent and borrowed. It never counts as spending.</p>
        </div>
        <button onClick={() => setAdding(true)} className="btn-primary"><Plus size={16} /> Person</button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        <div className="card">
          <p className="text-xs text-muted">You'll get</p>
          <p className="amount text-xl sm:text-2xl font-semibold text-income">{formatMoney(owedToYou)}</p>
        </div>
        <div className="card">
          <p className="text-xs text-muted">You owe</p>
          <p className="amount text-xl sm:text-2xl font-semibold text-expense">{formatMoney(youOwe)}</p>
        </div>
      </div>

      {people === null && <p className="text-sm text-muted">Loading…</p>}
      {people?.length === 0 && (
        <div className="card text-center py-10">
          <HandCoins size={34} className="mx-auto text-brand" />
          <p className="font-medium mt-3">Lent ₹500 to a friend? Borrowed from family?</p>
          <p className="text-sm text-muted mt-1 max-w-sm mx-auto">Add the person once. Then tap Gave or Got each time money changes hands, and send a polite WhatsApp reminder when it's due.</p>
          <button onClick={() => setAdding(true)} className="btn-primary mt-4"><Plus size={16} /> Add a person</button>
        </div>
      )}

      <div className="space-y-2">
        {people?.map((p) => {
          const bal = Number(p.current_balance);
          return (
            <div key={p.id} className="card !p-0 overflow-hidden">
              <div className="flex items-center gap-3 p-3 sm:p-4">
                <button onClick={() => setOpen(open === p.id ? null : p.id)} className="flex items-center gap-3 flex-1 min-w-0 text-left" aria-expanded={open === p.id}>
                  <span className={clsx('w-10 h-10 rounded-full flex items-center justify-center font-semibold shrink-0', bal > 0 ? 'bg-income/10 text-income' : bal < 0 ? 'bg-expense/10 text-expense' : 'bg-ink/5 text-muted')}>
                    {p.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium truncate">{p.name}</span>
                    <span className={clsx('block text-xs', bal > 0 ? 'text-income' : bal < 0 ? 'text-expense' : 'text-muted')}>
                      {bal > 0 ? `owes you ${formatMoney(bal)}` : bal < 0 ? `you owe ${formatMoney(-bal)}` : 'all settled'}
                      {p.last_txn && <span className="text-muted"> · {fmtDate(p.last_txn)}</span>}
                    </span>
                  </span>
                  <ChevronDown size={16} className={clsx('text-muted transition-transform shrink-0', open === p.id && 'rotate-180')} />
                </button>
              </div>
              <div className="flex gap-1.5 px-3 pb-3 sm:px-4 -mt-1">
                <button onClick={() => setMove({ person: p, dir: 'gave' })} className="btn-secondary flex-1 text-xs sm:text-sm"><ArrowUpRight size={15} className="text-expense" /> Gave</button>
                <button onClick={() => setMove({ person: p, dir: 'got' })} className="btn-secondary flex-1 text-xs sm:text-sm"><ArrowDownLeft size={15} className="text-income" /> Got</button>
                {bal > 0 && (
                  <button onClick={() => remind(p)} className="btn flex-1 text-xs sm:text-sm bg-[#25D366]/10 text-[#128C4A] hover:bg-[#25D366]/20" title="Send a WhatsApp reminder">
                    <MessageCircle size={15} /> Remind
                  </button>
                )}
              </div>
              {open === p.id && <History person={p} onRemove={() => setRemoving(p)} />}
            </div>
          );
        })}
      </div>

      <AddPerson open={adding} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />
      {move && (
        <MoveForm move={move} accounts={accounts} defaultAccountId={Number(prefs.defaultAccountId) || undefined}
          onClose={() => setMove(null)}
          onSaved={() => { setMove(null); load(); refreshAccounts(); }} />
      )}
      <RemovePerson person={removing} onClose={() => setRemoving(null)} onDone={() => { setRemoving(null); setOpen(null); load(); }} />
    </div>
  );
}

function History({ person, onRemove }: { person: Person; onRemove: () => void }) {
  const [rows, setRows] = useState<Transaction[] | null>(null);
  useEffect(() => {
    api.get('/transactions.php', { params: { account_id: person.id, limit: 100 } })
      .then((r) => setRows(r.data.transactions ?? [])).catch(() => setRows([]));
  }, [person.id, person.current_balance]);
  return (
    <div className="border-t border-line bg-ink/[.02] px-3 sm:px-4 py-2">
      {rows === null && <p className="text-sm text-muted py-2">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm text-muted py-2">No entries yet{Number(person.opening_balance) ? ` (started at ${formatMoney(Number(person.opening_balance))})` : ''}.</p>}
      <ul className="divide-y divide-line">
        {rows?.map((t) => {
          const gave = Number(t.to_account_id) === person.id;
          return (
            <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
              <span className={clsx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', gave ? 'bg-expense/10 text-expense' : 'bg-income/10 text-income')}>
                {gave ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block truncate">{gave ? 'You gave' : 'You got'}{t.description && !/^(gave to|got from)/i.test(t.description) ? ` · ${t.description}` : ''}</span>
                <span className="block text-xs text-muted">{fmtDate(t.txn_date)} · {gave ? `from ${t.account_name ?? ''}` : `into ${t.to_account_name ?? ''}`}</span>
              </span>
              <span className={clsx('amount font-medium', gave ? 'text-expense' : 'text-income')}>{formatMoney(Number(t.amount))}</span>
            </li>
          );
        })}
      </ul>
      <button onClick={onRemove} className="mt-1 mb-1 text-xs text-muted hover:text-expense flex items-center gap-1"><Trash2 size={12} /> Remove {person.name}</button>
    </div>
  );
}

function AddPerson({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [start, setStart] = useState(0);
  const [side, setSide] = useState<'they' | 'me'>('they');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setName(''); setStart(0); setSide('they'); setError(null); } }, [open]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Write their name.'); return; }
    setSaving(true); setError(null);
    try {
      const opening = side === 'they' ? start : -start;
      await api.post('/accounts.php', { name: name.trim(), type: 'person', opening_balance: opening, color: '#946200' });
      onSaved();
    } catch (err) { setError(apiErrorMessage(err, 'Could not add the person.')); } finally { setSaving(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a person">
      <form onSubmit={save} className="space-y-3">
        <div>
          <label className="label" htmlFor="p-name">Name</label>
          <input id="p-name" className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ramesh bhai" />
        </div>
        <div>
          <label className="label">Already pending? (optional)</label>
          <div className="flex gap-1.5 mb-2">
            {(['they', 'me'] as const).map((k) => (
              <button key={k} type="button" onClick={() => setSide(k)} className={clsx('flex-1 rounded-lg border px-2 py-1.5 text-sm', side === k ? 'bg-brand text-white border-brand' : 'border-line')}>
                {k === 'they' ? 'They owe me' : 'I owe them'}
              </button>
            ))}
          </div>
          <AmountInput value={start ? String(start) : ''} onChange={(n) => setStart(Math.abs(n))} />
        </div>
        {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary flex-1" disabled={saving}>{saving ? 'Saving…' : 'Add'}</button>
        </div>
      </form>
    </Modal>
  );
}

function MoveForm({ move, accounts, defaultAccountId, onClose, onSaved }: {
  move: Move; accounts: Account[]; defaultAccountId?: number; onClose: () => void; onSaved: () => void;
}) {
  const { person, dir } = move;
  const mine = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);
  const cashFirst = mine.find((a) => a.type === 'cash')?.id;
  const [amount, setAmount] = useState(0);
  const [accountId, setAccountId] = useState<number | undefined>(defaultAccountId && mine.some((a) => a.id === defaultAccountId) ? defaultAccountId : cashFirst ?? mine[0]?.id);
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const bal = Number(person.current_balance);
  // "Settle up" fills in exactly what's pending in this direction.
  const settle = dir === 'got' && bal > 0 ? bal : dir === 'gave' && bal < 0 ? -bal : 0;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount) { setError('Enter the amount.'); return; }
    if (!accountId) { setError('Pick your account.'); return; }
    setSaving(true); setError(null);
    try {
      await api.post('/transactions.php', {
        type: 'transfer', amount,
        account_id: dir === 'gave' ? accountId : person.id,
        to_account_id: dir === 'gave' ? person.id : accountId,
        txn_date: `${date} 12:00:00`,
        description: note.trim() || (dir === 'gave' ? `Gave to ${person.name}` : `Got from ${person.name}`),
        tags: 'udhaar',
      });
      onSaved();
    } catch (err) { setError(apiErrorMessage(err, 'Could not save.')); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title={dir === 'gave' ? `You gave ${person.name}` : `You got from ${person.name}`}>
      <form onSubmit={save} className="space-y-3">
        <div>
          <label className="label">Amount</label>
          <AmountInput value={amount ? String(amount) : ''} onChange={(n) => setAmount(Math.abs(n))} autoFocus />
          {settle > 0 && (
            <button type="button" onClick={() => setAmount(settle)} className="mt-1.5 text-xs font-medium text-brand">Settle up: {formatMoney(settle)}</button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">{dir === 'gave' ? 'Paid from' : 'Received in'}</label>
            <select className="input" value={accountId} onChange={(e) => setAccountId(Number(e.target.value))}>
              {mine.map((a) => <option key={a.id} value={a.id}>{a.bank_group ? `${a.bank_group} · ${a.name}` : a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Date</label>
            <DateInput value={date} max={todayStr()} onChange={(v) => setDate(v || todayStr())} />
          </div>
        </div>
        <div>
          <label className="label">Note (optional)</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={dir === 'gave' ? 'e.g. for petrol' : 'e.g. returned by UPI'} />
        </div>
        <p className="text-xs text-muted">Moves money between your account and {person.name}. It isn't counted as spending or income.</p>
        {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary flex-1" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

function RemovePerson({ person, onClose, onDone }: { person: Person | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [person]);
  if (!person) return null;
  const bal = Number(person.current_balance);
  const go = async () => {
    setBusy(true);
    try { await api.delete('/accounts.php', { params: { id: person.id } }); onDone(); }
    catch (err) { setError(apiErrorMessage(err, 'Could not remove.')); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Remove ${person.name}?`}>
      <div className="space-y-3 text-sm">
        {bal !== 0 && <p className="text-expense">There's still {formatMoney(Math.abs(bal))} pending. Settle it first if you can.</p>}
        <p>If there are entries with {person.name}, they stay in your history and the person is hidden. Otherwise the person is deleted.</p>
        {error && <p className="text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-secondary flex-1" onClick={onClose}>Cancel</button>
          <button className="btn-primary flex-1 !bg-expense hover:!bg-expense/90" onClick={go} disabled={busy}>{busy ? 'Removing…' : 'Remove'}</button>
        </div>
      </div>
    </Modal>
  );
}

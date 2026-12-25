import { useEffect, useMemo, useState } from 'react';
import AccountOptions from '@/components/ui/AccountOptions';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { useBillStore, notificationsSupported, notifyPendingBills } from '@/store/billStore';
import { Account, Bill, BillFrequency } from '@/types';
import { formatMoney } from '@/lib/format';
import {
  FREQUENCY_LABEL, BILL_PRESETS, BillPreset, billStatus, dueLabel, formatDue, todayStr, downloadIcs, googleCalendarUrl, BillStatus,
} from '@/lib/bills';
import { guessCategoryId } from '@/lib/categoryGuess';
import Modal from '@/components/ui/Modal';
import { Plus, Bell, BellOff, CalendarPlus, CalendarDays, Check, SkipForward, Pencil, Trash2, Repeat } from 'lucide-react';
import clsx from 'clsx';

const STATUS_STYLE: Record<BillStatus, string> = {
  overdue: 'bg-expense/10 text-expense',
  today: 'bg-expense/10 text-expense',
  soon: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  upcoming: 'bg-ink/5 text-muted',
};

export default function Bills() {
  const { accounts, categories, refreshAll } = useAppStore();
  const { bills, loaded, refreshBills } = useBillStore();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Bill | undefined>();
  const [preset, setPreset] = useState<BillPreset | undefined>();
  const openNew = (p?: BillPreset) => { setEditing(undefined); setPreset(p); setFormOpen(true); };
  const [paying, setPaying] = useState<Bill | undefined>();
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    notificationsSupported() ? Notification.permission : 'unsupported'
  );

  useEffect(() => { refreshAll(); refreshBills(); }, [refreshAll, refreshBills]);

  const today = todayStr();
  const groups = useMemo(() => {
    const overdue: Bill[] = [], soon: Bill[] = [], upcoming: Bill[] = [];
    bills.forEach((b) => {
      const s = billStatus(b, today);
      (s === 'overdue' ? overdue : s === 'upcoming' ? upcoming : soon).push(b);
    });
    return { overdue, soon, upcoming };
  }, [bills, today]);

  const pending = [...groups.overdue, ...groups.soon];
  const pendingTotal = pending.reduce((s, b) => s + Number(b.amount), 0);
  const monthKey = today.slice(0, 7);
  const thisMonth = bills.filter((b) => b.next_due_date.slice(0, 7) <= monthKey);
  const thisMonthTotal = thisMonth.reduce((s, b) => s + Number(b.amount), 0);

  const enableNotifications = async () => {
    if (!notificationsSupported()) return;
    const p = await Notification.requestPermission();
    setPermission(p);
    if (p === 'granted') notifyPendingBills(bills);
  };

  const skip = async (b: Bill) => {
    if (!confirm(`Skip this ${b.name} payment without recording it?`)) return;
    try { await api.post('/bills.php?action=skip', { id: b.id }); refreshBills(); }
    catch (err) { alert(apiErrorMessage(err, 'Could not skip.')); }
  };
  const remove = async (b: Bill) => {
    if (!confirm(`Delete the bill "${b.name}"? Past payments stay in your transactions.`)) return;
    try { await api.delete('/bills.php', { params: { id: b.id } }); refreshBills(); }
    catch (err) { alert(apiErrorMessage(err, 'Could not delete.')); }
  };

  const renderSection = (title: string, list: Bill[]) => list.length > 0 && (
    <div className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{title} · {list.length}</h2>
      <div className="card !p-0 divide-y divide-line">
        {list.map((b) => {
          const s = billStatus(b, today);
          return (
            <div key={b.id} className="px-3 sm:px-4 py-3 sm:flex sm:items-center sm:gap-3">
              <div className="flex items-start gap-3 sm:flex-1 min-w-0">
                <div className="flex-1 min-w-0">
                  <p className="font-medium break-words">{b.name}</p>
                  <p className="text-xs text-muted flex flex-wrap items-center gap-x-2">
                    <span>{formatDue(b.next_due_date)}</span>
                    <span className="inline-flex items-center gap-1"><Repeat size={11} />{FREQUENCY_LABEL[b.frequency]}</span>
                    {b.account_name && <span>· {b.account_name}</span>}
                    {b.notes && <span>· {b.notes}</span>}
                  </p>
                </div>
                <span className="sm:hidden amount amount-expense font-medium whitespace-nowrap">{formatMoney(b.amount)}</span>
              </div>
              <div className="flex items-center gap-2 sm:gap-3 mt-2 sm:mt-0">
              <span className={clsx('text-xs font-medium px-2 py-1 rounded-full whitespace-nowrap', STATUS_STYLE[s])}>{dueLabel(b, today)}</span>
              <span className="hidden sm:inline amount amount-expense font-medium w-28 text-right">{formatMoney(b.amount)}</span>
              <div className="flex items-center gap-0.5 sm:gap-1 ml-auto sm:ml-0">
                <button onClick={() => setPaying(b)} className="btn-primary py-1.5 px-3 text-sm"><Check size={15} /> Paid</button>
                <button onClick={() => skip(b)} className="p-2 rounded-lg hover:bg-ink/5 text-muted" title="Skip this time"><SkipForward size={15} /></button>
                <a href={googleCalendarUrl(b)} target="_blank" rel="noreferrer" className="p-2 rounded-lg hover:bg-ink/5 text-muted" title="Add to Google Calendar"><CalendarPlus size={15} /></a>
                <button onClick={() => { setEditing(b); setPreset(undefined); setFormOpen(true); }} className="p-2 rounded-lg hover:bg-ink/5 text-muted" title="Edit"><Pencil size={15} /></button>
                <button onClick={() => remove(b)} className="p-2 rounded-lg hover:bg-expense/10 text-expense" title="Delete"><Trash2 size={15} /></button>
              </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-2.5 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold">Upcoming Bills</h1>
          <p className="text-xs sm:text-sm text-muted">Bills you pay regularly — get reminded before they're due.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {permission !== 'unsupported' && permission !== 'granted' && (
            <button onClick={enableNotifications} className="btn-secondary" disabled={permission === 'denied'}
              title={permission === 'denied' ? 'Notifications are blocked — allow them in your browser site settings' : ''}>
              {permission === 'denied' ? <BellOff size={16} /> : <Bell size={16} />}
              {permission === 'denied' ? 'Notifications blocked' : 'Turn on notifications'}
            </button>
          )}
          <button onClick={() => downloadIcs(bills)} className="btn-secondary" disabled={!bills.length}
            title="Download a calendar file with all bills and reminders (Google Calendar, phone calendar, Outlook)">
            <CalendarDays size={16} /> Add all to calendar
          </button>
          <button onClick={() => openNew()} className="btn-primary"><Plus size={16} /> Add bill</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <Stat label="Pending bills" value={String(pending.length)} accent={pending.length ? 'text-expense' : 'text-income'} />
        <Stat label="Pending amount" value={formatMoney(pendingTotal)} accent={pendingTotal ? 'text-expense' : 'text-muted'} />
        <Stat label="Overdue" value={String(groups.overdue.length)} accent={groups.overdue.length ? 'text-expense' : 'text-muted'} />
        <Stat label="Due this month" value={formatMoney(thisMonthTotal)} accent="text-ink" />
      </div>

      <p className="text-xs text-muted px-1 -mt-1">
        {permission === 'granted'
          ? '🔔 Reminders pop up on this device when a bill is close to its due date — while this app is open or in a background tab. For a reminder even when it is closed, use “Add all to calendar” (or the calendar icon on a bill).'
          : permission === 'denied'
            ? '🔕 Notifications are blocked for this site. Allow them in your browser’s site settings (tap the lock icon next to the address), or use “Add all to calendar” for reminders.'
            : '🔔 Turn on notifications to get a reminder on this device before each due date. For reminders even when the app is closed, use “Add all to calendar”.'}
      </p>

      {/* One tap to start the bills almost everyone has */}
      <div className="space-y-1.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted px-1">Quick add</h2>
        <div className="flex gap-1.5 overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0 sm:flex-wrap pb-1 [scrollbar-width:none]">
          {BILL_PRESETS.map((p) => (
            <button key={p.name} onClick={() => openNew(p)}
              className="shrink-0 flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-ink/5 active:scale-95 transition-transform">
              <span aria-hidden>{p.emoji}</span> {p.name}
            </button>
          ))}
        </div>
      </div>

      {loaded && bills.length === 0 && (
        <div className="card text-center py-10">
          <p className="font-medium">No bills yet</p>
          <p className="text-sm text-muted mt-1">Add your light bill, EMI, gas bill, rent… and you'll be reminded before each due date.</p>
          <button onClick={() => openNew()} className="btn-primary mt-4"><Plus size={16} /> Add your first bill</button>
        </div>
      )}

      {renderSection('Overdue', groups.overdue)}
      {renderSection('Due soon', groups.soon)}
      {renderSection('Upcoming', groups.upcoming)}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Bill' : 'Add Bill'}>
        <BillForm
          key={editing?.id ?? preset?.name ?? 'new'}
          existing={editing}
          preset={preset}
          accounts={accounts.filter((a) => !a.is_archived)}
          onCancel={() => setFormOpen(false)}
          onSaved={() => { setFormOpen(false); refreshBills(); }}
          guessCategory={(name) => guessCategoryId(categories, name, 'expense')}
        />
      </Modal>

      <Modal open={!!paying} onClose={() => setPaying(undefined)} title={`Mark "${paying?.name ?? ''}" as paid`}>
        {paying && (
          <PayForm
            bill={paying}
            accounts={accounts.filter((a) => !a.is_archived)}
            onCancel={() => setPaying(undefined)}
            onPaid={() => { setPaying(undefined); refreshBills(); refreshAll(); }}
          />
        )}
      </Modal>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="card py-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={clsx('amount text-xl font-semibold mt-1', accent)}>{value}</p>
    </div>
  );
}

function BillForm({ existing, preset, accounts, onSaved, onCancel, guessCategory }: {
  existing?: Bill;
  preset?: BillPreset;
  accounts: Account[];
  onSaved: () => void;
  onCancel: () => void;
  guessCategory: (name: string) => number | null;
}) {
  const [name, setName] = useState(existing?.name ?? preset?.name ?? '');
  const [amount, setAmount] = useState(existing ? String(Number(existing.amount)) : '');
  const [accountId, setAccountId] = useState(existing?.account_id ? String(existing.account_id) : accounts.length === 1 ? String(accounts[0].id) : '');
  const [due, setDue] = useState(existing?.next_due_date ?? todayStr());
  const [frequency, setFrequency] = useState<BillFrequency>(existing?.frequency ?? preset?.frequency ?? 'monthly');
  const [remind, setRemind] = useState(String(existing?.remind_days_before ?? preset?.remind ?? 3));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amt = Math.abs(parseFloat(amount));
    if (!name.trim()) return setError('Enter a bill name.');
    if (!amt) return setError('Enter the bill amount.');
    setSaving(true);
    const payload = {
      name: name.trim(),
      amount: amt,
      account_id: accountId ? Number(accountId) : null,
      category_id: existing?.category_id ?? guessCategory(name),
      next_due_date: due,
      frequency,
      remind_days_before: Number(remind),
      notes: notes.trim() || null,
    };
    try {
      if (existing) await api.put('/bills.php', { id: existing.id, ...payload });
      else await api.post('/bills.php', payload);
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save bill.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label">Bill name</label>
        <input className="input" placeholder="e.g. Light bill, EMI, Gas bill" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!preset} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div>
          <label className="label">Amount</label>
          <input className="input amount" inputMode="decimal" placeholder="5000" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        </div>
        <div>
          <label className="label">Pay from account</label>
          <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Choose later</option>
            <AccountOptions accounts={accounts} />
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div>
          <label className="label">{existing ? 'Next due date' : 'Due date'}</label>
          <input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} required />
        </div>
        <div>
          <label className="label">Repeat</label>
          <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as BillFrequency)}>
            {(Object.keys(FREQUENCY_LABEL) as BillFrequency[]).map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Remind me</label>
        <select className="input" value={remind} onChange={(e) => setRemind(e.target.value)}>
          <option value="0">On the due date</option>
          {[1, 2, 3, 5, 7, 10, 15].map((d) => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''} before</option>)}
        </select>
      </div>
      <div>
        <label className="label">Notes</label>
        <input className="input" placeholder="Optional (consumer no., loan a/c…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
      <div className="flex gap-2 pt-2">
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
        <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Saving…' : existing ? 'Save changes' : 'Add bill'}</button>
      </div>
    </form>
  );
}

function PayForm({ bill, accounts, onPaid, onCancel }: {
  bill: Bill;
  accounts: Account[];
  onPaid: () => void;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState(String(Number(bill.amount)));
  const [accountId, setAccountId] = useState(bill.account_id ? String(bill.account_id) : '');
  const [date, setDate] = useState(todayStr());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountId) return setError('Choose the account you paid from.');
    setSaving(true); setError(null);
    try {
      await api.post('/bills.php?action=pay', { id: bill.id, amount: parseFloat(amount), account_id: Number(accountId), paid_date: date });
      onPaid();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not record payment.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-muted">
        This adds a <span className="amount-expense font-medium">-{formatMoney(amount || 0)}</span> expense to your ledger
        {bill.frequency === 'once' ? ' and closes this bill.' : ' and moves the bill to its next due date.'}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div>
          <label className="label">Amount paid</label>
          <input className="input amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        </div>
        <div>
          <label className="label">Paid on</label>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label">Paid from</label>
        <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Select…</option>
          <AccountOptions accounts={accounts} />
        </select>
      </div>
      {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
      <div className="flex gap-2 pt-2">
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
        <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Saving…' : 'Mark as paid'}</button>
      </div>
    </form>
  );
}

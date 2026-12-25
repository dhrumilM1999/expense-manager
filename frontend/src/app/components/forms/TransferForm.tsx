import DateInput from '@/components/ui/DateInput';
import { useMemo, useState } from 'react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { Transaction } from '@/types';
import { formatMoney } from '@/lib/format';
import { todayStr } from '@/lib/bills';
import AccountOptions from '@/components/ui/AccountOptions';
import { ArrowDown } from 'lucide-react';

/** Add or edit a transfer between two of your own accounts (no effect on income / expense). */
export default function TransferForm({ existing, copyFrom, onSaved, onCancel }: {
  existing?: Transaction; copyFrom?: Transaction; onSaved: () => void; onCancel: () => void;
}) {
  const { accounts } = useAppStore();
  const active = useMemo(() => accounts.filter((a) => !a.is_archived || a.id === existing?.account_id || a.id === existing?.to_account_id), [accounts, existing]);
  const src = existing ?? copyFrom;
  const [fromId, setFromId] = useState(src?.account_id ? String(src.account_id) : '');
  const [toId, setToId] = useState(src?.to_account_id ? String(src.to_account_id) : '');
  const [amount, setAmount] = useState(src ? String(Number(src.amount)) : '');
  const [date, setDate] = useState(existing ? existing.txn_date.slice(0, 10) : todayStr());
  const [description, setDescription] = useState(src?.description ?? '');
  const [notes, setNotes] = useState(src?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amt = parseFloat(amount) || 0;
  const from = active.find((a) => String(a.id) === fromId);
  const to = active.find((a) => String(a.id) === toId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!from || !to) { setError('Pick both accounts.'); return; }
    if (from.id === to.id) { setError('Pick two different accounts.'); return; }
    if (amt <= 0) { setError('Enter an amount.'); return; }
    setSaving(true); setError(null);
    // Keep the original time of day when only other fields change.
    const time = existing && existing.txn_date.slice(0, 10) === date ? existing.txn_date.slice(11, 19) : '12:00:00';
    const payload = {
      type: 'transfer', amount: amt, account_id: from.id, to_account_id: to.id,
      txn_date: `${date} ${time}`, description: description.trim() || null, notes: notes.trim() || null,
    };
    try {
      if (existing) await api.put('/transactions.php', { id: existing.id, ...payload });
      else await api.post('/transactions.php', payload);
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the transfer.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Amount</label>
          <input className="input font-mono" inputMode="decimal" placeholder="500" autoFocus value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} required />
        </div>
        <div>
          <label className="label">Date</label>
          <DateInput value={date} onChange={setDate} required />
        </div>
      </div>
      <div>
        <label className="label">From</label>
        <select className="input" value={fromId} onChange={(e) => setFromId(e.target.value)} required>
          <option value="" disabled>Choose account</option>
          <AccountOptions accounts={active} showBalance />
        </select>
      </div>
      <div className="flex justify-center -my-1 text-muted"><ArrowDown size={16} /></div>
      <div>
        <label className="label">To</label>
        <select className="input" value={toId} onChange={(e) => setToId(e.target.value)} required>
          <option value="" disabled>Choose account</option>
          <AccountOptions accounts={active.filter((a) => String(a.id) !== fromId)} showBalance />
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Description</label>
          <input className="input" placeholder="e.g. WALLET" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label className="label">Notes</label>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      {from && to && amt > 0 && !existing && (
        <p className="text-xs text-muted">
          {from.name} {formatMoney(Number(from.current_balance))} → {formatMoney(Number(from.current_balance) - amt)} ·{' '}
          {to.name} {formatMoney(Number(to.current_balance))} → {formatMoney(Number(to.current_balance) + amt)}
        </p>
      )}
      {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
      <div className="flex gap-2 pt-1">
        <button type="button" className="btn-secondary flex-1" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary flex-1" disabled={saving}>{saving ? 'Saving…' : existing ? 'Save' : 'Add transfer'}</button>
      </div>
    </form>
  );
}

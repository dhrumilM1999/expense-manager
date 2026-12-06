import { useEffect, useMemo, useState } from 'react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { Account } from '@/types';
import { formatMoney } from '@/lib/format';
import { todayStr } from '@/lib/bills';
import Modal from '@/components/ui/Modal';
import AccountOptions from '@/components/ui/AccountOptions';
import clsx from 'clsx';

/**
 * One-tap "load money into UPI Lite": records a transfer from a bank pocket to the wallet account,
 * so the bank goes down, the wallet goes up, and nothing counts as an expense until it is spent
 * from the wallet. The last used amount / from / wallet are remembered.
 */

const PREFS_KEY = 'em_topup';
const PRESETS = [200, 500, 1000, 2000];

interface Prefs { walletId?: number; fromId?: number; amount?: number }
const loadPrefs = (): Prefs => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}'); } catch { return {}; } };
const savePrefs = (p: Prefs) => localStorage.setItem(PREFS_KEY, JSON.stringify(p));

/** The UPI Lite wallet: the remembered one, else an account named "…lite…", else the first UPI account. */
export function findWallet(accounts: Account[]): Account | undefined {
  const active = accounts.filter((a) => !a.is_archived);
  const id = loadPrefs().walletId;
  return active.find((a) => a.id === id)
    ?? active.find((a) => /lite/i.test(a.name))
    ?? active.find((a) => a.type === 'upi');
}

export const topupAmount = () => loadPrefs().amount ?? 500;
/** "₹500" — short label for the shortcut buttons. */
export const topupLabel = () => `₹${topupAmount().toLocaleString('en-IN')}`;

export default function WalletTopup({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone?: () => void }) {
  const { accounts, refreshAll } = useAppStore();
  const active = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);
  const [walletId, setWalletId] = useState('');
  const [fromId, setFromId] = useState('');
  const [amount, setAmount] = useState('500');
  const [date, setDate] = useState(todayStr());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const p = loadPrefs();
    const wallet = findWallet(active);
    setWalletId(wallet ? String(wallet.id) : '');
    const from = active.find((a) => a.id === p.fromId && a.id !== wallet?.id) ?? active.find((a) => a.id !== wallet?.id && a.type === 'bank');
    setFromId(from ? String(from.id) : '');
    // First time on this device: load from wherever the last top-up came from.
    if (!p.fromId && wallet) {
      api.get('/transactions.php', { params: { type: 'transfer', account_id: wallet.id, limit: 20 } })
        .then((res) => {
          const last = (res.data.transactions ?? []).find((t: { to_account_id: number | null }) => Number(t.to_account_id) === wallet.id);
          if (last && active.some((a) => a.id === Number(last.account_id))) setFromId(String(last.account_id));
        })
        .catch(() => { /* keep the default */ });
    }
    setAmount(String(p.amount ?? 500));
    setDate(todayStr());
    setError(null);
  }, [open, active]);

  const createWallet = async () => {
    setSaving(true); setError(null);
    try {
      const { data } = await api.post('/accounts.php', { name: 'UPI Lite', type: 'upi', opening_balance: 0, color: '#7A3FB3' });
      await refreshAll();
      setWalletId(String(data.id));
      savePrefs({ ...loadPrefs(), walletId: data.id });
    } catch (err) { setError(apiErrorMessage(err, 'Could not create the wallet.')); } finally { setSaving(false); }
  };

  const amt = parseFloat(amount) || 0;
  const wallet = active.find((a) => String(a.id) === walletId);
  const from = active.find((a) => String(a.id) === fromId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !from || amt <= 0) return;
    if (wallet.id === from.id) { setError('Pick a different account to load from.'); return; }
    setSaving(true); setError(null);
    try {
      await api.post('/transactions.php', {
        type: 'transfer', amount: amt, account_id: from.id, to_account_id: wallet.id,
        txn_date: `${date} 12:00:00`, description: 'WALLET', notes: 'UPILITE',
      });
      savePrefs({ walletId: wallet.id, fromId: from.id, amount: amt });
      await refreshAll();
      onDone?.();
      onClose();
    } catch (err) { setError(apiErrorMessage(err, 'Could not add money to the wallet.')); } finally { setSaving(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Load UPI Lite wallet">
      {active.length > 0 && !wallet ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted">You don't have a UPI Lite wallet account yet. Create one to track the money you load into GPay UPI Lite.</p>
          {error && <p className="text-expense">{error}</p>}
          <button className="btn-primary w-full" onClick={createWallet} disabled={saving}>{saving ? 'Creating…' : 'Create "UPI Lite" wallet'}</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="flex gap-1.5">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setAmount(String(p))}
                className={clsx('flex-1 rounded-lg py-1.5 text-sm font-medium', amt === p ? 'bg-brand text-white' : 'bg-ink/5')}>
                ₹{p}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Amount</label>
              <input className="input font-mono" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} required />
            </div>
            <div>
              <label className="label">Date</label>
              <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="label">From</label>
            <select className="input" value={fromId} onChange={(e) => setFromId(e.target.value)} required>
              <option value="" disabled>Choose account</option>
              <AccountOptions accounts={active.filter((a) => String(a.id) !== walletId)} showBalance />
            </select>
          </div>
          <div>
            <label className="label">Into wallet</label>
            <select className="input" value={walletId} onChange={(e) => setWalletId(e.target.value)} required>
              <AccountOptions accounts={active} showBalance />
            </select>
          </div>
          {wallet && from && amt > 0 && (
            <p className="text-xs text-muted">
              {from.name} {formatMoney(Number(from.current_balance))} → {formatMoney(Number(from.current_balance) - amt)} ·{' '}
              {wallet.name} {formatMoney(Number(wallet.current_balance))} → {formatMoney(Number(wallet.current_balance) + amt)}
            </p>
          )}
          {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
          <button type="submit" className="btn-primary w-full" disabled={saving || !wallet || !from || amt <= 0}>
            {saving ? 'Adding…' : `Add ${formatMoney(amt)} to ${wallet?.name ?? 'wallet'}`}
          </button>
        </form>
      )}
    </Modal>
  );
}

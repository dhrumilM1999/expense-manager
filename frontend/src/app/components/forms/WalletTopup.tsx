import DateInput from '@/components/ui/DateInput';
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
 * One-tap money moves between your own accounts, recorded as a transfer so the bank goes down,
 * the wallet goes up, and nothing counts as an expense until it is spent from the wallet:
 *  - 'upi'  — load the digital wallet (GPay UPI Lite)
 *  - 'cash' — withdraw cash (ATM / counter) into your real, physical wallet
 * The last used amount / from / wallet are remembered per kind.
 */

export type WalletKind = 'upi' | 'cash';

const META: Record<WalletKind, {
  prefsKey: string; presets: number[]; defaultAmount: number;
  title: string; walletWord: string; createName: string; createType: Account['type']; color: string;
  description: string; notes: string; intro: string; verb: string;
}> = {
  upi: {
    prefsKey: 'em_topup', presets: [200, 500, 1000, 2000], defaultAmount: 500,
    title: 'Load UPI Lite wallet', walletWord: 'UPI Lite', createName: 'UPI Lite', createType: 'upi', color: '#7A3FB3',
    description: 'WALLET', notes: 'UPILITE', verb: 'Add',
    intro: "You don't have a UPI Lite wallet account yet. Create one to track the money you load into GPay / PhonePe UPI Lite.",
  },
  cash: {
    prefsKey: 'em_cash', presets: [500, 1000, 2000, 5000], defaultAmount: 2000,
    title: 'Withdraw cash', walletWord: 'Cash wallet', createName: 'Cash Wallet', createType: 'cash', color: '#0B8457',
    description: 'ATM', notes: 'CASH', verb: 'Withdraw',
    intro: "You don't have a cash wallet yet. Create one to track the notes in your pocket — every ATM withdrawal adds to it, and cash spends come out of it.",
  },
};

interface Prefs { walletId?: number; fromId?: number; amount?: number }
const loadPrefs = (k: WalletKind): Prefs => { try { return JSON.parse(localStorage.getItem(META[k].prefsKey) ?? '{}'); } catch { return {}; } };
const savePrefs = (k: WalletKind, p: Prefs) => localStorage.setItem(META[k].prefsKey, JSON.stringify(p));

/** The wallet for a kind: the remembered one, else a good guess from the account names / types. */
export function findWallet(accounts: Account[], kind: WalletKind = 'upi'): Account | undefined {
  const active = accounts.filter((a) => !a.is_archived);
  const id = loadPrefs(kind).walletId;
  const remembered = active.find((a) => a.id === id);
  if (remembered) return remembered;
  if (kind === 'upi') return active.find((a) => /lite/i.test(a.name)) ?? active.find((a) => a.type === 'upi');
  // Cash: a cash-type account that isn't a pocket of a bank.
  return active.find((a) => a.type === 'cash' && !a.bank_group);
}

export const topupAmount = (kind: WalletKind = 'upi') => loadPrefs(kind).amount ?? META[kind].defaultAmount;
/** "₹500" — short label for the shortcut buttons. */
export const topupLabel = (kind: WalletKind = 'upi') => `₹${topupAmount(kind).toLocaleString('en-IN')}`;
/** Change the remembered default amount (Settings). */
export const setTopupAmount = (kind: WalletKind, amount: number) => savePrefs(kind, { ...loadPrefs(kind), amount });

export default function WalletTopup({ open, onClose, onDone, kind = 'upi' }: {
  open: boolean; onClose: () => void; onDone?: () => void; kind?: WalletKind;
}) {
  const m = META[kind];
  const { accounts, refreshAll } = useAppStore();
  const active = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);
  const [walletId, setWalletId] = useState('');
  const [fromId, setFromId] = useState('');
  const [amount, setAmount] = useState(String(m.defaultAmount));
  const [date, setDate] = useState(todayStr());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const p = loadPrefs(kind);
    const wallet = findWallet(active, kind);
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
    setAmount(String(p.amount ?? m.defaultAmount));
    setDate(todayStr());
    setError(null);
  }, [open, active, kind, m.defaultAmount]);

  const createWallet = async () => {
    setSaving(true); setError(null);
    try {
      const { data } = await api.post('/accounts.php', { name: m.createName, type: m.createType, opening_balance: 0, color: m.color });
      await refreshAll();
      setWalletId(String(data.id));
      savePrefs(kind, { ...loadPrefs(kind), walletId: data.id });
    } catch (err) { setError(apiErrorMessage(err, 'Could not create the wallet.')); } finally { setSaving(false); }
  };

  const amt = parseFloat(amount) || 0;
  const wallet = active.find((a) => String(a.id) === walletId);
  const from = active.find((a) => String(a.id) === fromId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !from || amt <= 0) return;
    if (wallet.id === from.id) { setError('Pick a different account to take the money from.'); return; }
    setSaving(true); setError(null);
    try {
      await api.post('/transactions.php', {
        type: 'transfer', amount: amt, account_id: from.id, to_account_id: wallet.id,
        txn_date: `${date} 12:00:00`, description: m.description, notes: m.notes,
      });
      savePrefs(kind, { walletId: wallet.id, fromId: from.id, amount: amt });
      await refreshAll();
      onDone?.();
      onClose();
    } catch (err) { setError(apiErrorMessage(err, 'Could not save.')); } finally { setSaving(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={m.title}>
      {active.length > 0 && !wallet ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted">{m.intro}</p>
          {error && <p className="text-expense">{error}</p>}
          <button className="btn-primary w-full" onClick={createWallet} disabled={saving}>{saving ? 'Creating…' : `Create "${m.createName}"`}</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="flex gap-1.5">
            {m.presets.map((p) => (
              <button key={p} type="button" onClick={() => setAmount(String(p))}
                className={clsx('flex-1 rounded-lg py-1.5 text-sm font-medium', amt === p ? 'bg-brand text-white' : 'bg-ink/5')}>
                ₹{p.toLocaleString('en-IN')}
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
              <DateInput value={date} onChange={setDate} required />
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
            <label className="label">Into {kind === 'cash' ? 'cash wallet' : 'wallet'}</label>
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
            {saving ? 'Saving…' : `${m.verb} ${formatMoney(amt)} to ${wallet?.name ?? m.walletWord}`}
          </button>
        </form>
      )}
    </Modal>
  );
}

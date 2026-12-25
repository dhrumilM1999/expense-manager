import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/appStore';
import { api, apiErrorMessage } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import SwipeToReveal from '@/components/ui/SwipeToReveal';
import AmountInput from '@/components/ui/AmountInput';
import { Plus, Pencil, Trash2, RotateCcw, ChevronDown, UserRound, Wallet, Landmark, CreditCard, Smartphone, QrCode, MoreHorizontal, Scale } from 'lucide-react';
import { bankGroupNames, groupAccounts, subName } from '@/lib/accountGroups';
import { todayStr } from '@/lib/bills';
import clsx from 'clsx';
import { Account, AccountType } from '@/types';
import { formatMoney } from '@/lib/format';

const TYPE_META: Record<AccountType, { label: string; icon: any }> = {
  cash: { label: 'Cash', icon: Wallet },
  bank: { label: 'Bank Account', icon: Landmark },
  credit_card: { label: 'Credit Card', icon: CreditCard },
  wallet: { label: 'Wallet', icon: Smartphone },
  upi: { label: 'UPI', icon: QrCode },
  other: { label: 'Other', icon: MoreHorizontal },
  person: { label: 'Person (udhaar)', icon: UserRound },
};
const COLORS = ['#3B5BA9', '#0B8457', '#B33A3A', '#946200', '#7A3FB3', '#0E7C86'];

export default function Accounts() {
  const { accounts, refreshAccounts } = useAppStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | undefined>();
  const [form, setForm] = useState({ name: '', type: 'bank' as AccountType, bank_group: '', exclude: false, opening_balance: '0', color: COLORS[0] });
  // "Correct balance": records the difference as one entry so the app matches the real balance (e.g. GPay UPI Lite).
  const [adjusting, setAdjusting] = useState<Account | undefined>();
  const [actual, setActual] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { refreshAccounts(); }, [refreshAccounts]);

  const openAdd = (group = '') => { setEditing(undefined); setError(null); setForm({ name: '', type: 'bank', bank_group: group, exclude: false, opening_balance: '0', color: COLORS[0] }); setModalOpen(true); };
  const openEdit = (a: Account) => { setEditing(a); setError(null); setForm({ name: a.name, type: a.type, bank_group: a.bank_group ?? '', exclude: !!Number(a.exclude_from_totals), opening_balance: String(a.opening_balance), color: a.color }); setModalOpen(true); };
  const openAdjust = (a: Account) => { setAdjusting(a); setActual(String(Number(a.current_balance))); setError(null); };

  const diff = adjusting ? Math.round(((parseFloat(actual) || 0) - Number(adjusting.current_balance)) * 100) / 100 : 0;
  const saveAdjust = async () => {
    if (!adjusting || diff === 0) { setAdjusting(undefined); return; }
    setSaving(true); setError(null);
    try {
      await api.post('/transactions.php', {
        type: diff > 0 ? 'income' : 'expense',
        amount: Math.abs(diff),
        account_id: adjusting.id,
        txn_date: `${todayStr()} 12:00:00`,
        description: 'Balance correction',
        notes: diff < 0 ? 'Spent, not entered' : 'Extra, not entered',
        tags: 'adjustment',
      });
      setAdjusting(undefined); refreshAccounts();
    } catch (err) { setError(apiErrorMessage(err, 'Could not correct the balance.')); } finally { setSaving(false); }
  };

  const save = async () => {
    if (!form.name.trim()) { setError('Account name is required.'); return; }
    setSaving(true); setError(null);
    try {
      if (editing) await api.put('/accounts.php', { id: editing.id, name: form.name, type: form.type, color: form.color, bank_group: form.bank_group.trim() || null, exclude_from_totals: form.exclude ? 1 : 0 });
      else await api.post('/accounts.php', { ...form, exclude_from_totals: form.exclude ? 1 : 0 });
      setModalOpen(false); refreshAccounts();
    } catch (err) { setError(apiErrorMessage(err, 'Could not save account.')); } finally { setSaving(false); }
  };

  // Delete: the server deletes an account nothing points to, and archives (hides) one that has
  // entries so past balances stay right. Ask it first so the dialog says exactly what will happen.
  const [removing, setRemoving] = useState<Account | undefined>();
  const [usage, setUsage] = useState<{ transactions: number; bills: number } | null>(null);
  const [archived, setArchived] = useState<Account[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const loadArchived = () => api.get('/accounts.php', { params: { archived: 1 } }).then((r) => setArchived(r.data.accounts ?? [])).catch(() => {});
  useEffect(() => { loadArchived(); }, []);

  const askRemove = async (a: Account) => {
    setRemoving(a); setUsage(null); setError(null);
    try { const r = await api.get('/accounts.php', { params: { usage: a.id } }); setUsage({ transactions: Number(r.data.transactions ?? 0), bills: Number(r.data.bills ?? 0) }); }
    catch (err) { setError(apiErrorMessage(err, 'Could not check this account.')); }
  };
  const remove = async () => {
    if (!removing) return;
    setSaving(true); setError(null);
    try {
      await api.delete('/accounts.php', { params: { id: removing.id } });
      setRemoving(undefined); setModalOpen(false); refreshAccounts(); loadArchived();
    } catch (err) { setError(apiErrorMessage(err, 'Could not delete the account.')); } finally { setSaving(false); }
  };
  const restore = async (a: Account) => {
    await api.put('/accounts.php', { id: a.id, is_archived: 0 });
    refreshAccounts(); loadArchived();
  };

  const totalBalance = accounts.reduce((s, a) => s + Number(a.current_balance), 0);

  return (
    <div className="space-y-2.5 sm:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-semibold">Accounts</h1>
          <p className="text-xs sm:text-sm text-muted">Total: <span className="amount text-ink font-medium whitespace-nowrap">{formatMoney(totalBalance)}</span></p>
        </div>
        <button onClick={() => openAdd()} className="btn-primary"><Plus size={16} /> <span className="sm:hidden">New</span><span className="hidden sm:inline">New Account</span></button>
      </div>

      {groupAccounts(accounts).map((e) => {
        if (e.kind === 'single') return null;
        const total = e.accounts.reduce((sum, a) => sum + Number(a.current_balance), 0);
        return (
          <section key={`g:${e.name}`} className="space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold"><Landmark size={15} className="text-muted" /> {e.name} bank <span className="font-normal text-muted">· {e.accounts.length} sub-accounts</span></h2>
              <span className={clsx('amount text-sm font-semibold', total < 0 ? 'text-expense' : 'text-income')}>{formatMoney(total)}</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
              {e.accounts.map((a) => <AccountCard key={a.id} a={a} name={subName(a)} onEdit={openEdit} onAdjust={openAdjust} onRemove={askRemove} />)}
              <button onClick={() => openAdd(e.name)} className="card border-dashed text-sm text-muted flex items-center justify-center gap-1.5 py-4 hover:text-ink">
                <Plus size={15} /> Add sub-account to {e.name}
              </button>
            </div>
          </section>
        );
      })}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
        {accounts.filter((a) => !a.bank_group).map((a) => (
          <AccountCard key={a.id} a={a} name={a.name} onEdit={openEdit} onAdjust={openAdjust} onRemove={askRemove} />
        ))}
        {accounts.length === 0 && <p className="text-sm text-muted col-span-full text-center py-10">No accounts yet — add cash, bank, or card accounts to get started.</p>}
      </div>

      {archived.length > 0 && (
        <section className="pt-2">
          <button onClick={() => setShowArchived((v) => !v)} className="flex items-center gap-1.5 text-sm text-muted hover:text-ink px-1">
            <ChevronDown size={15} className={clsx('transition-transform', showArchived && 'rotate-180')} />
            Archived accounts ({archived.length})
          </button>
          {showArchived && (
            <div className="mt-2 card divide-y divide-line p-0">
              {archived.map((a) => (
                <div key={a.id} className="flex items-center gap-2 px-3 py-2.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{a.bank_group ? `${a.bank_group} · ${subName(a)}` : a.name}</p>
                    <p className="text-xs text-muted">{TYPE_META[a.type].label} · <span className="amount">{formatMoney(a.current_balance)}</span></p>
                  </div>
                  <button onClick={() => restore(a)} className="btn-secondary text-xs px-2.5 py-1.5"><RotateCcw size={13} /> Restore</button>
                  <button onClick={() => askRemove(a)} className="p-2 rounded-lg text-muted hover:text-expense hover:bg-expense/10" title="Delete" aria-label={`Delete ${a.name}`}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <Modal open={!!removing} onClose={() => setRemoving(undefined)} title={`Delete ${removing?.name ?? 'account'}?`}>
        {removing && (
          <div className="space-y-3 text-sm">
            {!usage && !error && <p className="text-muted">Checking this account…</p>}
            {usage && usage.transactions === 0 && (
              <p>No entries use this account{usage.bills ? `. ${usage.bills} bill${usage.bills > 1 ? 's' : ''} will just lose ${usage.bills > 1 ? 'their' : 'its'} "paid from" account` : ''}. It will be <strong>deleted for good</strong>.</p>
            )}
            {usage && usage.transactions > 0 && (
              Number(removing.is_archived) ? (
                <p>This account still has <strong>{usage.transactions} entr{usage.transactions > 1 ? 'ies' : 'y'}</strong>, so it stays archived to keep your history and balances right. Delete or move those entries first if you want it gone completely.</p>
              ) : (
                <p>This account has <strong>{usage.transactions} entr{usage.transactions > 1 ? 'ies' : 'y'}</strong>. To keep your history and balances right it will be <strong>archived</strong>: hidden everywhere, with its entries kept. You can restore it any time from "Archived accounts".</p>
              )
            )}
            {error && <p className="text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex gap-2 pt-1">
              <button className="btn-secondary flex-1" onClick={() => setRemoving(undefined)}>Cancel</button>
              {usage && !(usage.transactions > 0 && Number(removing.is_archived)) && (
                <button className="btn-primary flex-1 !bg-expense hover:!bg-expense/90" onClick={remove} disabled={saving}>
                  {saving ? 'Working…' : usage.transactions > 0 ? 'Archive account' : 'Delete for good'}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!adjusting} onClose={() => setAdjusting(undefined)} title={`Correct balance · ${adjusting?.name ?? ''}`}>
        {adjusting && (
          <div className="space-y-3">
            <p className="text-sm text-muted">Type the real balance (for UPI Lite: open GPay → UPI Lite). The difference is saved as one entry dated today.</p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div><p className="label">In app now</p><p className="amount font-semibold">{formatMoney(adjusting.current_balance)}</p></div>
              <div>
                <label className="label">Real balance</label>
                <input className="input font-mono" inputMode="decimal" value={actual} autoFocus
                  onChange={(e) => setActual(e.target.value.replace(/[^0-9.-]/g, ''))} />
              </div>
            </div>
            {diff !== 0 && (
              <p className={clsx('text-sm', diff < 0 ? 'text-expense' : 'text-income')}>
                Will add <span className="amount font-semibold">{formatMoney(diff)}</span> as "Balance correction"{diff < 0 ? ' (spent, not entered)' : ''}.
              </p>
            )}
            {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex gap-2">
              <button className="btn-secondary flex-1" onClick={() => setAdjusting(undefined)}>Cancel</button>
              <button className="btn-primary flex-1" onClick={saveAdjust} disabled={saving || diff === 0}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Account' : 'New Account'}>
        <div className="space-y-4">
          <div>
            <label className="label">Name</label>
            <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. HDFC Savings" />
          </div>
          <div>
            <label className="label">Type</label>
            <select className="input" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as AccountType }))}>
              {Object.entries(TYPE_META).filter(([k]) => k !== 'person').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Bank (optional)</label>
            <input className="input" list="bank-groups" value={form.bank_group} placeholder="e.g. 2801 (optional)"
              onChange={(e) => setForm((f) => ({ ...f, bank_group: e.target.value }))} />
            <datalist id="bank-groups">{bankGroupNames(accounts).map((g) => <option key={g} value={g} />)}</datalist>
            <p className="text-[11px] text-muted mt-1">Accounts with the same bank are sub-accounts of one bank account; the bank total is shown on top.</p>
          </div>
          <label className="flex items-start gap-2.5 text-sm cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-brand" checked={form.exclude}
              onChange={(e) => setForm((f) => ({ ...f, exclude: e.target.checked }))} />
            <span>
              Don't count in income / expense
              <span className="block text-[11px] text-muted">For cashback, interest, dividends… The money still counts in the balance.</span>
            </span>
          </label>
          {!editing && (
            <div>
              <label className="label">Opening Balance</label>
              <AmountInput value={form.opening_balance} onChange={(n) => setForm((f) => ({ ...f, opening_balance: String(n) }))} />
            </div>
          )}
          <div>
            <label className="label">Color</label>
            <div className="flex gap-2 flex-wrap">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setForm((f) => ({ ...f, color: c }))}
                  className="w-8 h-8 rounded-full border-2"
                  style={{ background: c, borderColor: form.color === c ? '#12181B' : 'transparent' }} />
              ))}
            </div>
          </div>
          {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 pt-2">
            <button className="btn-secondary flex-1" onClick={() => setModalOpen(false)}>Cancel</button>
            <button className="btn-primary flex-1" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
          {editing && (
            <button type="button" onClick={() => { setModalOpen(false); askRemove(editing); }} className="w-full flex items-center justify-center gap-1.5 text-sm text-expense py-2 rounded-lg hover:bg-expense/10">
              <Trash2 size={15} /> Delete this account
            </button>
          )}
        </div>
      </Modal>
    </div>
  );
}

function AccountCard({ a, name, onEdit, onAdjust, onRemove }: {
  a: Account; name: string; onEdit: (a: Account) => void; onAdjust: (a: Account) => void; onRemove: (a: Account) => void;
}) {
  const Icon = TYPE_META[a.type].icon;
  return (
    <SwipeToReveal
      className="rounded-xl sm:rounded-2xl"
      actions={[
        { icon: <Scale size={16} />, label: 'Correct', onClick: () => onAdjust(a), className: 'bg-brand/10 text-brand' },
        { icon: <Pencil size={16} />, label: 'Edit', onClick: () => onEdit(a), className: 'bg-ink/5 text-ink' },
        { icon: <Trash2 size={16} />, label: 'Delete', onClick: () => onRemove(a), className: 'bg-expense text-white' },
      ]}
    >
      <div className="card group h-full">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0" style={{ background: a.color + '1A', color: a.color }}>
            <Icon size={17} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-medium truncate">{name}</p>
            <p className="text-xs text-muted truncate">{TYPE_META[a.type].label}{Number(a.exclude_from_totals) ? ' · not counted in income/expense' : ''}</p>
          </div>
          <p className={clsx('sm:hidden amount text-base font-semibold whitespace-nowrap', Number(a.current_balance) < 0 && 'text-expense')}>{formatMoney(a.current_balance)}</p>
          <div className="hidden md:group-hover:flex gap-0.5">
            <button onClick={() => onAdjust(a)} className="p-1.5 rounded-lg hover:bg-ink/5 text-muted" title="Correct balance"><Scale size={15} /></button>
            <button onClick={() => onEdit(a)} className="p-1.5 rounded-lg hover:bg-ink/5 text-muted" title="Edit"><Pencil size={15} /></button>
            <button onClick={() => onRemove(a)} className="p-1.5 rounded-lg hover:bg-expense/10 text-muted hover:text-expense" title="Delete"><Trash2 size={15} /></button>
          </div>
        </div>
        <p className={clsx('hidden sm:block amount text-2xl font-semibold mt-2 whitespace-nowrap', Number(a.current_balance) < 0 && 'text-expense')}>{formatMoney(a.current_balance)}</p>
      </div>
    </SwipeToReveal>
  );
}

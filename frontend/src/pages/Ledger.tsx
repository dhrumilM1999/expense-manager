import { useEffect, useMemo, useRef, useState } from 'react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { Transaction } from '@/types';
import { formatMoney } from '@/lib/format';
import { Pencil, Trash2, Plus, Zap } from 'lucide-react';
import SwipeToReveal from '@/components/ui/SwipeToReveal';
import { guessCategoryId } from '@/lib/categoryGuess';
import SummaryTable, { Totals } from '@/components/ui/SummaryTable';
import { useLocation } from 'react-router-dom';
import clsx from 'clsx';
import Modal from '@/components/ui/Modal';
import TransactionForm from '@/components/forms/TransactionForm';
import TransferForm from '@/components/forms/TransferForm';
import AccountOptions from '@/components/ui/AccountOptions';
import WalletTopup, { findWallet, topupLabel } from '@/components/forms/WalletTopup';
import { groupAccounts, groupFilter, idsForFilter, subName } from '@/lib/accountGroups';

/**
 * Sheet-style ledger: one flat table (Date · Account · Month · Description · Amount · Notes)
 * with a quick-entry row on top and "by account" / "by month" summaries, mirroring the
 * Google Sheet the data was imported from. Expenses show as negative amounts, income positive.
 */

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ddmmyyyy = (s: string) => `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}`;
const monthKey = (s: string) => s.slice(0, 7); // YYYY-MM
const monthLabel = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(2, 4);

/** Signed amount as the sheet shows it: income +, expense −, transfer 0 (it only moves money). */
const signed = (t: Transaction) => (t.type === 'income' ? 1 : t.type === 'expense' ? -1 : 0) * Number(t.amount);

const add = (m: Map<string, Totals>, k: string, v: number) => {
  const cur = m.get(k) ?? { inflow: 0, expense: 0 };
  if (v >= 0) cur.inflow += v; else cur.expense += v;
  m.set(k, cur);
};

export default function Ledger() {
  const { accounts, categories, refreshAll } = useAppStore();
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dashboard links can open the ledger pre-filtered to an account or month.
  const navState = useLocation().state as { accountId?: number; group?: string; month?: string } | null;
  // '' = all, '12' = one account, 'g:2801' = every sub-account of bank 2801
  const [accFilter, setAccFilter] = useState<string>(
    navState?.group ? groupFilter(navState.group) : navState?.accountId ? String(navState.accountId) : ''
  );
  const [monthFilter, setMonthFilter] = useState<string>(navState?.month ?? ''); // YYYY-MM
  const [search, setSearch] = useState('');

  // Quick-entry row
  const [date, setDate] = useState(todayStr());
  const [accountId, setAccountId] = useState<string>('');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const descRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState<Transaction | undefined>();
  const [topupOpen, setTopupOpen] = useState(false);

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);
  const accountEntries = useMemo(() => groupAccounts(activeAccounts), [activeAccounts]);
  const filterIds = useMemo(() => idsForFilter(accFilter, accounts), [accFilter, accounts]);
  const wallet = findWallet(accounts);
  // Entries in "don't count" accounts (e.g. Bonus) stay out of the month totals when viewing everything.
  const excludedIds = useMemo(() => new Set(accounts.filter((a) => Number(a.exclude_from_totals)).map((a) => a.id)), [accounts]);
  const counts = (t: Transaction) => !!filterIds || !excludedIds.has(Number(t.account_id));

  /**
   * Signed amount for the current view. A transfer only moves money, so it is 0 in the "All" view,
   * but −/+ when looking at the account (or bank) it leaves / enters — e.g. a UPI Lite top-up is
   * −500 under "2801 MD" and +500 under "UPI Lite".
   */
  const amountFor = (t: Transaction) => {
    if (t.type !== 'transfer' || !filterIds) return signed(t);
    const out = filterIds.has(Number(t.account_id)), into = filterIds.has(Number(t.to_account_id));
    return out === into ? 0 : (out ? -1 : 1) * Number(t.amount);
  };

  const load = () => {
    setLoading(true);
    // The API returns at most 500 per page — keep fetching until we have every entry.
    (async () => {
      const all: Transaction[] = [];
      for (let page = 1; page <= 50; page++) {
        const res = await api.get('/transactions.php', { params: { limit: 500, page } });
        const batch: Transaction[] = res.data.transactions ?? [];
        all.push(...batch);
        if (batch.length < 500 || all.length >= Number(res.data.total ?? 0)) break;
      }
      return all;
    })()
      .then((all) => { setTxns(all); setError(null); })
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => { refreshAll(); load(); }, [refreshAll]);
  useEffect(() => {
    if (!accountId && activeAccounts.length) setAccountId(String(activeAccounts[0].id));
  }, [activeAccounts, accountId]);

  // Like the sheet: "-500" is an expense, "500" is income.
  const onAmountChange = (v: string) => {
    const neg = v.trim().startsWith('-');
    const digits = v.replace(/[^0-9.]/g, '');
    setAmount((neg ? '-' : '') + digits);
  };
  const amountNum = parseFloat(amount) || 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim() || !amountNum || !accountId) return;
    const type = amountNum < 0 ? 'expense' : 'income';
    setSaving(true);
    try {
      await api.post('/transactions.php', {
        type,
        amount: Math.abs(amountNum),
        account_id: Number(accountId),
        category_id: guessCategoryId(categories, desc, type),
        txn_date: `${date} 12:00:00`,
        description: desc.trim(),
        notes: notes.trim() || null,
      });
      setDesc(''); setAmount(''); setNotes('');
      descRef.current?.focus();
      load(); refreshAll();
    } catch (err) {
      alert(apiErrorMessage(err, 'Could not add entry.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (t: Transaction) => {
    if (!confirm(`Delete "${t.description ?? ''}" (${formatMoney(signed(t))})?`)) return;
    try {
      await api.delete('/transactions.php', { params: { id: t.id } });
      load(); refreshAll();
    } catch (err) {
      alert(apiErrorMessage(err, 'Could not delete.'));
    }
  };

  const months = useMemo(
    () => Array.from(new Set(txns.map((t) => monthKey(t.txn_date)))).sort().reverse(),
    [txns]
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return txns.filter((t) =>
      (!filterIds || filterIds.has(Number(t.account_id)) || filterIds.has(Number(t.to_account_id))) &&
      (!monthFilter || monthKey(t.txn_date) === monthFilter) &&
      (!q || (t.description ?? '').toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q))
    );
  }, [txns, filterIds, monthFilter, search]);

  // Summaries over all entries (not the filtered view), like the sheet's side tables.
  const { byAccount, byMonth } = useMemo(() => {
    const byAccount = new Map<string, Totals>();
    const byMonth = new Map<string, Totals>();
    txns.forEach((t) => {
      // Transfers count on both accounts (out of one, into the other) so In Hand matches the balance,
      // but not in the month totals — moving money isn't spending it.
      if (t.type === 'transfer') {
        add(byAccount, t.account_name ?? '—', -Number(t.amount));
        add(byAccount, t.to_account_name ?? '—', Number(t.amount));
        return;
      }
      const v = signed(t);
      add(byAccount, t.account_name ?? '—', v);
      if (!excludedIds.has(Number(t.account_id))) add(byMonth, monthKey(t.txn_date), v);
    });
    return { byAccount, byMonth };
  }, [txns, excludedIds]);

  const filteredSum = rows.reduce((s, t) => s + (counts(t) ? amountFor(t) : 0), 0);

  // Rows grouped by month (rows are already newest-first), with each month's net for its header.
  const monthGroups = useMemo(() => {
    const out: { key: string; rows: Transaction[]; net: number }[] = [];
    rows.forEach((t) => {
      const k = monthKey(t.txn_date);
      if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, rows: [], net: 0 });
      const g = out[out.length - 1];
      g.rows.push(t); if (counts(t)) g.net += amountFor(t);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filterIds, excludedIds]);

  const amountClass = (t: Transaction) => {
    if (!counts(t)) return 'text-muted';
    const v = amountFor(t);
    return t.type === 'transfer' && v === 0 ? 'amount-transfer' : v < 0 ? 'amount-expense' : 'amount-income';
  };
  const amountText = (t: Transaction) => {
    const v = amountFor(t);
    return formatMoney(t.type === 'transfer' && v === 0 ? Number(t.amount) : v);
  };
  const accountText = (t: Transaction) => (t.type === 'transfer' ? `${t.account_name} → ${t.to_account_name}` : t.account_name);

  const chip = (active: boolean) => clsx(
    'shrink-0 px-2.5 py-1 rounded-full text-xs sm:text-sm font-medium transition-colors',
    active ? 'bg-brand text-white' : 'bg-ink/5 text-ink/80'
  );

  return (
    <div className="space-y-2 sm:space-y-5">
      <div className="flex items-center justify-between gap-2 px-1 sm:px-0">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-semibold">Ledger</h1>
          <p className="text-xs sm:text-sm text-muted">Type a row and press Enter. Minus amount = expense.</p>
        </div>
        <button onClick={() => setTopupOpen(true)} className="btn-secondary shrink-0 py-1.5 text-sm" title="Load money into UPI Lite">
          <Zap size={15} className="text-brand" /> +{topupLabel()} {wallet ? wallet.name : 'UPI Lite'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* ----- Main sheet ----- */}
        <div className="card !p-0 overflow-hidden min-w-0">
          {/* Quick entry */}
          <form onSubmit={submit} className="grid grid-cols-6 gap-1.5 p-2 sm:gap-2 sm:p-3 border-b border-line bg-ink/[0.02] 2xl:grid-cols-[140px_140px_1fr_160px_1fr_auto]">
            <input type="date" className="input col-span-3 min-w-0 !px-1.5 sm:!px-3 2xl:col-span-1" value={date} onChange={(e) => setDate(e.target.value)} required />
            <select className="input col-span-3 min-w-0 2xl:col-span-1" value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              <AccountOptions accounts={activeAccounts} />
            </select>
            <input ref={descRef} className="input col-span-6 2xl:col-span-1" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} required />
            <input
              className={clsx('input col-span-2 2xl:col-span-1 font-mono', amountNum < 0 ? 'amount-expense' : amountNum > 0 ? 'amount-income' : '')}
              inputMode="text"
              placeholder="-1000"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              required
            />
            <input className="input col-span-3 2xl:col-span-1" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="submit" className="btn-primary col-span-1 px-0 2xl:px-4" disabled={saving} aria-label="Add entry" title="Add entry">
              <Plus size={18} /><span className="hidden 2xl:inline">{saving ? 'Adding…' : 'Add'}</span>
            </button>
          </form>

          {/* Filters */}
          <div className="flex flex-col gap-1.5 p-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2 sm:p-3 border-b border-line">
            <div className="flex gap-1.5 overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0 [scrollbar-width:none] after:content-[''] after:shrink-0 after:w-0.5">
              <button onClick={() => setAccFilter('')} className={chip(!accFilter)}>All</button>
              {accountEntries.map((e) =>
                e.kind === 'single' ? (
                  <button key={e.account.id} onClick={() => setAccFilter(String(e.account.id))} className={chip(accFilter === String(e.account.id))}>{e.account.name}</button>
                ) : (
                  // A bank with sub-accounts: one chip for the whole bank, then its pockets.
                  <span key={`g:${e.name}`} className="shrink-0 flex items-center gap-1 rounded-full bg-ink/[0.04] p-0.5">
                    <button onClick={() => setAccFilter(groupFilter(e.name))} className={chip(accFilter === groupFilter(e.name))}>{e.name} · all</button>
                    {e.accounts.map((a) => (
                      <button key={a.id} onClick={() => setAccFilter(String(a.id))} className={chip(accFilter === String(a.id))}>{subName(a)}</button>
                    ))}
                  </span>
                )
              )}
            </div>
            <div className="flex gap-1.5 sm:ml-auto">
              <select className="input !w-auto py-1.5" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
                <option value="">All months</option>
                {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
              <input className="input flex-1 sm:!w-40 py-1.5" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {error && <p className="p-2 text-sm text-expense">{error}</p>}
          {loading && <p className="px-2 py-6 text-center text-sm text-muted">Loading…</p>}
          {!loading && rows.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">No entries.</p>}

          {/* Mobile: compact 2-line rows. Tap to edit, swipe left for edit/delete. */}
          {!loading && rows.length > 0 && (
            <div className="sm:hidden">
              {monthGroups.map((g) => (
                <div key={g.key}>
                  <MonthHeader label={monthLabel(g.key)} net={g.net} count={g.rows.length} />
                  <div className="divide-y divide-line">
                    {g.rows.map((t) => (
                      <SwipeToReveal key={t.id} actions={[
                        { icon: <Pencil size={16} />, label: 'Edit', onClick: () => setEditing(t), className: 'bg-ink/5 text-ink' },
                        { icon: <Trash2 size={16} />, label: 'Delete', onClick: () => remove(t), className: 'bg-expense text-white' },
                      ]}>
                        <div
                          className="flex items-center gap-2 px-2 py-1.5 bg-surface active:bg-ink/[0.03]"
                          onClick={() => setEditing(t)}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm leading-5 truncate">{t.description || '—'}</p>
                            <p className="text-[11px] leading-4 text-muted truncate">
                              <span className="font-mono">{ddmmyyyy(t.txn_date).slice(0, 5)}</span> · {accountText(t)}{t.notes ? ` · ${t.notes}` : ''}
                            </p>
                          </div>
                          <span className={clsx('amount text-sm whitespace-nowrap', amountClass(t))}>{amountText(t)}</span>
                        </div>
                      </SwipeToReveal>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between px-2 py-2 border-t-2 border-line text-sm font-semibold">
                <span>Total · {rows.length}</span>
                <span className={clsx('amount', filteredSum < 0 ? 'amount-expense' : 'amount-income')}>{formatMoney(filteredSum)}</span>
              </div>
            </div>
          )}

          {/* Desktop: sheet table */}
          {!loading && rows.length > 0 && (
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-ink/[0.03] text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Account</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium text-right">Amount</th>
                    <th className="px-3 py-2 font-medium">Notes</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                {monthGroups.map((g) => (
                  <tbody key={g.key}>
                    <tr><td colSpan={6} className="p-0"><MonthHeader label={monthLabel(g.key)} net={g.net} count={g.rows.length} /></td></tr>
                    {g.rows.map((t) => (
                      <tr key={t.id} className="group border-t border-line hover:bg-ink/[0.02]">
                        <td className="px-3 py-1.5 whitespace-nowrap font-mono text-xs">{ddmmyyyy(t.txn_date)}</td>
                        <td className="px-3 py-1.5 whitespace-nowrap">{accountText(t)}</td>
                        <td className="px-3 py-1.5">{t.description}</td>
                        <td className={clsx('px-3 py-1.5 text-right whitespace-nowrap font-mono', amountClass(t))}>{amountText(t)}</td>
                        <td className="px-3 py-1.5 text-muted">{t.notes}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap text-right">
                          <span className="opacity-50 group-hover:opacity-100">
                            <button onClick={() => setEditing(t)} className="p-1.5 rounded hover:bg-ink/5" title="Edit"><Pencil size={14} /></button>
                            <button onClick={() => remove(t)} className="p-1.5 rounded hover:bg-expense/10 text-expense" title="Delete"><Trash2 size={14} /></button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
                <tfoot>
                  <tr className="border-t-2 border-line font-semibold">
                    <td colSpan={3} className="px-3 py-2">Total ({rows.length} entries)</td>
                    <td className={clsx('px-3 py-2 text-right font-mono', filteredSum < 0 ? 'amount-expense' : 'amount-income')}>{formatMoney(filteredSum)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* ----- Side summaries ----- */}
        <div className="space-y-2 sm:space-y-5 min-w-0">
          <SummaryTable title="Account" rows={[...byAccount.entries()]} onPick={(name) => {
            const a = activeAccounts.find((x) => x.name === name);
            if (a) setAccFilter(String(a.id));
          }} />
          <SummaryTable
            title="Month"
            rows={[...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => [k, v] as [string, Totals])}
            label={monthLabel}
            onPick={(k) => setMonthFilter(k)}
          />
        </div>
      </div>

      <WalletTopup open={topupOpen} onClose={() => setTopupOpen(false)} onDone={load} />

      <Modal open={!!editing} onClose={() => setEditing(undefined)} title={editing?.type === 'transfer' ? 'Edit transfer' : 'Edit Entry'}>
        {editing && editing.type === 'transfer' && (
          <TransferForm existing={editing} onCancel={() => setEditing(undefined)}
            onSaved={() => { setEditing(undefined); load(); refreshAll(); }} />
        )}
        {editing && editing.type !== 'transfer' && (
          <TransactionForm
            existing={editing}
            defaultType={editing.type as 'income' | 'expense'}
            onCancel={() => setEditing(undefined)}
            onSaved={() => { setEditing(undefined); load(); refreshAll(); }}
          />
        )}
      </Modal>
    </div>
  );
}

/** Slim month divider (replaces the sheet's blank gap row) with the month's net amount. */
function MonthHeader({ label, net, count }: { label: string; net: number; count: number }) {
  return (
    <div className="flex items-center justify-between px-2 sm:px-3 py-1 bg-ink/[0.04] border-t border-line text-[11px] font-semibold uppercase tracking-wide text-muted">
      <span>{label} <span className="font-normal normal-case">· {count}</span></span>
      <span className={clsx('amount normal-case', net < 0 ? 'amount-expense' : 'amount-income')}>{formatMoney(net)}</span>
    </div>
  );
}

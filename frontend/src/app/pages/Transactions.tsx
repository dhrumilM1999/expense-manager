import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  Plus, Pencil, Trash2, Copy, ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, Search, Download,
  SlidersHorizontal, X, CheckSquare, Square, FolderInput,
} from 'lucide-react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { useFeatures, usePrefs } from '@/store/featureStore';
import { guessCategoryId } from '@/lib/categoryGuess';
import WalletShortcuts from '@/components/ui/WalletShortcuts';
import { useQuickAdd, TXN_CHANGED } from '@/components/forms/QuickAdd';
import { Transaction, TxnSummary } from '@/types';
import { formatMoney, formatMoneyShort } from '@/lib/format';
import { groupAccounts, groupFilter, idsForFilter, subName } from '@/lib/accountGroups';
import { QUICK_BILLS, QuickBillDef } from '@/lib/quickBills';
import Modal from '@/components/ui/Modal';
import SwipeToReveal from '@/components/ui/SwipeToReveal';
import QuickBills from '@/components/ui/QuickBills';
import AccountOptions from '@/components/ui/AccountOptions';
import TransactionForm from '@/components/forms/TransactionForm';
import TransferForm from '@/components/forms/TransferForm';

/**
 * Transactions (the old Ledger and Transactions pages, merged): a sheet-style quick-entry row,
 * totals for the current filters, filters by type / period / account (or a whole bank) / amount,
 * a list grouped by day, week or month, edit (transfers too), copy, delete, bulk move/delete,
 * and CSV export.
 */

const PAGE_SIZE = 50;
const TYPE_ICON = { income: ArrowUpCircle, expense: ArrowDownCircle, transfer: ArrowLeftRight };
const TYPE_BG = { income: 'bg-income/10', expense: 'bg-expense/10', transfer: 'bg-transfer/10' };
const TYPE_TEXT = { income: 'text-income', expense: 'text-expense', transfer: 'text-transfer' };

type Period = 'today' | 'yesterday' | 'this_week' | 'last_7' | 'this_month' | 'last_month' | 'last_3' | 'this_year' | 'all' | 'custom';
const PERIODS: { key: Period; label: string }[] = [
  { key: 'all', label: 'All time' }, { key: 'today', label: 'Today' }, { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This week' }, { key: 'last_7', label: 'Last 7 days' },
  { key: 'this_month', label: 'This month' }, { key: 'last_month', label: 'Last month' },
  { key: 'last_3', label: 'Last 3 months' }, { key: 'this_year', label: 'This year' }, { key: 'custom', label: 'Custom…' },
];

type GroupBy = 'day' | 'week' | 'month';
const GROUP_KEY = 'em_groupby';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function periodRange(p: Period, from: string, to: string): [string, string] {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  switch (p) {
    case 'today': return [ymd(now), ymd(now)];
    case 'yesterday': { const t = new Date(y, m, d - 1); return [ymd(t), ymd(t)]; }
    case 'this_week': return [ymd(weekStart(now)), ymd(now)];
    case 'last_7': return [ymd(new Date(y, m, d - 6)), ymd(now)];
    case 'this_month': return [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))];
    case 'last_month': return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))];
    case 'last_3': return [ymd(new Date(y, m - 2, 1)), ymd(new Date(y, m + 1, 0))];
    case 'this_year': return [`${y}-01-01`, `${y}-12-31`];
    case 'custom': return [from, to];
    default: return ['', ''];
  }
}

/** Monday of the week the date falls in (Indian weeks start on Monday). */
function weekStart(dt: Date) {
  const day = (dt.getDay() + 6) % 7; // Mon = 0
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - day);
}
const parseDay = (s: string) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const groupKeyOf = (s: string, by: GroupBy) =>
  by === 'month' ? s.slice(0, 7) : by === 'week' ? ymd(weekStart(parseDay(s))) : s.slice(0, 10);
function groupLabel(key: string, by: GroupBy) {
  if (by === 'day') return dayLabel(key);
  if (by === 'month') {
    const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }
  const a = parseDay(key), b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
  const f = (x: Date) => x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${f(a)} – ${f(b)}`;
}

const dayLabel = (s: string) => {
  const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return d.toLocaleDateString('en-IN', {
    weekday: 'short', day: '2-digit', month: 'short',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
};

interface Filters {
  type: '' | 'income' | 'expense' | 'transfer';
  account: string;           // '' | account id | 'g:<bank>'
  period: Period; from: string; to: string;
  search: string; category_id: string;
  amount_min: string; amount_max: string;
  sort: '' | 'oldest' | 'amount_desc' | 'amount_asc';
}
const EMPTY: Filters = { type: '', account: '', period: 'all', from: '', to: '', search: '', category_id: '', amount_min: '', amount_max: '', sort: '' };

type Editor =
  | { mode: 'add'; kind: 'income' | 'expense'; categoryId?: number; description?: string }
  | { mode: 'add-transfer' }
  | { mode: 'edit'; txn: Transaction }
  | { mode: 'copy'; txn: Transaction };

export default function Transactions() {
  const { accounts, categories, refreshAll, ensureCategory } = useAppStore();
  const features = useFeatures();
  const location = useLocation();
  const navigate = useNavigate();

  const navState = location.state as { openAdd?: 'income' | 'expense'; description?: string; billKey?: string; accountId?: number; group?: string; month?: string; period?: Period; type?: Filters['type'] } | null;
  const prefs = usePrefs();
  const [filters, setFilters] = useState<Filters>(() => {
    const f: Filters = {
      ...EMPTY,
      account: navState?.group ? groupFilter(navState.group) : navState?.accountId ? String(navState.accountId) : '',
    };
    // Opened from the dashboard's "Spent" card: today / this week / this month.
    if (navState?.period && PERIODS.some((x) => x.key === navState.period)) f.period = navState.period;
    if (navState?.type) f.type = navState.type;
    // Opened from a month row on the dashboard: show just that month.
    if (navState?.month && /^\d{4}-\d{2}$/.test(navState.month)) {
      const [yy, mm] = navState.month.split('-').map(Number);
      Object.assign(f, { period: 'custom', from: ymd(new Date(yy, mm - 1, 1)), to: ymd(new Date(yy, mm, 0)) });
    }
    return f;
  });
  const [groupBy, setGroupByState] = useState<GroupBy>(() => (localStorage.getItem(GROUP_KEY) as GroupBy) || 'day');
  const setGroupBy = (g: GroupBy) => { setGroupByState(g); localStorage.setItem(GROUP_KEY, g); };
  const [searchInput, setSearchInput] = useState('');
  const [showMore, setShowMore] = useState(false);

  const [txns, setTxns] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<TxnSummary>({ income: 0, expense: 0, transfer_in: 0, transfer_out: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editor, setEditor] = useState<Editor | null>(null);

  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [moveTo, setMoveTo] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const active = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);
  const filterIds = useMemo(() => idsForFilter(filters.account, accounts), [filters.account, accounts]);
  const excludedIds = useMemo(() => new Set(accounts.filter((a) => Number(a.exclude_from_totals)).map((a) => a.id)), [accounts]);

  useEffect(() => { refreshAll(); }, [refreshAll]);

  // Search waits until you stop typing.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.search === searchInput ? f : { ...f, search: searchInput })), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = useMemo(() => {
    const p: Record<string, string> = {};
    if (filters.type) p.type = filters.type;
    if (filters.search) p.search = filters.search;
    if (filters.category_id) p.category_id = filters.category_id;
    if (filters.amount_min) p.amount_min = filters.amount_min;
    if (filters.amount_max) p.amount_max = filters.amount_max;
    if (filters.sort) p.sort = filters.sort;
    const [from, to] = periodRange(filters.period, filters.from, filters.to);
    if (from) p.date_from = from;
    if (to) p.date_to = to;
    if (filterIds) p.account_ids = [...filterIds].join(',') || '0';
    return p;
  }, [filters, filterIds]);

  // Ignore late answers from an older filter.
  const reqId = useRef(0);
  const load = (nextPage = 1) => {
    const id = ++reqId.current;
    nextPage === 1 ? setLoading(true) : setLoadingMore(true);
    api.get('/transactions.php', { params: { ...params, page: nextPage, limit: PAGE_SIZE } })
      .then((res) => {
        if (id !== reqId.current) return;
        const batch: Transaction[] = res.data.transactions ?? [];
        setTxns((prev) => (nextPage === 1 ? batch : [...prev, ...batch]));
        setTotal(res.data.total ?? 0);
        if (res.data.summary) setSummary(res.data.summary);
        setPage(nextPage);
        setError(null);
      })
      .catch((err) => { if (id === reqId.current) setError(apiErrorMessage(err)); })
      .finally(() => { if (id === reqId.current) { setLoading(false); setLoadingMore(false); } });
  };
  useEffect(() => { load(1); setSelected(new Set()); /* eslint-disable-next-line */ }, [params]);

  const reload = () => { load(1); refreshAll(); };
  const openQuickAdd = useQuickAdd((s) => s.open);

  // A quick add (or its undo) from anywhere refreshes the list.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    const onChange = () => reloadRef.current();
    window.addEventListener(TXN_CHANGED, onChange);
    return () => window.removeEventListener(TXN_CHANGED, onChange);
  }, []);

  // Opened from the Dashboard's quick bills / add buttons.
  useEffect(() => {
    if (!navState?.openAdd) return;
    (async () => {
      const bill = navState.billKey ? QUICK_BILLS.find((b) => b.key === navState.billKey) : undefined;
      if (bill) {
        try {
          const categoryId = await ensureCategory(bill.categoryName, 'expense', bill.icon, bill.color);
          setEditor({ mode: 'add', kind: 'expense', categoryId, description: `${bill.label} Bill` });
        } catch (err) { alert(apiErrorMessage(err, `Could not open ${bill.label}.`)); }
      } else {
        setEditor({ mode: 'add', kind: navState.openAdd!, description: navState.description });
      }
    })();
    navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line
  }, []);

  const handleQuickBill = async (bill: QuickBillDef) => {
    try {
      const categoryId = await ensureCategory(bill.categoryName, 'expense', bill.icon, bill.color);
      setEditor({ mode: 'add', kind: 'expense', categoryId, description: `${bill.label} Bill` });
    } catch (err) { alert(apiErrorMessage(err, `Could not open ${bill.label}.`)); }
  };

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const activeFilterCount = [filters.type, filters.account, filters.period !== 'all' ? 'p' : '', filters.search,
    filters.category_id, filters.amount_min, filters.amount_max, filters.sort].filter(Boolean).length;
  const clearFilters = () => { setFilters(EMPTY); setSearchInput(''); };

  /** Amount as it affects the current view: a transfer is −/+ for the account it leaves/enters, 0 in "All". */
  const amountFor = (t: Transaction) => {
    if (t.type === 'income') return Number(t.amount);
    if (t.type === 'expense') return -Number(t.amount);
    if (!filterIds) return 0;
    const out = filterIds.has(Number(t.account_id)), into = filterIds.has(Number(t.to_account_id));
    return out === into ? 0 : (out ? -1 : 1) * Number(t.amount);
  };
  const counts = (t: Transaction) => !!filterIds || !excludedIds.has(Number(t.account_id));

  // Rows grouped by day / week / month, each with its money in and out for the header.
  const days = useMemo(() => {
    const out: { day: string; rows: Transaction[]; inflow: number; outflow: number }[] = [];
    if (filters.sort === 'amount_desc' || filters.sort === 'amount_asc') {
      return txns.length ? [{ day: '', rows: txns, inflow: 0, outflow: 0 }] : [];
    }
    txns.forEach((t) => {
      const k = groupKeyOf(t.txn_date, groupBy);
      if (!out.length || out[out.length - 1].day !== k) out.push({ day: k, rows: [], inflow: 0, outflow: 0 });
      const g = out[out.length - 1];
      g.rows.push(t);
      if (counts(t)) { const v = amountFor(t); if (v > 0) g.inflow += v; else g.outflow -= v; }
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txns, filterIds, excludedIds, filters.sort, groupBy]);

  const moneyIn = summary.income + summary.transfer_in;
  const moneyOut = summary.expense + summary.transfer_out;

  const remove = async (t: Transaction) => {
    if (!confirm(`Delete "${t.description || t.type}" (${formatMoney(t.amount)})? The account balance will be adjusted.`)) return;
    try { await api.delete('/transactions.php', { params: { id: t.id } }); reload(); }
    catch (err) { alert(apiErrorMessage(err, 'Could not delete.')); }
  };

  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allLoadedSelected = txns.length > 0 && txns.every((t) => selected.has(t.id));
  const exitSelect = () => { setSelecting(false); setSelected(new Set()); setMoveTo(''); };

  const bulk = async (op: 'delete' | 'move') => {
    const ids = [...selected];
    if (!ids.length) return;
    if (op === 'delete' && !confirm(`Delete ${ids.length} entr${ids.length === 1 ? 'y' : 'ies'}? Balances will be adjusted. This can't be undone.`)) return;
    if (op === 'move' && !moveTo) return;
    setBulkBusy(true);
    try {
      const { data } = await api.post('/transactions.php?action=bulk', { ids, op, account_id: op === 'move' ? Number(moveTo) : undefined });
      if (data.skipped) alert(`${data.done} moved. ${data.skipped} skipped (transfers, or already in that account) — edit transfers one by one.`);
      exitSelect(); reload();
    } catch (err) {
      alert(apiErrorMessage(err, 'Could not update the selected entries.'));
    } finally { setBulkBusy(false); }
  };

  const exportCsv = async () => {
    try {
      const all: Transaction[] = [];
      for (let p = 1; p <= 50; p++) {
        const res = await api.get('/transactions.php', { params: { ...params, page: p, limit: 500 } });
        const batch: Transaction[] = res.data.transactions ?? [];
        all.push(...batch);
        if (batch.length < 500) break;
      }
      const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const lines = [['Date', 'Type', 'Account', 'To account', 'Description', 'Amount', 'Notes', 'Tags'].join(',')];
      all.forEach((t) => lines.push([
        t.txn_date.slice(0, 10), t.type, t.account_name, t.to_account_name ?? '', t.description ?? '',
        t.type === 'expense' ? -Number(t.amount) : Number(t.amount), t.notes ?? '', t.tags ?? '',
      ].map(esc).join(',')));
      const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `transactions-${ymd(new Date())}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) { alert(apiErrorMessage(err, 'Could not export.')); }
  };

  const chip = (on: boolean) => clsx('shrink-0 px-2.5 py-1 rounded-full text-xs sm:text-sm font-medium transition-colors', on ? 'bg-brand text-white' : 'bg-ink/5 text-ink/80');
  // New entries go to the filtered account, else the one chosen in Settings.
  const defaultAccountId = filterIds && filterIds.size === 1 ? [...filterIds][0]
    : prefs.defaultAccountId && active.some((a) => String(a.id) === prefs.defaultAccountId) ? Number(prefs.defaultAccountId) : undefined;

  return (
    <div className={clsx('space-y-2 sm:space-y-4', selecting && 'pb-16')}>
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2 px-1 sm:px-0">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-semibold">Transactions</h1>
          <p className="text-xs sm:text-sm text-muted">{total} entr{total === 1 ? 'y' : 'ies'}{activeFilterCount ? ' match your filters' : ''}</p>
        </div>
        <div className="grid grid-cols-2 min-[390px]:flex gap-1.5 w-full sm:w-auto [&>button]:min-w-0">
          <button onClick={() => openQuickAdd('expense')} className="btn-primary flex-1 sm:flex-none px-2 sm:px-4"><Plus size={16} /> Add</button>
          <button onClick={() => setEditor({ mode: 'add-transfer' })} className="btn-secondary flex-1 sm:flex-none px-2 sm:px-4"><ArrowLeftRight size={15} /> Transfer</button>
          <WalletShortcuts onDone={reload} />
        </div>
      </div>

      {features.categories && features.quickButtons && (
        <div className="space-y-2">
          <QuickBills bills={QUICK_BILLS.filter((b) => b.group === 'daily')} onSelect={handleQuickBill} />
          <QuickBills bills={QUICK_BILLS.filter((b) => b.group === 'bill')} onSelect={handleQuickBill} />
        </div>
      )}

      {/* Totals for the current filters */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
        {[
          { label: 'In', value: moneyIn, cls: 'text-income' },
          { label: 'Out', value: -moneyOut, cls: 'text-expense' },
          { label: 'Net', value: moneyIn - moneyOut, cls: moneyIn - moneyOut < 0 ? 'text-expense' : 'text-income' },
        ].map((s) => (
          <div key={s.label} className="card min-w-0 px-2 py-2 sm:px-4 sm:py-3">
            <p className="text-[11px] sm:text-xs text-muted">{s.label}{filterIds && s.label !== 'Net' ? ' (incl. transfers)' : ''}</p>
            <p className={clsx('amount text-[clamp(11px,3.4vw,13px)] sm:text-lg font-semibold truncate', s.cls)} title={formatMoney(s.value)}>
              <span className="sm:hidden">{formatMoneyShort(s.value)}</span>
              <span className="hidden sm:inline">{formatMoney(s.value)}</span>
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card !p-0 min-w-0">
        {features.quickEntry && <QuickEntry defaultAccountId={defaultAccountId} onAdded={reload} />}
        <div className="flex flex-col gap-1.5 p-2 sm:p-3">
          <div className="flex gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input !pl-8 !pr-7 py-1.5" placeholder="Search…" value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)} />
              {searchInput && (
                <button onClick={() => setSearchInput('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted" aria-label="Clear search"><X size={15} /></button>
              )}
            </div>
            <select className="input !w-auto max-w-[42%] py-1.5" value={filters.period} onChange={(e) => set({ period: e.target.value as Period })}>
              {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            <button onClick={() => setShowMore((v) => !v)} className={clsx('btn-secondary px-2.5 py-1.5', showMore && 'bg-brand/10 text-brand')} title="More filters">
              <SlidersHorizontal size={15} />
            </button>
          </div>

          {filters.period === 'custom' && (
            <div className="grid grid-cols-2 gap-1.5">
              <input type="date" className="input py-1.5" value={filters.from} onChange={(e) => set({ from: e.target.value })} aria-label="From date" />
              <input type="date" className="input py-1.5" value={filters.to} onChange={(e) => set({ to: e.target.value })} aria-label="To date" />
            </div>
          )}

          <div className="flex gap-1.5 overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0 [scrollbar-width:none] after:content-[''] after:shrink-0 after:w-0.5">
            {([['', 'All'], ['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']] as const).map(([k, l]) => (
              <button key={k} onClick={() => set({ type: k })} className={chip(filters.type === k)}>{l}</button>
            ))}
            <span className="shrink-0 w-px bg-line mx-0.5" />
            <button onClick={() => set({ account: '' })} className={chip(!filters.account)}>All accounts</button>
            {groupAccounts(active).map((e) =>
              e.kind === 'single' ? (
                <button key={e.account.id} onClick={() => set({ account: String(e.account.id) })} className={chip(filters.account === String(e.account.id))}>{e.account.name}</button>
              ) : (
                <span key={`g:${e.name}`} className="shrink-0 flex items-center gap-1 rounded-full bg-ink/[0.04] p-0.5">
                  <button onClick={() => set({ account: groupFilter(e.name) })} className={chip(filters.account === groupFilter(e.name))}>{e.name} · all</button>
                  {e.accounts.map((a) => (
                    <button key={a.id} onClick={() => set({ account: String(a.id) })} className={chip(filters.account === String(a.id))}>{subName(a)}</button>
                  ))}
                </span>
              ),
            )}
          </div>

          {showMore && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <input className="input py-1.5 font-mono" inputMode="decimal" placeholder="Min ₹" value={filters.amount_min}
                onChange={(e) => set({ amount_min: e.target.value.replace(/[^0-9.]/g, '') })} />
              <input className="input py-1.5 font-mono" inputMode="decimal" placeholder="Max ₹" value={filters.amount_max}
                onChange={(e) => set({ amount_max: e.target.value.replace(/[^0-9.]/g, '') })} />
              <select className="input py-1.5" value={filters.sort} onChange={(e) => set({ sort: e.target.value as Filters['sort'] })}>
                <option value="">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="amount_desc">Biggest amount</option>
                <option value="amount_asc">Smallest amount</option>
              </select>
              {features.categories ? (
                <select className="input py-1.5" value={filters.category_id} onChange={(e) => set({ category_id: e.target.value })}>
                  <option value="">All categories</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.type})</option>)}
                </select>
              ) : <span className="hidden sm:block" />}
            </div>
          )}

          <div className="flex items-center gap-2 text-xs">
            {/* Daily / weekly / monthly hisab: how the list is grouped */}
            <div className="inline-flex rounded-lg bg-ink/5 p-0.5" role="group" aria-label="Group entries by">
              {(['day', 'week', 'month'] as GroupBy[]).map((g) => (
                <button key={g} onClick={() => setGroupBy(g)} aria-pressed={groupBy === g}
                  className={clsx('px-2 py-1 rounded-md font-medium capitalize', groupBy === g ? 'bg-surface shadow-softer text-ink' : 'text-muted')}>
                  {g}
                </button>
              ))}
            </div>
            {activeFilterCount > 0 && (
              <button onClick={clearFilters} className="text-brand font-medium hover:underline">Clear {activeFilterCount}</button>
            )}
            <span className="ml-auto flex items-center gap-3">
              {txns.length > 0 && (
                <button onClick={exportCsv} className="flex items-center gap-1 text-muted hover:text-ink font-medium" title="Download these entries as CSV">
                  <Download size={14} /> CSV
                </button>
              )}
              {txns.length > 0 && (
                <button onClick={() => (selecting ? exitSelect() : setSelecting(true))} className="flex items-center gap-1 text-muted hover:text-ink font-medium">
                  {selecting ? <><X size={14} /> Cancel</> : <><CheckSquare size={14} /> Select</>}
                </button>
              )}
            </span>
          </div>
        </div>

        {/* List */}
        <div className="border-t border-line">
          {loading ? (
            <p className="px-2 py-8 text-center text-sm text-muted">Loading…</p>
          ) : error ? (
            <p className="px-2 py-8 text-center text-sm text-expense">{error}</p>
          ) : txns.length === 0 ? (
            <div className="px-2 py-10 text-center text-sm text-muted space-y-2">
              <p>{activeFilterCount ? 'Nothing matches these filters.' : 'No transactions yet.'}</p>
              {activeFilterCount > 0 && <button onClick={clearFilters} className="text-brand font-medium hover:underline">Clear filters</button>}
            </div>
          ) : (
            <>
              {selecting && (
                <button onClick={() => setSelected(allLoadedSelected ? new Set() : new Set(txns.map((t) => t.id)))}
                  className="w-full flex items-center gap-2 px-2 sm:px-4 py-1.5 text-xs font-medium text-muted bg-ink/[0.02] border-b border-line">
                  {allLoadedSelected ? <CheckSquare size={15} className="text-brand" /> : <Square size={15} />}
                  {allLoadedSelected ? 'Unselect all' : `Select all ${txns.length} shown`}
                </button>
              )}
              {days.map((g) => (
                <div key={g.day || 'sorted'}>
                  {g.day && (
                    <div className="sticky top-0 z-[1] flex items-center justify-between gap-2 px-2 sm:px-4 py-1 bg-surface/95 backdrop-blur border-b border-line text-[11px] font-semibold uppercase tracking-wide text-muted">
                      <span className="truncate">{groupLabel(g.day, groupBy)} <span className="font-normal normal-case">· {g.rows.length}</span></span>
                      <span className="amount normal-case flex gap-2 whitespace-nowrap">
                        {g.inflow > 0 && <span className="amount-income">+{formatMoney(g.inflow)}</span>}
                        {g.outflow > 0 && <span className="amount-expense">−{formatMoney(g.outflow)}</span>}
                      </span>
                    </div>
                  )}
                  <div className="divide-y divide-line">
                    {g.rows.map((t) => (
                      <Row
                        key={t.id} t={t} amount={amountFor(t)} counted={counts(t)}
                        showDate={!g.day} selecting={selecting} selected={selected.has(t.id)}
                        onToggle={() => toggle(t.id)}
                        onEdit={() => setEditor({ mode: 'edit', txn: t })}
                        onCopy={() => setEditor({ mode: 'copy', txn: t })}
                        onDelete={() => remove(t)}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {txns.length < total && (
                <div className="p-2 border-t border-line">
                  <button className="btn-secondary w-full py-1.5" onClick={() => load(page + 1)} disabled={loadingMore}>
                    {loadingMore ? 'Loading…' : `Show more (${total - txns.length} left)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bulk actions — the spacer keeps the last rows reachable above the floating bar */}
      {selecting && <div className="h-24 sm:h-16" aria-hidden />}
      {selecting && (
        <div className="fixed inset-x-2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-4 lg:left-[calc(16rem+1rem)] lg:right-4 z-30">
          <div className="card !p-2 shadow-lg grid grid-cols-[1fr_auto] sm:flex sm:items-center gap-1.5">
            <span className="text-sm font-medium px-1 self-center">{selected.size} selected</span>
            <button className="btn-secondary py-1.5 text-expense sm:order-last" onClick={() => bulk('delete')} disabled={!selected.size || bulkBusy}>
              <Trash2 size={15} /> Delete
            </button>
            <select className="input min-w-0 sm:!w-auto sm:flex-1 py-1.5" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} disabled={!selected.size}>
              <option value="">Move to account…</option>
              <AccountOptions accounts={active} />
            </select>
            <button className="btn-secondary py-1.5" onClick={() => bulk('move')} disabled={!selected.size || !moveTo || bulkBusy}>
              <FolderInput size={15} /> Move
            </button>
          </div>
        </div>
      )}

      <Modal
        open={!!editor}
        onClose={() => setEditor(null)}
        title={
          !editor ? '' :
          editor.mode === 'add-transfer' ? 'New transfer' :
          editor.mode === 'edit' ? (editor.txn.type === 'transfer' ? 'Edit transfer' : 'Edit entry') :
          editor.mode === 'copy' ? 'Copy entry' : 'New entry'
        }
      >
        {editor && (() => {
          const done = () => { setEditor(null); reload(); };
          const cancel = () => setEditor(null);
          if (editor.mode === 'add-transfer') return <TransferForm onSaved={done} onCancel={cancel} />;
          if ((editor.mode === 'edit' || editor.mode === 'copy') && editor.txn.type === 'transfer') {
            return editor.mode === 'edit'
              ? <TransferForm existing={editor.txn} onSaved={done} onCancel={cancel} />
              : <TransferForm copyFrom={editor.txn} onSaved={done} onCancel={cancel} />;
          }
          if (editor.mode === 'edit') return <TransactionForm existing={editor.txn} onSaved={done} onCancel={cancel} />;
          if (editor.mode === 'copy') return <TransactionForm copyFrom={editor.txn} onSaved={done} onCancel={cancel} />;
          return (
            <TransactionForm
              defaultType={editor.kind} defaultAccountId={defaultAccountId}
              initialCategoryId={editor.categoryId} initialDescription={editor.description}
              onSaved={done} onCancel={cancel}
            />
          );
        })()}
      </Modal>
    </div>
  );
}

function Row({ t, amount, counted, showDate, selecting, selected, onToggle, onEdit, onCopy, onDelete }: {
  t: Transaction; amount: number; counted: boolean; showDate: boolean; selecting: boolean; selected: boolean;
  onToggle: () => void; onEdit: () => void; onCopy: () => void; onDelete: () => void;
}) {
  const Icon = TYPE_ICON[t.type];
  const neutral = t.type === 'transfer' && amount === 0;
  const amountCls = !counted ? 'text-muted' : neutral ? 'amount-transfer' : amount < 0 ? 'amount-expense' : 'amount-income';
  const title = t.description || t.category_name || (t.type === 'transfer' ? 'Transfer' : t.type);
  const sub = [
    showDate ? t.txn_date.slice(0, 10).split('-').reverse().join('-') : '',
    t.type === 'transfer' ? `${t.account_name} → ${t.to_account_name}` : t.account_name,
    t.notes ?? '',
    !counted ? 'not counted' : '',
  ].filter(Boolean).join(' · ');

  const body = (
    <div
      className={clsx('flex items-center gap-2 sm:gap-3 px-2 sm:px-4 py-1.5 sm:py-2 bg-surface group cursor-pointer active:bg-ink/[0.03] sm:hover:bg-ink/[0.02]', selected && '!bg-brand/[0.06]')}
      onClick={selecting ? onToggle : onEdit}
    >
      {selecting && (selected ? <CheckSquare size={17} className="text-brand shrink-0" /> : <Square size={17} className="text-muted shrink-0" />)}
      <div className={clsx('w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0', TYPE_BG[t.type])}>
        <Icon size={15} className={TYPE_TEXT[t.type]} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm leading-5 truncate">{title}</p>
        <p className="text-[11px] leading-4 text-muted truncate">{sub}{t.tags ? ` · #${t.tags.split(',').map((x) => x.trim()).join(' #')}` : ''}</p>
      </div>
      <span className={clsx('amount text-sm whitespace-nowrap', amountCls)}>{formatMoney(neutral ? Number(t.amount) : amount)}</span>
      {!selecting && (
        <div className="hidden md:flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
          <button onClick={onEdit} className="p-1.5 rounded hover:bg-ink/5 text-muted" title="Edit"><Pencil size={14} /></button>
          <button onClick={onCopy} className="p-1.5 rounded hover:bg-ink/5 text-muted" title="Copy as new"><Copy size={14} /></button>
          <button onClick={onDelete} className="p-1.5 rounded hover:bg-expense/10 text-expense" title="Delete"><Trash2 size={14} /></button>
        </div>
      )}
    </div>
  );

  if (selecting) return body;
  return (
    <SwipeToReveal actions={[
      { icon: <Copy size={16} />, label: 'Copy', onClick: onCopy, className: 'bg-ink/5 text-ink' },
      { icon: <Pencil size={16} />, label: 'Edit', onClick: onEdit, className: 'bg-brand/10 text-brand' },
      { icon: <Trash2 size={16} />, label: 'Delete', onClick: onDelete, className: 'bg-expense text-white' },
    ]}>
      {body}
    </SwipeToReveal>
  );
}

/**
 * Sheet-style quick entry (from the old Ledger page): type a description and an amount, press Enter.
 * A minus amount is an expense, a plain amount is income. Switch it off in Settings → Shortcuts.
 */
function QuickEntry({ defaultAccountId, onAdded }: { defaultAccountId?: number; onAdded: () => void }) {
  const { accounts, categories } = useAppStore();
  const active = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);
  const [date, setDate] = useState(ymd(new Date()));
  const [accountId, setAccountId] = useState('');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const descRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const want = defaultAccountId && active.some((a) => a.id === defaultAccountId) ? String(defaultAccountId) : '';
    if (want) setAccountId(want);
    else if (!accountId && active.length) setAccountId(String(active[0].id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultAccountId, active]);

  const amountNum = parseFloat(amount) || 0;
  const onAmount = (v: string) => {
    const neg = v.trim().startsWith('-');
    setAmount((neg ? '-' : '') + v.replace(/[^0-9.]/g, ''));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim() || !amountNum || !accountId) return;
    const type = amountNum < 0 ? 'expense' : 'income';
    setSaving(true);
    try {
      // Keep entries in the order they were typed: today's entries get the current time.
      const now = new Date();
      const time = date === ymd(now) ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}` : '12:00:00';
      await api.post('/transactions.php', {
        type, amount: Math.abs(amountNum), account_id: Number(accountId),
        category_id: guessCategoryId(categories, desc, type),
        txn_date: `${date} ${time}`, description: desc.trim(),
      });
      setDesc(''); setAmount('');
      descRef.current?.focus();
      onAdded();
    } catch (err) {
      alert(apiErrorMessage(err, 'Could not add entry.'));
    } finally { setSaving(false); }
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-6 sm:grid-cols-[140px_150px_minmax(0,1fr)_130px_auto] gap-1.5 p-2 sm:p-3 border-b border-line bg-ink/[0.02]" aria-label="Quick entry">
      <input type="date" className="input col-span-3 sm:col-span-1 min-w-0 !px-1.5 sm:!px-3 py-1.5" value={date} onChange={(e) => setDate(e.target.value)} required aria-label="Date" />
      <select className="input col-span-3 sm:col-span-1 min-w-0 py-1.5" value={accountId} onChange={(e) => setAccountId(e.target.value)} required aria-label="Account">
        <AccountOptions accounts={active} />
      </select>
      <input ref={descRef} className="input col-span-6 sm:col-span-1 py-1.5" placeholder="What was it? e.g. Chai, Petrol" value={desc} onChange={(e) => setDesc(e.target.value)} required aria-label="Description" />
      <input
        className={clsx('input col-span-4 sm:col-span-1 py-1.5 font-mono', amountNum < 0 ? 'amount-expense' : amountNum > 0 ? 'amount-income' : '')}
        inputMode="text" placeholder="-100 spent" value={amount} onChange={(e) => onAmount(e.target.value)} required aria-label="Amount: minus for expense"
      />
      <button type="submit" className="btn-primary col-span-2 sm:col-span-1 py-1.5" disabled={saving} title="Add entry (Enter)">
        <Plus size={16} /> {saving ? '…' : 'Add'}
      </button>
    </form>
  );
}

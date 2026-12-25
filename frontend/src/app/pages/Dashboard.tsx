import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { DashboardData } from '@/types';
import { formatMoney, formatMoneyShort, formatDate, formatAxis } from '@/lib/format';
import { TrendingUp, TrendingDown, PiggyBank, ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, Share2 } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, BarChart, Bar,
} from 'recharts';
import QuickBills from '@/components/ui/QuickBills';
import { QUICK_BILLS, QuickBillDef } from '@/lib/quickBills';
import { useFeatures } from '@/store/featureStore';
import { useBillStore } from '@/store/billStore';
import { billStatus, dueLabel, formatDue, isPending } from '@/lib/bills';
import { BellRing, ChevronRight } from 'lucide-react';
import SummaryTable from '@/components/ui/SummaryTable';
import clsx from 'clsx';
import { groupAccounts, subName } from '@/lib/accountGroups';
import WalletShortcuts from '@/components/ui/WalletShortcuts';
import { TXN_CHANGED } from '@/components/forms/QuickAdd';
import { Landmark, CalendarDays } from 'lucide-react';

const TYPE_ICON = { income: ArrowUpCircle, expense: ArrowDownCircle, transfer: ArrowLeftRight };
const TYPE_CLASS = { income: 'amount-income', expense: 'amount-expense', transfer: 'amount-transfer' };
const TYPE_BG = { income: 'bg-income/10', expense: 'bg-expense/10', transfer: 'bg-transfer/10' };
const TYPE_TEXT = { income: 'text-income', expense: 'text-expense', transfer: 'text-transfer' };

export default function Dashboard() {
  const navigate = useNavigate();
  const features = useFeatures();
  const bills = useBillStore((s) => s.bills);
  const pendingBills = bills.filter((b) => isPending(b));
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const handleQuickBill = (bill: QuickBillDef) => {
    navigate('/transactions', { state: { openAdd: 'expense', billKey: bill.key } });
  };

  useEffect(() => {
    api.get('/dashboard.php')
      .then((res) => setData({
        ...res.data,
        top_categories: res.data.top_categories ?? [],
        spending_by_group: res.data.spending_by_group ?? [],
        income_vs_expense_trend: res.data.income_vs_expense_trend ?? [],
        recent_transactions: res.data.recent_transactions ?? [],
        account_summary: res.data.account_summary ?? [],
        month_summary: res.data.month_summary ?? [],
      }))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  // Refresh after a quick add (or its undo).
  useEffect(() => {
    const onChange = () => setReloadKey((k) => k + 1);
    window.addEventListener(TXN_CHANGED, onChange);
    return () => window.removeEventListener(TXN_CHANGED, onChange);
  }, []);

  if (loading) return <SkeletonDashboard />;
  if (!data) return <p className="text-muted">Could not load dashboard data.</p>;

  const budgetPct = data.overall_budget ? Math.min(100, (data.total_expense / data.overall_budget) * 100) : null;

  return (
    <div className="space-y-2.5 sm:space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold">Dashboard</h1>
        <p className="text-xs sm:text-sm text-muted">Here's where your money stands — account by account.</p>
      </div>

      {/* What did I spend today / this week / this month — the daily hisab question */}
      {features.dailySummary && <SpendingGlance monthExpense={data.total_expense} reloadKey={reloadKey} />}

      {/* Account balances — the most important numbers, first */}
      <div className="space-y-2 sm:space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted whitespace-nowrap">Balances</h2>
          <span className="flex flex-wrap justify-end gap-x-3 gap-y-1">
            <WalletShortcuts variant="links" onDone={() => setReloadKey((k) => k + 1)} />
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 grid-flow-row-dense gap-2 sm:gap-3">
          {groupAccounts(data.account_summary).map((e) => {
            if (e.kind === 'single') {
              const a = e.account;
              return (
                <button
                  key={a.id}
                  onClick={() => navigate('/transactions', { state: { accountId: a.id } })}
                  className="card min-w-0 text-left hover:shadow-soft transition-shadow group"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-medium truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: a.color }} />
                      {a.name}
                    </span>
                    <ChevronRight size={16} className="text-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <p className={clsx('amount text-lg sm:text-xl xl:text-2xl font-semibold mt-1.5 sm:mt-2 whitespace-nowrap', a.balance < 0 ? 'text-expense' : 'text-income')}>
                    {formatMoney(a.balance)}
                  </p>
                  <p className="text-[11px] mt-1 amount flex flex-wrap gap-x-2">
                    <span className="text-income whitespace-nowrap">In {formatMoney(a.inflow)}</span>
                    <span className="text-expense whitespace-nowrap">Out {formatMoney(a.expense)}</span>
                  </p>
                  {a.last_txn && <p className="text-[11px] text-muted mt-1">Last entry {formatDate(a.last_txn)}</p>}
                </button>
              );
            }
            // One real bank account split into sub-accounts: bank total on top, pockets below.
            const total = e.accounts.reduce((sum, a) => sum + a.balance, 0);
            return (
              <div key={`g:${e.name}`} className="card min-w-0 col-span-2 !p-0 overflow-hidden">
                <button
                  onClick={() => navigate('/transactions', { state: { group: e.name } })}
                  className="w-full flex items-center justify-between gap-2 px-3 pt-3 pb-2 sm:px-5 sm:pt-4 text-left hover:bg-ink/[0.02]"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium"><Landmark size={15} className="text-muted" /> {e.name} bank</span>
                    <span className="text-[11px] text-muted">{e.accounts.length} sub-accounts · total</span>
                  </span>
                  <span className={clsx('amount text-lg sm:text-xl xl:text-2xl font-semibold whitespace-nowrap', total < 0 ? 'text-expense' : 'text-income')}>
                    {formatMoney(total)}
                  </span>
                </button>
                <div className="divide-y divide-line border-t border-line">
                  {e.accounts.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => navigate('/transactions', { state: { accountId: a.id } })}
                      className="w-full flex items-center gap-2 px-3 py-1.5 sm:px-5 text-left text-sm hover:bg-ink/[0.02]"
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: a.color }} />
                      <span className="flex-1 min-w-0 truncate">{subName(a)}</span>
                      <span className={clsx('amount whitespace-nowrap', a.balance < 0 ? 'text-expense' : a.balance > 0 ? 'text-income' : 'text-muted')}>
                        {formatMoney(a.balance)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="card bg-brand/5 border-brand/20">
            <p className="text-sm font-medium">Total in hand</p>
            <p className={clsx('amount text-xl xl:text-2xl font-semibold mt-2 whitespace-nowrap', data.current_balance < 0 ? 'text-expense' : 'text-brand')}>
              {formatMoney(data.current_balance)}
            </p>
            <p className="text-xs text-muted mt-1">Across {data.account_summary.length} account{data.account_summary.length === 1 ? '' : 's'}</p>
          </div>
        </div>
      </div>

      {/* Sheet-style summaries (all time), same as the sheet's side tables */}
      <div className="grid xl:grid-cols-2 gap-2 sm:gap-6">
        <SummaryTable
          title="Account"
          rows={data.account_summary.map((a) => [a.name, { inflow: a.inflow, expense: -a.expense }])}
          balance={(name) => data.account_summary.find((a) => a.name === name)?.balance ?? 0}
          onPick={(name) => {
            const a = data.account_summary.find((x) => x.name === name);
            if (a) navigate('/transactions', { state: { accountId: a.id } });
          }}
        />
        <SummaryTable
          title="Month"
          rows={data.month_summary.map((m) => [m.month, { inflow: m.inflow, expense: -m.expense }])}
          label={(ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }).toUpperCase()}
          onPick={(ym) => navigate('/transactions', { state: { month: ym } })}
        />
      </div>

      {/* Upcoming bills */}
      <div className="card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-medium flex items-center gap-2">
            <BellRing size={17} /> Upcoming Bills
            {pendingBills.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-expense/10 text-expense">{pendingBills.length} pending</span>
            )}
          </h3>
          <button onClick={() => navigate('/bills')} className="text-sm text-brand hover:underline">Manage</button>
        </div>
        {bills.length === 0 ? (
          <EmptyHint text="Add your light bill, EMI, rent… to get reminded before they're due." />
        ) : (
          <div className="divide-y divide-line">
            {bills.slice(0, 5).map((b) => {
              const s = billStatus(b);
              return (
                <div key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{b.name}</p>
                    <p className="text-xs text-muted">{formatDue(b.next_due_date)}{b.account_name ? ` · ${b.account_name}` : ''}</p>
                  </div>
                  <span className={`text-xs whitespace-nowrap ${s === 'upcoming' ? 'text-muted' : s === 'soon' ? 'text-amber-600' : 'text-expense font-medium'}`}>{dueLabel(b)}</span>
                  <span className="amount amount-expense w-24 text-right">{formatMoney(b.amount)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted pt-2">This month</h2>
      {/* Quick add (category shortcuts) */}
      {features.categories && features.quickButtons && <div className="space-y-3">
        <div>
          <p className="text-xs font-medium text-muted mb-2">Daily</p>
          <QuickBills bills={QUICK_BILLS.filter((b) => b.group === 'daily')} onSelect={handleQuickBill} />
        </div>
        <div>
          <p className="text-xs font-medium text-muted mb-2">Bill Pay</p>
          <QuickBills bills={QUICK_BILLS.filter((b) => b.group === 'bill')} onSelect={handleQuickBill} />
        </div>
      </div>}

      {/* Top stat cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <StatCard icon={TrendingUp} label="Income" value={data.total_income} accent="text-income" />
        <StatCard icon={TrendingDown} label="Expense" value={data.total_expense} accent="text-expense" />
        <StatCard icon={PiggyBank} label="Saved" value={data.savings} accent={data.savings >= 0 ? 'text-income' : 'text-expense'} />
      </div>

      {/* Budget progress */}
      {features.budgets && data.overall_budget !== null && (
        <div className="card">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-medium">Monthly Budget Progress</h3>
            <span className="text-sm text-muted amount">
              {formatMoney(data.total_expense)} / {formatMoney(data.overall_budget)}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-ink/5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${budgetPct! > 90 ? 'bg-expense' : 'bg-brand'}`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-2 sm:gap-6">
        {/* Income vs Expense trend */}
        <div className={features.categories ? 'card lg:col-span-2' : 'card lg:col-span-3'}>
          <h3 className="font-medium mb-4">Income vs Expense (6 months)</h3>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={data.income_vs_expense_trend} margin={{ right: 12 }}>
              <defs>
                <linearGradient id="inc" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0B8457" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#0B8457" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="exp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#B33A3A" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#B33A3A" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7E5E0" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} width={44} tickFormatter={formatAxis} />
              <Tooltip formatter={(v: number) => formatMoney(v)} contentStyle={{ borderRadius: 12, border: '1px solid #E7E5E0', fontSize: 13 }} />
              <Area type="monotone" dataKey="income" stroke="#0B8457" fill="url(#inc)" strokeWidth={2} name="Income" />
              <Area type="monotone" dataKey="expense" stroke="#B33A3A" fill="url(#exp)" strokeWidth={2} name="Expense" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Top categories */}
        {features.categories && <div className="card">
          <h3 className="font-medium mb-4">Top Categories</h3>
          {data.top_categories.length === 0 ? (
            <EmptyHint text="No expenses logged yet this month." />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={data.top_categories} dataKey="total" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                  {data.top_categories.map((c, i) => <Cell key={i} fill={c.color || '#6B7280'} />)}
                </Pie>
                <Tooltip formatter={(v: number) => formatMoney(v)} />
              </PieChart>
            </ResponsiveContainer>
          )}
          <div className="space-y-1.5 mt-2">
            {data.top_categories.map((c, i) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: c.color }} />{c.name}</span>
                <span className="amount amount-expense">{formatMoney(c.total)}</span>
              </div>
            ))}
          </div>
        </div>}
      </div>

      <div className={features.groups ? 'grid lg:grid-cols-2 gap-6' : 'grid gap-6'}>
        {/* Spending by group */}
        {features.groups && <div className="card">
          <h3 className="font-medium mb-4">Spending by Expense Group</h3>
          {data.spending_by_group.length === 0 ? (
            <EmptyHint text="Assign a group to your expenses to see this breakdown." />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data.spending_by_group} layout="vertical" margin={{ left: 0, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E7E5E0" />
                <XAxis type="number" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} tickFormatter={formatAxis} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#12181B' }} axisLine={false} tickLine={false} width={90} />
                <Tooltip formatter={(v: number) => formatMoney(v)} />
                <Bar dataKey="total" radius={[0, 6, 6, 0]}>
                  {data.spending_by_group.map((g, i) => <Cell key={i} fill={g.color || '#6B7280'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>}

        {/* Recent transactions */}
        <div className="card">
          <h3 className="font-medium mb-4">Recent Transactions</h3>
          {data.recent_transactions.length === 0 ? (
            <EmptyHint text="Your recent income, expenses, and transfers will show up here." />
          ) : (
            <div className="divide-y divide-line">
              {data.recent_transactions.map((t) => {
                const Icon = TYPE_ICON[t.type];
                return (
                  <div key={t.id} className="flex items-center gap-3 py-2.5">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${TYPE_BG[t.type]}`}>
                      <Icon size={16} className={TYPE_TEXT[t.type]} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{t.description || t.category_name || t.type}</p>
                      <p className="text-xs text-muted">{formatDate(t.txn_date)} · {t.account_name}{t.to_account_name ? ` → ${t.to_account_name}` : ''}</p>
                    </div>
                    <span className={`amount text-sm ${TYPE_CLASS[t.type]}`}>
                      {t.type === 'expense' ? '-' : t.type === 'income' ? '+' : ''}{formatMoney(t.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

function StatCard({ icon: Icon, label, value, accent }: { icon: any; label: string; value: number; accent: string }) {
  return (
    <div className="card min-w-0 px-2 py-2.5 sm:p-5">
      <div className="flex items-center justify-between mb-1 sm:mb-3">
        <span className="text-[11px] sm:text-sm text-muted">{label}</span>
        <Icon size={16} className={`${accent} hidden sm:block`} />
      </div>
      <p className={`amount text-[clamp(11px,3.4vw,13px)] sm:text-xl font-semibold whitespace-nowrap truncate ${accent}`} title={formatMoney(value)}>
        <span className="sm:hidden">{formatMoneyShort(value)}</span>
        <span className="hidden sm:inline">{formatMoney(value)}</span>
      </p>
    </div>
  );
}

function EmptyHint({ text }: { text: string }) {
  return <p className="text-sm text-muted py-8 text-center">{text}</p>;
}

function SkeletonDashboard() {
  return (
    <div className="space-y-2.5 sm:space-y-6 animate-pulse">
      <div className="h-8 w-48 bg-ink/10 rounded-lg" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {[...Array(4)].map((_, i) => <div key={i} className="h-28 bg-ink/5 rounded-2xl" />)}
      </div>
      <div className="h-72 bg-ink/5 rounded-2xl" />
    </div>
  );
}

/**
 * Daily / weekly / monthly hisab at a glance: what you spent today, this week and this month,
 * and your average per day this month. Tap one to open those entries.
 */
function SpendingGlance({ monthExpense, reloadKey }: { monthExpense: number; reloadKey: number }) {
  const navigate = useNavigate();
  const [today, setToday] = useState<number | null>(null);
  const [week, setWeek] = useState<number | null>(null);

  useEffect(() => {
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const spent = (from: string) => api.get('/transactions.php', { params: { type: 'expense', date_from: from, date_to: ymd(now), limit: 1 } })
      .then((r) => Number(r.data.summary?.expense ?? 0));
    spent(ymd(now)).then(setToday).catch(() => setToday(null));
    spent(ymd(monday)).then(setWeek).catch(() => setWeek(null));
  }, [reloadKey]);

  const day = new Date().getDate();
  const tiles: { label: string; value: number | null; period: string }[] = [
    { label: 'Today', value: today, period: 'today' },
    { label: 'This week', value: week, period: 'this_week' },
    { label: 'This month', value: monthExpense, period: 'this_month' },
    { label: 'Avg / day', value: monthExpense / Math.max(1, day), period: 'this_month' },
  ];
  // Today's hisab as a short message, e.g. for the family group.
  const share = () => {
    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const text = `My hisab, ${date}\nSpent today: ${formatMoney(today ?? 0)}\nThis week: ${formatMoney(week ?? 0)}\nThis month: ${formatMoney(monthExpense)}\n(Average ${formatMoney(monthExpense / Math.max(1, day))} a day)\n\nWritten with Hisab Ledger · hisab.free.nf`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
  return (
    <div className="card !p-0 overflow-hidden">
      <div className="flex items-center gap-1.5 px-3 pt-2.5 sm:px-5 sm:pt-4 text-xs font-semibold uppercase tracking-wide text-muted">
        <CalendarDays size={14} /> Spent
        <button onClick={share} className="ml-auto -my-1 flex items-center gap-1 normal-case tracking-normal font-medium text-[#128C4A] px-2 py-1 rounded-lg hover:bg-[#25D366]/10" title="Share today's hisab on WhatsApp">
          <Share2 size={13} /> Share
        </button>
      </div>
      <div className="grid grid-cols-4 divide-x divide-line">
        {tiles.map((t) => (
          <button key={t.label} onClick={() => navigate('/transactions', { state: { period: t.period, type: 'expense' } })}
            className="min-w-0 px-2 py-2 sm:px-5 sm:py-3 text-left hover:bg-ink/[0.02]">
            <span className="block text-[11px] sm:text-xs text-muted truncate">{t.label}</span>
            <span className="block amount text-[clamp(11px,3.4vw,13px)] sm:text-lg font-semibold text-expense truncate" title={t.value === null ? '' : formatMoney(t.value)}>
              {t.value === null ? '…' : <><span className="sm:hidden">{formatMoneyShort(t.value)}</span><span className="hidden sm:inline">{formatMoney(t.value)}</span></>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

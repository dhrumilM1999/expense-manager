import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, ArrowLeftRight, FolderKanban, Plus,
  Tags, Wallet, PiggyBank, FileBarChart, BarChart3, Settings, LogOut, Receipt, Menu,
  Sun, Moon, Calculator, BellRing, HandCoins, ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useThemeStore } from '@/store/themeStore';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import MiniCalculator from '@/components/ui/MiniCalculator';
import QuickAdd, { useQuickAdd } from '@/components/forms/QuickAdd';
import OfflineBar from '@/components/ui/OfflineBar';
import { InstallBanner, InstallMenuItem } from '@/components/ui/InstallApp';
import AppLock from '@/components/ui/AppLock';
import { useLockScroll } from '@/lib/viewport';
import { useFeatures, Feature } from '@/store/featureStore';
import { useBillStore, usePendingBills, notifyPendingBills } from '@/store/billStore';

const NAV: { to: string; label: string; icon: typeof Receipt; end?: boolean; feature?: Feature; superadmin?: boolean }[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Transactions', icon: Receipt },
  { to: '/bills', label: 'Upcoming Bills', icon: BellRing },
  { to: '/udhaar', label: 'Udhaar', icon: HandCoins, feature: 'udhaar' },
  { to: '/transfer', label: 'Transfer', icon: ArrowLeftRight },
  { to: '/groups', label: 'Expense Groups', icon: FolderKanban, feature: 'groups' },
  { to: '/categories', label: 'Categories', icon: Tags, feature: 'categories' },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/budgets', label: 'Budgets', icon: PiggyBank, feature: 'budgets' },
  { to: '/reports', label: 'Reports', icon: FileBarChart },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/users', label: 'Superadmin', icon: ShieldCheck, superadmin: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const TAB_BAR = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Txns', icon: Receipt },
];

export default function Layout() {
  const { user, logout, refreshUser } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const features = useFeatures();
  const pendingCount = usePendingBills().length;
  const openQuickAdd = useQuickAdd((s) => s.open);
  useLockScroll(mobileOpen);

  // Home-screen shortcut (/dashboard?quickadd=expense) and the "N" key open quick add.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('quickadd');
    if (q === 'expense' || q === 'income' || q === 'voice') {
      if (q === 'voice') openQuickAdd('expense', true); else openQuickAdd(q);
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || t.closest('input, textarea, select, [contenteditable]')) return;
      if (useQuickAdd.getState().kind) return;
      e.preventDefault();
      openQuickAdd('expense');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openQuickAdd]);

  // The saved login can be weeks old: ask the server for the current name and role.
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') void refreshUser(); };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [refreshUser]);

  // Check bills on load, every 30 minutes, and whenever the tab comes back into view,
  // so due/overdue bills raise a browser notification (once per bill per day).
  useEffect(() => {
    const check = async () => {
      await useBillStore.getState().refreshBills();
      notifyPendingBills(useBillStore.getState().bills);
    };
    check();
    const timer = setInterval(check, 30 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  return (
    <div className="min-h-dvh flex bg-paper lg:h-dvh lg:overflow-hidden">
      {/* Sidebar — always visible on desktop, off-canvas "More" panel on mobile */}
      <aside className={clsx(
        'fixed z-50 inset-y-0 left-0 w-64 max-w-[85vw] h-dvh flex flex-col bg-surface border-r border-line transform transition-transform lg:translate-x-0 lg:static',
        mobileOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        <div className="h-16 box-content shrink-0 flex items-center gap-2 px-5 border-b border-line pt-[env(safe-area-inset-top)] lg:pt-0">
          <div className="w-8 h-8 rounded-lg bg-brand flex items-center justify-center text-white font-display font-semibold">₹</div>
          <span className="font-display text-lg font-semibold tracking-tight">Hisab Ledger</span>
        </div>
        <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-0.5">
          <button
            onClick={() => { setMobileOpen(false); openQuickAdd('expense'); }}
            className="hidden lg:flex w-full items-center gap-2 justify-center mb-2 btn-primary"
            title="Quick add (N)"
          >
            <Plus size={16} /> Add entry <kbd className="ml-1 text-[10px] font-mono opacity-70 border border-white/30 rounded px-1">N</kbd>
          </button>
          {NAV.filter((n) => (!n.feature || features[n.feature]) && (!n.superadmin || user?.is_superadmin)).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => clsx(
                'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                isActive ? 'bg-brand/10 text-brand' : 'text-ink/70 hover:bg-ink/5 hover:text-ink'
              )}
            >
              <Icon size={18} strokeWidth={2} />
              {label}
              {to === '/bills' && pendingCount > 0 && (
                <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-expense text-white text-[11px] font-semibold flex items-center justify-center">
                  {pendingCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="shrink-0 px-3 pb-2 empty:hidden"><InstallMenuItem /></div>
        <div className="relative shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-line">
          {calcOpen && <MiniCalculator onClose={() => setCalcOpen(false)} />}
          <div className="flex items-center gap-2 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-brand/10 text-brand flex items-center justify-center text-sm font-semibold">
              {user?.name?.[0]?.toUpperCase() ?? 'U'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{user?.name}</p>
              <p className="text-xs text-muted truncate">{user?.email}</p>
            </div>
            <button
              onClick={() => setCalcOpen((v) => !v)}
              className={clsx(
                'p-2 rounded-lg transition-colors',
                calcOpen ? 'bg-brand/10 text-brand' : 'hover:bg-ink/5 text-muted hover:text-ink'
              )}
              title="Quick calculator"
            >
              <Calculator size={16} />
            </button>
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg hover:bg-ink/5 text-muted hover:text-ink transition-colors"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              onClick={() => { logout(); navigate('/login'); }}
              className="p-2 rounded-lg hover:bg-expense/10 text-muted hover:text-expense transition-colors"
              title="Log out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Main content — scrolls independently, sidebar stays put */}
      <div className="flex-1 min-w-0 lg:h-dvh lg:overflow-y-auto">
        <main className="px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-4 sm:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:p-8 lg:pb-8 max-w-7xl mx-auto">
          <OfflineBar />
          {pathname === '/dashboard' && <InstallBanner />}
          <Outlet />
        </main>
      </div>

      <QuickAdd />
      <AppLock />

      {/* Bottom tab bar — mobile only */}
      <nav className="fixed inset-x-0 bottom-0 z-30 lg:hidden bg-surface border-t border-line pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 items-center h-16">
          {TAB_BAR.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => clsx(
                'flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium',
                isActive ? 'text-brand' : 'text-muted'
              )}
            >
              <Icon size={20} strokeWidth={2} />
              {label}
            </NavLink>
          ))}

          <div className="flex items-center justify-center h-full">
            <button
              onClick={() => openQuickAdd('expense')}
              className="w-12 h-12 -mt-6 rounded-full bg-brand text-white shadow-soft flex items-center justify-center active:scale-95 transition-transform"
              aria-label="Add transaction"
            >
              <Plus size={24} />
            </button>
          </div>

          <NavLink
            to="/bills"
            className={({ isActive }) => clsx(
              'relative flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium',
              isActive ? 'text-brand' : 'text-muted'
            )}
          >
            {pendingCount > 0 && (
              <span className="absolute top-2 right-1/2 translate-x-4 min-w-4 h-4 px-1 rounded-full bg-expense text-white text-[10px] font-semibold flex items-center justify-center">
                {pendingCount}
              </span>
            )}
            <BellRing size={20} strokeWidth={2} />
            Bills
          </NavLink>

          <button
            onClick={() => setMobileOpen(true)}
            className="relative flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium text-muted"
          >
            <Menu size={20} strokeWidth={2} />
            More
          </button>
        </div>
      </nav>
    </div>
  );
}

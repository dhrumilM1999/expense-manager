import { useAuthStore } from '@/store/authStore';
import { useThemeStore } from '@/store/themeStore';
import { LogOut, User, CircleDollarSign, Sparkles, Sun, Moon, ToggleRight, Zap, Gift, ChevronRight, ShieldCheck } from 'lucide-react';
import { useFeatureStore, Feature } from '@/store/featureStore';
import { useAppStore } from '@/store/appStore';
import AccountOptions from '@/components/ui/AccountOptions';
import { topupAmount, setTopupAmount, WalletKind } from '@/components/forms/WalletTopup';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import ChangePassword from '@/components/forms/ChangePassword';
import DeleteMyAccount from '@/components/forms/DeleteMyAccount';
import { InstallCard } from '@/components/ui/InstallApp';
import AppLockSettings from '@/components/forms/AppLockSettings';

const FEATURE_LIST: { key: Feature; label: string; hint: string }[] = [
  { key: 'groups', label: 'Expense Groups', hint: 'Groups page, group charts and filters' },
  { key: 'categories', label: 'Categories', hint: 'Categories page, quick bill buttons, category charts and filters' },
  { key: 'budgets', label: 'Budgets', hint: 'Budgets page, budget progress and budget vs actual' },
  { key: 'udhaar', label: 'Udhaar (lend & borrow)', hint: 'Track money you lent or borrowed, with WhatsApp reminders' },
];

const SHORTCUT_LIST: { key: Feature; label: string; hint: string; amount?: WalletKind }[] = [
  { key: 'upiButton', label: 'Load UPI Lite button', hint: 'One tap to move money from your bank into the UPI Lite wallet', amount: 'upi' },
  { key: 'cashButton', label: 'Withdraw cash button', hint: 'One tap to record an ATM withdrawal into your cash wallet', amount: 'cash' },
  { key: 'quickEntry', label: 'Quick entry row', hint: 'Type "Chai" and "-20" on the Transactions page and press Enter' },
  { key: 'dailySummary', label: 'Spent today / week / month card', hint: 'On the dashboard, with your average spend per day' },
  { key: 'quickButtons', label: 'Quick category buttons', hint: 'Food, Grocery, Fuel, Electricity… (needs Categories turned on)' },
];

/** On/off switch used by every toggle on this page. */
function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label}
      onClick={() => onChange(!on)}
      className={clsx('relative w-11 h-6 shrink-0 rounded-full transition-colors', on ? 'bg-brand' : 'bg-ink/15')}
    >
      <span className={clsx('absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform', on && 'translate-x-5')} />
    </button>
  );
}

/** Default amount for a wallet shortcut, saved when you leave the box. */
function AmountPref({ kind }: { kind: WalletKind }) {
  const [v, setV] = useState(String(topupAmount(kind)));
  const save = () => { const n = Math.round(parseFloat(v)); if (n > 0) setTopupAmount(kind, n); else setV(String(topupAmount(kind))); };
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
      Default ₹
      <input className="input !w-24 py-1 font-mono" inputMode="numeric" value={v}
        onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, ''))} onBlur={save} aria-label="Default amount" />
    </label>
  );
}

const ROADMAP = [
  'Recurring Transactions', 'Subscription Tracker', 'EMI Tracker', 'Loan Tracker',
  'Savings Goals', 'Split Expenses', 'OCR Receipt Scanner',
  'Multi-Currency', 'Cloud Backup', 'PWA Support', 'Multi-User Support',
];

export default function Settings() {
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useThemeStore();
  const navigate = useNavigate();
  const { features, setFeature, prefs, setPref } = useFeatureStore();
  const { accounts, refreshAll } = useAppStore();
  useEffect(() => { if (!accounts.length) refreshAll(); }, [accounts.length, refreshAll]);
  const active = accounts.filter((a) => !a.is_archived);

  return (
    <div className="space-y-2.5 sm:space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold">Settings</h1>
        <p className="text-xs sm:text-sm text-muted">Your profile and what's coming next.</p>
      </div>

      <div className="card">
        <h3 className="font-medium mb-4 flex items-center gap-2"><Sun size={17} /> Appearance</h3>
        <div className="inline-flex rounded-xl border border-line p-1 gap-1">
          <button
            onClick={() => setTheme('light')}
            className={clsx(
              'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
              theme === 'light' ? 'bg-brand/10 text-brand' : 'text-muted hover:text-ink'
            )}
          >
            <Sun size={15} /> Light
          </button>
          <button
            onClick={() => setTheme('dark')}
            className={clsx(
              'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
              theme === 'dark' ? 'bg-brand/10 text-brand' : 'text-muted hover:text-ink'
            )}
          >
            <Moon size={15} /> Dark
          </button>
        </div>
        <p className="text-xs text-muted mt-2">Saved to your account, so it follows you when you sign in elsewhere.</p>
      </div>

      {user?.is_superadmin && (
        <Link to="/users" className="card flex items-center gap-3 hover:border-brand/40">
          <span className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><ShieldCheck size={18} /></span>
          <span className="flex-1 min-w-0"><span className="block font-medium">Superadmin</span><span className="block text-xs text-muted">See who uses Hisab, block someone, choose superadmins</span></span>
          <ChevronRight size={17} className="text-muted" />
        </Link>
      )}

      <ChangePassword />

      <div className="card">
        <h3 className="font-medium mb-1 flex items-center gap-2"><Zap size={17} /> Shortcuts</h3>
        <p className="text-xs text-muted mb-3">Show only the buttons you use. Saved on this device.</p>
        <div className="divide-y divide-line">
          {SHORTCUT_LIST.map(({ key, label, hint, amount }) => (
            <div key={key} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
                {amount && features[key] && <AmountPref kind={amount} />}
              </div>
              <Toggle on={features[key]} label={label} onChange={(v) => setFeature(key, v)} />
            </div>
          ))}
          <div className="py-3">
            <label className="block text-sm font-medium" htmlFor="default-account">Default account for new entries</label>
            <span className="block text-xs text-muted mb-1.5">Picked first when you add an expense or income</span>
            <select id="default-account" className="input sm:max-w-xs" value={prefs.defaultAccountId} onChange={(e) => setPref('defaultAccountId', e.target.value)}>
              <option value="">First account (automatic)</option>
              <AccountOptions accounts={active} />
            </select>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 className="font-medium mb-1 flex items-center gap-2"><ToggleRight size={17} /> Features</h3>
        <p className="text-xs text-muted mb-3">Turn extra sections on or off. Turning one off only hides it — no data is deleted.</p>
        <div className="divide-y divide-line">
          {FEATURE_LIST.map(({ key, label, hint }) => (
            <div key={key} className="flex items-center justify-between gap-4 py-3">
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
              <Toggle on={features[key]} label={label} onChange={(v) => setFeature(key, v)} />
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 className="font-medium mb-4 flex items-center gap-2"><User size={17} /> Profile</h3>
        <div className="grid sm:grid-cols-2 gap-2 sm:gap-4">
          <div><label className="label">Name</label><input className="input" value={user?.name ?? ''} disabled /></div>
          <div><label className="label">Email</label><input className="input" value={user?.email ?? ''} disabled /></div>
        </div>
        <p className="text-xs text-muted mt-3">Profile editing is coming soon — for now, changes can be made directly in the database if needed.</p>
      </div>

      <div className="card">
        <h3 className="font-medium mb-4 flex items-center gap-2"><CircleDollarSign size={17} /> Currency</h3>
        <select className="input max-w-xs" defaultValue={user?.currency ?? 'INR'} disabled>
          <option value="INR">₹ Indian Rupee (INR)</option>
          <option value="USD">$ US Dollar (USD)</option>
          <option value="EUR">€ Euro (EUR)</option>
          <option value="GBP">£ British Pound (GBP)</option>
        </select>
        <p className="text-xs text-muted mt-2">Multi-currency support is on the roadmap below.</p>
      </div>

      <div className="card">
        <h3 className="font-medium mb-3 flex items-center gap-2"><Sparkles size={17} /> Coming Soon</h3>
        <div className="flex flex-wrap gap-2">
          {ROADMAP.map((r) => (
            <span key={r} className="text-xs px-3 py-1.5 rounded-full bg-ink/5 text-muted">{r}</span>
          ))}
        </div>
      </div>

      <InstallCard />

      <AppLockSettings />

      <Link to="/whats-new" className="card flex items-center gap-3 hover:border-brand/40">
        <span className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><Gift size={18} /></span>
        <span className="flex-1 min-w-0"><span className="block font-medium">What's new</span><span className="block text-xs text-muted">Every update to Hisab, newest first</span></span>
        <ChevronRight size={17} className="text-muted" />
      </Link>

      <DeleteMyAccount />

      <div className="card">
        <button onClick={() => { logout(); navigate('/login'); }} className="btn-danger w-full">
          <LogOut size={16} /> Log out
        </button>
      </div>
    </div>
  );
}

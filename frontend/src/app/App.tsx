import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Layout from '@/components/layout/Layout';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import Dashboard from '@/pages/Dashboard';
import Transactions from '@/pages/Transactions';
import Bills from '@/pages/Bills';
import Transfer from '@/pages/Transfer';
import Groups from '@/pages/Groups';
import Categories from '@/pages/Categories';
import Accounts from '@/pages/Accounts';
import Budgets from '@/pages/Budgets';
import Reports from '@/pages/Reports';
import Analytics from '@/pages/Analytics';
import Settings from '@/pages/Settings';
import WhatsNew from '@/pages/WhatsNew';
import Udhaar from '@/pages/Udhaar';
import Users from '@/pages/Users';
import UpdateNotice from '@/components/ui/UpdateNotice';
import { useAuthStore } from '@/store/authStore';
import { useFeatures, Feature } from '@/store/featureStore';

/** Sends a switched-off section back to the dashboard. */
function FeatureRoute({ feature, children }: { feature: Feature; children: JSX.Element }) {
  const features = useFeatures();
  return features[feature] ? children : <Navigate to="/dashboard" replace />;
}

/** The Ledger page was merged into Transactions — keep old links and bookmarks working. */
function LedgerMoved() {
  const { state } = useLocation();
  return <Navigate to="/transactions" replace state={state} />;
}

/** Signed in: the app. Signed out: the login page. (The public home page is index.html, not React.) */
function ProtectedRoute({ children }: { children: JSX.Element }) {
  const { token } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

/** The Superadmin page (the server enforces the role too). Says why when you can't open it. */
function SuperadminRoute({ children }: { children: JSX.Element }) {
  const { user, checked } = useAuthStore();
  if (user?.is_superadmin) return children;
  if (!checked) return <p className="text-sm text-muted">Checking…</p>;
  return (
    <div className="card max-w-md">
      <h1 className="font-display text-lg font-semibold">Only for the superadmin</h1>
      <p className="text-sm text-muted mt-1">You're logged in as {user?.email}, which isn't a superadmin account.</p>
    </div>
  );
}

export default function App() {
  const hydrate = useAuthStore((s) => s.hydrate);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    hydrate();
    setReady(true);
  }, [hydrate]);

  if (!ready) return null;

  return (
    <>
    <UpdateNotice />
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="ledger" element={<LedgerMoved />} />
        <Route path="bills" element={<Bills />} />
        <Route path="transactions" element={<Transactions />} />
        <Route path="transfer" element={<Transfer />} />
        <Route path="groups" element={<FeatureRoute feature="groups"><Groups /></FeatureRoute>} />
        <Route path="categories" element={<FeatureRoute feature="categories"><Categories /></FeatureRoute>} />
        <Route path="accounts" element={<Accounts />} />
        <Route path="budgets" element={<FeatureRoute feature="budgets"><Budgets /></FeatureRoute>} />
        <Route path="reports" element={<Reports />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="settings" element={<Settings />} />
        <Route path="users" element={<SuperadminRoute><Users /></SuperadminRoute>} />
        <Route path="whats-new" element={<WhatsNew />} />
        <Route path="udhaar" element={<FeatureRoute feature="udhaar"><Udhaar /></FeatureRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
    </>
  );
}

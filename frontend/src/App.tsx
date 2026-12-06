import { Navigate, Route, Routes } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Layout from '@/components/layout/Layout';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import Dashboard from '@/pages/Dashboard';
import Transactions from '@/pages/Transactions';
import Ledger from '@/pages/Ledger';
import Bills from '@/pages/Bills';
import Transfer from '@/pages/Transfer';
import Groups from '@/pages/Groups';
import Categories from '@/pages/Categories';
import Accounts from '@/pages/Accounts';
import Budgets from '@/pages/Budgets';
import Reports from '@/pages/Reports';
import Analytics from '@/pages/Analytics';
import Settings from '@/pages/Settings';
import { useAuthStore } from '@/store/authStore';
import { useFeatures, Feature } from '@/store/featureStore';

/** Sends a switched-off section back to the dashboard. */
function FeatureRoute({ feature, children }: { feature: Feature; children: JSX.Element }) {
  const features = useFeatures();
  return features[feature] ? children : <Navigate to="/" replace />;
}

function ProtectedRoute({ children }: { children: JSX.Element }) {
  const { token } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  return children;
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
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="ledger" element={<Ledger />} />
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
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

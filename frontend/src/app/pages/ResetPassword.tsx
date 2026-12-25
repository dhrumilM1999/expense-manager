import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, apiErrorMessage } from '@/lib/api';
import AuthShell from '@/components/layout/AuthShell';
import PasswordInput from '@/components/ui/PasswordInput';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== confirm) { setError("The two passwords don't match."); return; }
    setSaving(true); setError(null);
    try {
      await api.post('/auth.php?action=reset', { token, password });
      navigate('/login', { replace: true, state: { notice: 'Password changed. Log in with your new password.' } });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not reset the password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      <h1 className="font-display text-xl font-semibold mb-1">Set a new password</h1>
      {!token ? (
        <p className="text-sm text-expense">This reset link is incomplete. Open the link from the email again, or ask for a new one.</p>
      ) : (
        <>
          <p className="text-sm text-muted mb-5">Pick a new password (at least 8 characters). You'll be logged out on other devices.</p>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label">New password</label>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" autoFocus />
            </div>
            <div>
              <label className="label">Confirm new password</label>
              <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
            </div>
            {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
            <button className="btn-primary w-full" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save new password'}</button>
          </form>
        </>
      )}
      <p className="text-center text-sm text-muted mt-5">
        <Link to="/forgot-password" className="text-brand font-medium hover:underline">Ask for a new link</Link>
        {' · '}
        <Link to="/login" className="text-brand font-medium hover:underline">Log in</Link>
      </p>
    </AuthShell>
  );
}

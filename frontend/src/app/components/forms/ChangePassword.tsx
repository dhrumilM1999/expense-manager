import { isRemembered } from '@/lib/session';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import PasswordInput from '@/components/ui/PasswordInput';

/** Settings card: change the password while logged in. Other devices get logged out. */
export default function ChangePassword() {
  const setToken = useAuthStore((s) => s.setToken);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const reset = () => { setCurrent(''); setNext(''); setConfirm(''); setError(null); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8) { setError('Use at least 8 characters for the new password.'); return; }
    if (next !== confirm) { setError("The two new passwords don't match."); return; }
    setSaving(true); setError(null);
    try {
      const { data } = await api.put('/auth.php?action=password', { current_password: current, new_password: next, remember: isRemembered() });
      setToken(data.token);
      reset(); setOpen(false); setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not change the password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium flex items-center gap-2"><KeyRound size={17} /> Password</h3>
        {!open && <button className="btn-secondary py-1.5 text-sm" onClick={() => { setOpen(true); setDone(false); }}>Change password</button>}
      </div>
      {done && !open && <p className="text-sm text-income mt-2">Password changed. Other devices have been logged out.</p>}
      {open && (
        <form onSubmit={submit} className="space-y-3 mt-3">
          <div>
            <label className="label">Current password</label>
            <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" autoFocus />
            <Link to="/forgot-password" className="text-xs text-brand hover:underline">Forgot it?</Link>
          </div>
          <div className="grid sm:grid-cols-2 gap-2 sm:gap-3">
            <div>
              <label className="label">New password</label>
              <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
            </div>
            <div>
              <label className="label">Confirm new password</label>
              <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
            </div>
          </div>
          {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => { reset(); setOpen(false); }}>Cancel</button>
            <button type="submit" className="btn-primary flex-1" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      )}
    </div>
  );
}

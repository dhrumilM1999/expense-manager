import PasswordInput from '@/components/ui/PasswordInput';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { api, apiErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

/**
 * Settings → "Delete my Hisab account". Removes the login and every account, entry, bill and
 * receipt on the server. Asks for the password and the word DELETE, because there is no undo.
 */
export default function DeleteMyAccount() {
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => { setOpen(false); setPassword(''); setWord(''); setError(null); };
  const ready = password.length > 0 && word.trim().toUpperCase() === 'DELETE';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      await api.post('/auth.php?action=delete_account', { password, confirm: word });
      ['em_features', 'em_prefs', 'em_topup', 'em_cash', 'em_quick_last', 'em_groupby'].forEach((k) => localStorage.removeItem(k));
      logout();
      navigate('/login', { replace: true, state: { notice: 'Your Hisab account and all its data have been deleted.' } });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not delete the account.'));
    } finally { setBusy(false); }
  };

  return (
    <div className="card border-expense/30">
      <h3 className="font-medium mb-1 flex items-center gap-2 text-expense"><Trash2 size={17} /> Delete my Hisab account</h3>
      <p className="text-sm text-muted">Removes your login and every account, entry, bill and receipt from our server. This can't be undone. Download a CSV from Transactions first if you want a copy.</p>
      <button onClick={() => setOpen(true)} className="mt-3 text-sm font-medium text-expense px-3 py-2 rounded-lg border border-expense/40 hover:bg-expense/10">
        Delete my account…
      </button>

      <Modal open={open} onClose={close} title="Delete your Hisab account?">
        <form onSubmit={submit} className="space-y-3 text-sm">
          <p>Everything goes: all bank and wallet accounts, every entry, bill and receipt photo. <strong>There is no undo.</strong></p>
          <div>
            <label className="label" htmlFor="del-pass">Your password</label>
            <PasswordInput id="del-pass" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="del-word">Type DELETE to confirm</label>
            <input id="del-word" className="input" autoCapitalize="characters" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />
          </div>
          {error && <p className="text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" className="btn-secondary flex-1" onClick={close}>Cancel</button>
            <button type="submit" className="btn-primary flex-1 !bg-expense hover:!bg-expense/90" disabled={!ready || busy}>{busy ? 'Deleting…' : 'Delete everything'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

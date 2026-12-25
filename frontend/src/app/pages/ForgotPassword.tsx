import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, apiErrorMessage } from '@/lib/api';
import { MailCheck } from 'lucide-react';
import AuthShell from '@/components/layout/AuthShell';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true); setError(null);
    try {
      const { data } = await api.post('/auth.php?action=forgot', { email: email.trim() });
      setSent(data.message);
      setDevUrl(data.dev_reset_url ?? null);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not send the reset link.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell>
      {sent ? (
        <div className="text-center space-y-3">
          <MailCheck className="mx-auto text-brand" size={36} />
          <h1 className="font-display text-xl font-semibold">Check your email</h1>
          <p className="text-sm text-muted">{sent}</p>
          <p className="text-xs text-muted">Not there? Check spam, or wait a minute and try again.</p>
          {devUrl && (
            // Only returned by a local server with no email set up.
            <div className="text-left text-xs bg-ink/5 rounded-lg p-2.5 space-y-1">
              <p className="font-medium">Email isn't set up on this server (local only):</p>
              <a href={devUrl} className="text-brand break-all hover:underline">Open the reset link</a>
            </div>
          )}
          <button className="btn-secondary w-full" onClick={() => { setSent(null); setDevUrl(null); }}>Use another email</button>
        </div>
      ) : (
        <>
          <h1 className="font-display text-xl font-semibold mb-1">Forgot password?</h1>
          <p className="text-sm text-muted mb-5">Enter your account email and we'll send you a link to set a new password.</p>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" autoComplete="email" placeholder="you@example.com" required
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
            <button className="btn-primary w-full" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send reset link'}</button>
          </form>
        </>
      )}
      <p className="text-center text-sm text-muted mt-5">
        <Link to="/login" className="text-brand font-medium hover:underline">Back to log in</Link>
      </p>
    </AuthShell>
  );
}

import { useState } from 'react';
import { Lock } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { checkPin, clearPin, lockEnabled, lockSupported, setPin } from '@/lib/appLock';

/** Settings → App lock: turn a 4-digit PIN on or off for this device. */
export default function AppLockSettings() {
  const [on, setOn] = useState(lockEnabled);
  const [mode, setMode] = useState<'set' | 'off' | null>(null);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!lockSupported()) return null;

  const close = () => { setMode(null); setA(''); setB(''); setError(null); };
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 4);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'set') {
      if (a.length !== 4) { setError('Use 4 digits.'); return; }
      if (a !== b) { setError("The two PINs don't match."); return; }
      await setPin(a); setOn(true); close();
    } else if (mode === 'off') {
      if (!(await checkPin(a))) { setError('Wrong PIN.'); return; }
      clearPin(); setOn(false); close();
    }
  };

  return (
    <div className="card">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><Lock size={18} /></span>
        <div className="flex-1 min-w-0">
          <h3 className="font-medium">App lock</h3>
          <p className="text-xs text-muted mt-0.5">Ask for a 4-digit PIN when Hisab opens on this device, and after 2 minutes away. Handy on a shared phone.</p>
        </div>
        <button onClick={() => setMode(on ? 'off' : 'set')} role="switch" aria-checked={on} aria-label="App lock"
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${on ? 'bg-brand' : 'bg-ink/15'}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>
      {on && <button onClick={() => setMode('set')} className="mt-2 ml-12 text-xs font-medium text-brand">Change PIN</button>}

      <Modal open={!!mode} onClose={close} title={mode === 'off' ? 'Turn off App lock' : on ? 'Change your PIN' : 'Set a PIN'}>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="pin-a">{mode === 'off' ? 'Current PIN' : 'New 4-digit PIN'}</label>
            <input id="pin-a" className="input font-mono tracking-[.5em] text-center text-xl" type="password" inputMode="numeric" autoComplete="off" autoFocus value={a} onChange={(e) => setA(digits(e.target.value))} />
          </div>
          {mode === 'set' && (
            <div>
              <label className="label" htmlFor="pin-b">Type it again</label>
              <input id="pin-b" className="input font-mono tracking-[.5em] text-center text-xl" type="password" inputMode="numeric" autoComplete="off" value={b} onChange={(e) => setB(digits(e.target.value))} />
            </div>
          )}
          {mode === 'set' && <p className="text-xs text-muted">Forgot it later? Tap "Forgot PIN" on the lock screen and log in again with your password. Your entries stay safe.</p>}
          {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" className="btn-secondary flex-1" onClick={close}>Cancel</button>
            <button type="submit" className="btn-primary flex-1">{mode === 'off' ? 'Turn off' : 'Save PIN'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

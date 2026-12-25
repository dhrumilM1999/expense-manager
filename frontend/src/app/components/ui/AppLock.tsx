import { useEffect, useRef, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import clsx from 'clsx';
import { checkPin, markUnlocked, needsUnlock, lockEnabled, LOCK_AFTER_MS, clearPin } from '@/lib/appLock';
import { useAuthStore } from '@/store/authStore';
import { useNavigate } from 'react-router-dom';
import { useLockScroll } from '@/lib/viewport';

/**
 * Full-screen PIN pad shown when App lock is on: when the app opens, and when you come back
 * after it was in the background for a couple of minutes.
 */
export default function AppLock() {
  const [locked, setLocked] = useState(needsUnlock);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(0);
  const [shake, setShake] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const [, tick] = useState(0);
  const hiddenAt = useRef(0);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  useLockScroll(locked);

  // Lock again after the app was hidden for a while; keep "last active" fresh while in use.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAt.current = Date.now(); if (!locked && lockEnabled()) markUnlocked(); }
      else if (hiddenAt.current && Date.now() - hiddenAt.current > LOCK_AFTER_MS && needsUnlock()) setLocked(true);
    };
    const keepFresh = window.setInterval(() => { if (!locked && document.visibilityState === 'visible' && lockEnabled()) markUnlocked(); }, 30_000);
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(keepFresh); };
  }, [locked]);

  useEffect(() => {
    if (!waitUntil) return;
    const t = setInterval(() => { tick((n) => n + 1); if (Date.now() >= waitUntil) setWaitUntil(0); }, 500);
    return () => clearInterval(t);
  }, [waitUntil]);

  const press = async (d: string) => {
    if (waitUntil) return;
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    if (await checkPin(next)) { markUnlocked(); setLocked(false); setPin(''); setWrong(0); return; }
    const n = wrong + 1; setWrong(n); setShake(true); setTimeout(() => { setShake(false); setPin(''); }, 450);
    if (n % 5 === 0) setWaitUntil(Date.now() + 30_000);
  };

  // Typing on a keyboard works too.
  useEffect(() => {
    if (!locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!locked) return null;
  const secs = waitUntil ? Math.ceil((waitUntil - Date.now()) / 1000) : 0;
  const forgot = () => {
    if (!confirm('Log out and remove the PIN from this device? Your entries are safe; log in again with your password.')) return;
    clearPin(); logout(); navigate('/login', { replace: true });
  };

  return (
    <div className="fixed inset-0 z-[80] bg-paper flex flex-col items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" aria-label="App locked">
      <span className="w-14 h-14 rounded-2xl bg-brand text-white flex items-center justify-center"><Lock size={26} /></span>
      <h2 className="font-display text-xl font-semibold mt-4">Enter your PIN</h2>
      <p className="text-sm text-muted mt-1 h-5">{secs ? `Too many tries. Wait ${secs} s.` : wrong ? 'Wrong PIN, try again.' : 'Hisab is locked on this device.'}</p>
      <div className={clsx('flex gap-3 mt-6', shake && 'animate-[shake_.4s]')} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={clsx('w-3.5 h-3.5 rounded-full border-2', i < pin.length ? 'bg-brand border-brand' : 'border-ink/25')} />)}
      </div>
      <div className="grid grid-cols-3 gap-3 mt-8 w-full max-w-[280px]">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} disabled={!!secs} className="h-16 rounded-2xl bg-surface border border-line text-2xl font-medium active:scale-95 active:bg-ink/5 disabled:opacity-40">{d}</button>
        ))}
        <span />
        <button onClick={() => press('0')} disabled={!!secs} className="h-16 rounded-2xl bg-surface border border-line text-2xl font-medium active:scale-95 active:bg-ink/5 disabled:opacity-40">0</button>
        <button onClick={() => setPin((p) => p.slice(0, -1))} className="h-16 rounded-2xl flex items-center justify-center text-muted active:scale-95" aria-label="Delete digit"><Delete size={22} /></button>
      </div>
      <button onClick={forgot} className="mt-8 text-sm text-muted underline underline-offset-4">Forgot PIN? Log out</button>
    </div>
  );
}


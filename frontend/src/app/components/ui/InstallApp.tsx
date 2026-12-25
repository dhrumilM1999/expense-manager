import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, SquarePlus, X, Smartphone } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { isIos, useInstall } from '@/lib/install';

const SNOOZE = 'em_install_snooze';
const ASK_AGAIN_MS = 30 * 864e5;

function useInstallAction(openNow = false) {
  const { event, installed, install } = useInstall();
  const [steps, setSteps] = useState(openNow && !installed);
  const start = () => { if (event) install(); else setSteps(true); };
  const guide = (
    <Modal open={steps} onClose={() => setSteps(false)} title="Install Hisab">
      {isIos() ? (
        <ol className="space-y-3 text-sm">
          <li className="flex items-center gap-3"><span className="w-9 h-9 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0"><Share size={18} /></span><span>Tap <strong>Share</strong> in Safari. If you don't see it, tap <strong>•••</strong> first.</span></li>
          <li className="flex items-center gap-3"><span className="w-9 h-9 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0"><SquarePlus size={18} /></span><span>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
          <li className="flex items-center gap-3"><span className="w-9 h-9 rounded-lg bg-brand text-white font-display text-lg flex items-center justify-center shrink-0">₹</span><span>Open <strong>Hisab</strong> from your home screen and log in once.</span></li>
        </ol>
      ) : event ? (
        <p className="text-sm">Hisab gets its own icon and opens in its own window, like any other app.</p>
      ) : (
        <p className="text-sm">Open your browser's menu (<strong>⋮</strong>) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>. If it isn't there, open this site in Chrome or Edge. Already installed it? Open <strong>Hisab</strong> from your apps.</p>
      )}
      {event
        ? <button className="btn-primary w-full mt-5" onClick={() => { setSteps(false); install(); }}><Download size={16} /> Install</button>
        : <button className="btn-primary w-full mt-5" onClick={() => setSteps(false)}>OK</button>}
    </Modal>
  );
  return { event, installed, start, guide };
}

/** Settings and the login page: Install the app. Hidden once you're using the installed one. */
export function InstallCard({ openNow }: { openNow?: boolean }) {
  const { installed, start, guide } = useInstallAction(openNow);
  if (installed) return null;
  return (
    <div className="card flex items-center gap-3">
      <span className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><Smartphone size={18} /></span>
      <div className="flex-1 min-w-0">
        <p className="font-medium">Install the app</p>
        <p className="text-xs text-muted">Opens full screen from your home screen, and shows your last balances without internet.</p>
      </div>
      <button onClick={start} className="btn-primary"><Download size={15} /> Install</button>
      {guide}
    </div>
  );
}

/** "Install app" in the side menu. */
export function InstallMenuItem() {
  const { installed, start, guide } = useInstallAction();
  if (installed) return null;
  return (
    <>
      <button type="button" onClick={start} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-brand hover:bg-brand/10">
        <Download size={18} strokeWidth={2} /> Install app
      </button>
      {/* The side menu is a moving panel; a window opened inside it would be stuck in there. */}
      {createPortal(guide, document.body)}
    </>
  );
}

/** A small offer on the dashboard, on phones only. Dismissed = not shown again for 30 days. */
export function InstallBanner() {
  const { event, installed, start, guide } = useInstallAction();
  const [hidden, setHidden] = useState(() => Date.now() - Number(localStorage.getItem(SNOOZE) || 0) < ASK_AGAIN_MS);
  const phone = window.matchMedia('(pointer: coarse)').matches;
  if (hidden || installed || !phone || !(event || isIos())) return null;
  const dismiss = () => { localStorage.setItem(SNOOZE, String(Date.now())); setHidden(true); };
  return (
    <div className="mb-2.5 flex items-center gap-2.5 rounded-xl border border-brand/20 bg-brand/5 pl-3 pr-1 py-2">
      <span className="w-8 h-8 rounded-lg bg-brand text-white font-display text-lg flex items-center justify-center shrink-0">₹</span>
      <p className="flex-1 min-w-0 text-sm leading-tight"><span className="font-medium block">Install Hisab</span><span className="text-xs text-muted">Opens like an app, right from your home screen</span></p>
      <button onClick={start} className="btn-primary py-1.5">Install</button>
      <button onClick={dismiss} className="p-2 text-muted" aria-label="Not now"><X size={15} /></button>
      {guide}
    </div>
  );
}

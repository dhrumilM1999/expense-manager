import { ReactNode } from 'react';

/** Centered logo + card used by the logged-out pages (forgot / reset password). */
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-paper px-3 sm:px-4">
      <div className="w-full max-w-sm">
        {/* A plain link: the home page is a separate static page (index.html), not part of the app. */}
        <a href="/" className="flex items-center gap-2 justify-center mb-6 sm:mb-8" aria-label="Hisab Ledger home page">
          <div className="w-10 h-10 rounded-xl bg-brand flex items-center justify-center text-white font-display text-xl font-semibold">₹</div>
          <span className="font-display text-2xl font-semibold tracking-tight">Hisab Ledger</span>
        </a>
        <div className="card">{children}</div>
      </div>
    </div>
  );
}

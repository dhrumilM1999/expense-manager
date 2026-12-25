import { X } from 'lucide-react';
import { ReactNode } from 'react';
import { useKeyboardInset, useLockScroll } from '@/lib/viewport';

export default function Modal({
  open, onClose, title, children, width = 'max-w-lg',
}: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  useLockScroll(open);
  const kb = useKeyboardInset(open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" style={{ paddingBottom: kb.bottom || undefined }}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className={`relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-soft w-full ${width} max-h-[90dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain`} style={kb.maxHeight ? { maxHeight: kb.maxHeight } : undefined}>
        <div className="mx-auto mt-2 mb-1 h-1.5 w-10 rounded-full bg-ink/10 sm:hidden" />
        <div className="flex items-center justify-between px-3 sm:px-5 py-2 sm:py-4 border-b border-line sticky top-0 bg-surface">
          <h3 className="font-display font-semibold text-lg">{title}</h3>
          <button onClick={onClose} className="p-2 -mr-2 rounded-lg hover:bg-ink/5"><X size={18} /></button>
        </div>
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5">{children}</div>
      </div>
    </div>
  );
}

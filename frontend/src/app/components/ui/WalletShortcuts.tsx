import { useState } from 'react';
import clsx from 'clsx';
import { Banknote, Zap } from 'lucide-react';
import WalletTopup, { WalletKind, topupLabel } from '@/components/forms/WalletTopup';
import { useFeatures } from '@/store/featureStore';

/**
 * The "load UPI Lite" and "withdraw cash" shortcuts, each switchable in Settings → Shortcuts.
 * variant 'buttons' = compact buttons for page headers; 'links' = small text links.
 */
export default function WalletShortcuts({ variant = 'buttons', onDone, className }: {
  variant?: 'buttons' | 'links'; onDone?: () => void; className?: string;
}) {
  const { upiButton, cashButton } = useFeatures();
  const [open, setOpen] = useState<WalletKind | null>(null);
  if (!upiButton && !cashButton) return null;

  const items: { kind: WalletKind; icon: typeof Zap; short: string; long: string; title: string }[] = [];
  if (upiButton) items.push({ kind: 'upi', icon: Zap, short: topupLabel('upi'), long: `Load ${topupLabel('upi')} to UPI Lite`, title: 'Load money into UPI Lite' });
  if (cashButton) items.push({ kind: 'cash', icon: Banknote, short: topupLabel('cash'), long: `Withdraw ${topupLabel('cash')} cash`, title: 'Withdraw cash into your cash wallet' });

  return (
    <>
      {items.map(({ kind, icon: Icon, short, long, title }) => variant === 'links' ? (
        <button key={kind} onClick={() => setOpen(kind)} title={title}
          className={clsx('flex items-center gap-1 text-xs font-medium text-brand hover:underline whitespace-nowrap', className)}>
          <Icon size={13} /> {long}
        </button>
      ) : (
        <button key={kind} onClick={() => setOpen(kind)} title={title} aria-label={title}
          className={clsx('btn-secondary px-2 sm:px-3', className)}>
          <Icon size={15} className="text-brand" /> {short}
        </button>
      ))}
      <WalletTopup kind={open ?? 'upi'} open={!!open} onClose={() => setOpen(null)} onDone={onDone} />
    </>
  );
}

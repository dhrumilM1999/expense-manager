import { create } from 'zustand';
import { api } from '@/lib/api';
import { Bill } from '@/types';
import { dueLabel, isPending, todayStr } from '@/lib/bills';
import { formatMoney } from '@/lib/format';

interface BillState {
  bills: Bill[];
  loaded: boolean;
  refreshBills: () => Promise<void>;
}

export const useBillStore = create<BillState>((set) => ({
  bills: [],
  loaded: false,
  refreshBills: async () => {
    try {
      const { data } = await api.get('/bills.php');
      set({ bills: data.bills ?? [], loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
}));

/** Bills that need paying now (inside their reminder window or overdue). */
export const usePendingBills = () => useBillStore((s) => s.bills.filter((b) => isPending(b)));

// ---------------------------------------------------------------------------
// Browser notifications — shown while the app is open in a tab, at most once
// per bill per day. (Calendar export covers reminders when the app is closed.)
// ---------------------------------------------------------------------------

const NOTIFIED_KEY = 'em_bill_notified';

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export function notifyPendingBills(bills: Bill[]) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const today = todayStr();
  let notified: Record<string, string> = {};
  try { notified = JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '{}'); } catch { /* reset */ }

  for (const b of bills.filter((x) => isPending(x, today))) {
    const key = `${b.id}:${b.next_due_date}`;
    if (notified[key] === today) continue;
    try {
      new Notification(`${b.name} — ${formatMoney(b.amount)}`, {
        body: `${dueLabel(b, today)}${b.account_name ? ` · pay from ${b.account_name}` : ''}`,
        tag: `bill-${b.id}`,
      });
      notified[key] = today;
    } catch {
      // Some browsers (e.g. Android Chrome) only allow notifications via a service worker.
      return;
    }
  }
  // Drop entries from earlier days so the map doesn't grow forever.
  Object.keys(notified).forEach((k) => { if (notified[k] !== today) delete notified[k]; });
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
}

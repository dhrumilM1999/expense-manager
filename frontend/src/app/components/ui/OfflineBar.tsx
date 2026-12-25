import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/** Says so when there's no internet: what you see is the last saved copy, and nothing can be added. */
export default function OfflineBar() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false); const off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="mb-2.5 flex items-center gap-2 rounded-xl bg-ink text-paper px-3 py-2 text-sm">
      <WifiOff size={15} className="shrink-0" />
      <span className="flex-1 min-w-0">No internet. You're seeing the last saved copy; add new entries once you're back online.</span>
    </div>
  );
}

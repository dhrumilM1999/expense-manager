import { Minus, Plus } from 'lucide-react';
import clsx from 'clsx';
import { todayStr } from '@/lib/bills';

/** Moves a "YYYY-MM-DD" (or "YYYY-MM-DDTHH:mm", keeping the time) by whole days. */
export function shiftDay(value: string, days: number): string {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10) + value.slice(10);
}

interface DateInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Also lets you pick the time; − and + still move the day. */
  withTime?: boolean;
  max?: string;
  required?: boolean;
  /** For the whole control (e.g. grid columns). */
  className?: string;
  /** For the date box itself (e.g. a smaller height). */
  inputClassName?: string;
  label?: string;
}

/**
 * Date box with a − and a + on its sides: one tap for the day before or after, so nearby dates
 * don't need the picker. Tapping the date still opens the picker as usual.
 */
export default function DateInput({ value, onChange, withTime, max, required, className, inputClassName, label = 'Date' }: DateInputProps) {
  const step = (days: number) => {
    // Empty (e.g. a filter not set yet): the first tap starts from today.
    if (!value) { onChange(withTime ? `${todayStr()}T12:00` : todayStr()); return; }
    const next = shiftDay(value, days);
    if (days > 0 && max && next > max) return;
    onChange(next);
  };
  const atMax = !!max && !!value && value.slice(0, 10) >= max.slice(0, 10);
  const btn = 'w-8 max-[399px]:w-6 shrink-0 flex items-center justify-center text-ink/70 hover:bg-ink/5 active:bg-ink/10 disabled:opacity-30 disabled:pointer-events-none transition-colors';
  return (
    <div className={clsx('flex min-w-0 rounded-lg sm:rounded-xl border border-line bg-surface overflow-hidden focus-within:border-brand focus-within:ring-1 focus-within:ring-brand', className)} role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => step(-1)} aria-label={`${label}: day before`} title="Day before"><Minus size={15} /></button>
      <input
        type={withTime ? 'datetime-local' : 'date'}
        className={clsx('input date-step', inputClassName)}
        value={value} max={max} required={required} aria-label={label}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className={btn} onClick={() => step(1)} disabled={atMax} aria-label={`${label}: day after`} title="Day after"><Plus size={15} /></button>
    </div>
  );
}

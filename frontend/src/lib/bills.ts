import { Bill, BillFrequency } from '@/types';
import { formatMoney } from '@/lib/format';

/** Everyday Indian bills, one tap to start a reminder. */
export interface BillPreset { name: string; emoji: string; frequency: BillFrequency; remind: number }
export const BILL_PRESETS: BillPreset[] = [
  { name: 'Light bill', emoji: '💡', frequency: 'monthly', remind: 3 },
  { name: 'Gas bill', emoji: '🔥', frequency: 'monthly', remind: 3 },
  { name: 'Mobile recharge', emoji: '📱', frequency: 'monthly', remind: 2 },
  { name: 'WiFi / Internet', emoji: '🌐', frequency: 'monthly', remind: 3 },
  { name: 'DTH / Cable TV', emoji: '📺', frequency: 'monthly', remind: 2 },
  { name: 'Water bill', emoji: '🚰', frequency: 'quarterly', remind: 5 },
  { name: 'House rent', emoji: '🏠', frequency: 'monthly', remind: 3 },
  { name: 'Loan EMI', emoji: '🏦', frequency: 'monthly', remind: 3 },
  { name: 'Credit card bill', emoji: '💳', frequency: 'monthly', remind: 5 },
  { name: 'Insurance / LIC premium', emoji: '🛡️', frequency: 'yearly', remind: 15 },
  { name: 'School / tuition fees', emoji: '🎒', frequency: 'quarterly', remind: 7 },
  { name: 'Maid / milk / newspaper', emoji: '🥛', frequency: 'monthly', remind: 1 },
  { name: 'Society maintenance', emoji: '🏢', frequency: 'monthly', remind: 3 },
  { name: 'SIP / RD instalment', emoji: '📈', frequency: 'monthly', remind: 2 },
];

export const FREQUENCY_LABEL: Record<BillFrequency, string> = {
  once: 'One time', monthly: 'Every month', quarterly: 'Every 3 months', yearly: 'Every year',
};

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const toUtc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));

/** Whole days from today until the bill's due date (negative = overdue). */
export const daysUntil = (ymd: string, today = todayStr()) => Math.round((toUtc(ymd) - toUtc(today)) / 86_400_000);

export type BillStatus = 'overdue' | 'today' | 'soon' | 'upcoming';

export function billStatus(b: Bill, today = todayStr()): BillStatus {
  const d = daysUntil(b.next_due_date, today);
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  if (d <= b.remind_days_before) return 'soon';
  return 'upcoming';
}

/** A bill is "pending" once it is inside its reminder window or past due. */
export const isPending = (b: Bill, today = todayStr()) => !!b.is_active && billStatus(b, today) !== 'upcoming';

export function dueLabel(b: Bill, today = todayStr()): string {
  const d = daysUntil(b.next_due_date, today);
  if (d < 0) return `Overdue by ${-d} day${d === -1 ? '' : 's'}`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `Due in ${d} days`;
}

export const formatDue = (ymd: string) =>
  new Date(toUtc(ymd)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

// ---------------------------------------------------------------------------
// Calendar export
// ---------------------------------------------------------------------------

/**
 * RRULE that keeps the bill's original day of month. For days 29-31 it lists 28..day and takes the
 * last one that exists (BYSETPOS=-1), so "31st" lands on Feb 28, Apr 30, … like the app does.
 */
function rrule(b: Bill): string | null {
  if (b.frequency === 'once') return null;
  const day = b.due_day;
  const byDay = day > 28
    ? `BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`
    : `BYMONTHDAY=${day}`;
  if (b.frequency === 'yearly') return `RRULE:FREQ=YEARLY;BYMONTH=${+b.next_due_date.slice(5, 7)};${byDay}`;
  return `RRULE:FREQ=MONTHLY;INTERVAL=${b.frequency === 'quarterly' ? 3 : 1};${byDay}`;
}

const compact = (ymd: string) => ymd.replace(/-/g, '');
const nextDay = (ymd: string) => {
  const d = new Date(toUtc(ymd) + 86_400_000);
  return d.toISOString().slice(0, 10);
};
const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

const eventTitle = (b: Bill) => `Pay ${b.name} (${formatMoney(b.amount)})`;
const eventDetails = (b: Bill) =>
  [`Amount: ${formatMoney(b.amount)}`, b.account_name ? `From: ${b.account_name}` : '', b.notes ?? '']
    .filter(Boolean).join('\n');

/** .ics file with one all-day (repeating) event per bill, each with reminders before and on the day. */
export function buildIcs(bills: Bill[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Expense Manager//Bills//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const b of bills) {
    const rule = rrule(b);
    lines.push(
      'BEGIN:VEVENT',
      `UID:bill-${b.id}@expense-manager`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(b.next_due_date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(b.next_due_date))}`,
      ...(rule ? [rule] : []),
      `SUMMARY:${icsEscape(eventTitle(b))}`,
      `DESCRIPTION:${icsEscape(eventDetails(b))}`,
      'TRANSP:TRANSPARENT',
      ...(b.remind_days_before > 0
        ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(`${b.name} due in ${b.remind_days_before} days`)}`,
           `TRIGGER:-P${b.remind_days_before}D`, 'END:VALARM']
        : []),
      // 9 AM on the due date
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(`${b.name} is due today`)}`, 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadIcs(bills: Bill[], filename = 'bills.ics') {
  const blob = new Blob([buildIcs(bills)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens Google Calendar's "new event" screen pre-filled with this bill (the user saves it there). */
export function googleCalendarUrl(b: Bill): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: eventTitle(b),
    dates: `${compact(b.next_due_date)}/${compact(nextDay(b.next_due_date))}`,
    details: eventDetails(b),
  });
  const rule = rrule(b);
  if (rule) params.set('recur', rule);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

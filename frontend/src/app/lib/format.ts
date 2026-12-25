export function formatMoney(value: number | string, currency = 'INR'): string {
  const n = typeof value === 'string' ? parseFloat(value) : value;
  const symbols: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
  const symbol = symbols[currency] ?? currency + ' ';
  const sign = n < 0 ? '-' : '';
  return `${sign}${symbol}${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Whole rupees, no paise — for small tiles on phones where the full figure would be cut off. */
export function formatMoneyShort(value: number | string, currency = 'INR'): string {
  const n = typeof value === 'string' ? parseFloat(value) : value;
  const symbols: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
  const symbol = symbols[currency] ?? currency + ' ';
  const sign = n < 0 ? '-' : '';
  return `${sign}${symbol}${Math.round(Math.abs(n)).toLocaleString('en-IN')}`;
}

/** Short axis labels in Indian units: 2.1L, 1.5Cr, 12k. */
export function formatAxis(value: number): string {
  const a = Math.abs(value), sign = value < 0 ? '-' : '';
  const trim = (n: number) => String(Math.round(n * 10) / 10);
  if (a >= 1e7) return `${sign}${trim(a / 1e7)}Cr`;
  if (a >= 1e5) return `${sign}${trim(a / 1e5)}L`;
  if (a >= 1e3) return `${sign}${trim(a / 1e3)}k`;
  return `${sign}${Math.round(a)}`;
}

export function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function todayInputValue(): string {
  return new Date().toISOString().slice(0, 16);
}

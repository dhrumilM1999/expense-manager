import clsx from 'clsx';
import { formatMoney, formatMoneyShort } from '@/lib/format';

/** Inflow (positive) and expense (negative) totals, as the sheet shows them. */
export interface Totals { inflow: number; expense: number }

/**
 * Sheet-style summary: one row per key with Total Inflow / Total Expense / In Hand, plus a Total row.
 * Pass `balance` to show a real balance (e.g. account balance incl. transfers) instead of inflow + expense.
 */
export default function SummaryTable({ title, rows, label = (k) => k, onPick, balance }: {
  title: string;
  rows: [string, Totals][];
  balance?: (k: string) => number;
  label?: (k: string) => string;
  onPick?: (k: string) => void;
}) {
  const totalHand = rows.reduce((s, [k, v]) => s + (balance ? balance(k) : v.inflow + v.expense), 0);
  const total = rows.reduce((s, [, v]) => ({ inflow: s.inflow + v.inflow, expense: s.expense + v.expense }), { inflow: 0, expense: 0 });
  const cell = (n: number) => (
    <td className={clsx('px-1.5 sm:px-2 py-1 sm:py-1.5 text-right font-mono whitespace-nowrap', n < 0 ? 'amount-expense' : n > 0 ? 'amount-income' : 'text-muted')} title={formatMoney(n)}>
      {/* Phones: whole rupees so all columns fit without sideways scrolling */}
      <span className="sm:hidden">{formatMoneyShort(n)}</span>
      <span className="hidden sm:inline">{formatMoney(n)}</span>
    </td>
  );
  return (
    <div className="card !p-0 overflow-x-auto min-w-0">
      <table className="w-full text-[11px] sm:text-xs">
        <thead className="bg-ink/[0.03] text-left uppercase tracking-wide text-muted">
          <tr>
            <th className="px-2 py-1.5 sm:py-2 font-medium">{title}</th>
            <th className="px-1.5 sm:px-2 py-1.5 sm:py-2 font-medium text-right">Inflow</th>
            <th className="px-1.5 sm:px-2 py-1.5 sm:py-2 font-medium text-right">Expense</th>
            <th className="px-1.5 sm:px-2 py-1.5 sm:py-2 font-medium text-right">In Hand</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-t border-line hover:bg-ink/[0.02] cursor-pointer" onClick={() => onPick?.(k)}>
              <td className="px-2 py-1 sm:py-1.5 font-medium max-w-[6.5rem] sm:max-w-none truncate sm:whitespace-normal" title={label(k)}>{label(k)}</td>
              {cell(v.inflow)}{cell(v.expense)}{cell(balance ? balance(k) : v.inflow + v.expense)}
            </tr>
          ))}
          <tr className="border-t-2 border-line font-semibold">
            <td className="px-2 py-1 sm:py-1.5">Total</td>
            {cell(total.inflow)}{cell(total.expense)}{cell(totalHand)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

import DateInput from '@/components/ui/DateInput';
import { useForm } from 'react-hook-form';
import AccountOptions from '@/components/ui/AccountOptions';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAppStore } from '@/store/appStore';
import { api, apiErrorMessage } from '@/lib/api';
import { Transaction } from '@/types';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import AmountInput from '@/components/ui/AmountInput';
import { guessCategoryId } from '@/lib/categoryGuess';

// Sheet-style entry: the amount's sign decides the type (-1000 = expense, 1000 = income),
// the category is picked from the description, and only a date (no time) is asked for.
const schema = z.object({
  amount: z.coerce.number().refine((n) => n !== 0, 'Enter an amount (use - for expense)'),
  account_id: z.coerce.number().min(1, 'Select an account'),
  txn_date: z.string().min(1, 'Pick a date'),
  description: z.string().optional(),
  notes: z.string().optional(),
  tags: z.string().optional(),
});
type FormData = z.infer<typeof schema>;

const todayDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function TransactionForm({
  defaultType = 'expense', existing, copyFrom, defaultAccountId, onSaved, onCancel, initialCategoryId, initialDescription,
}: {
  defaultType?: 'income' | 'expense'; existing?: Transaction; onSaved: () => void; onCancel: () => void;
  /** Start a new entry from this one (same amount / account / text, today's date). */
  copyFrom?: Transaction;
  defaultAccountId?: number;
  initialCategoryId?: number; initialDescription?: string;
}) {
  const { accounts, categories } = useAppStore();
  const [serverError, setServerError] = useState<string | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const activeAccounts = accounts.filter((a) => !a.is_archived);

  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: (existing ?? copyFrom) ? {
      amount: ((existing ?? copyFrom)!.type === 'expense' ? -1 : 1) * Number((existing ?? copyFrom)!.amount),
      account_id: (existing ?? copyFrom)!.account_id ?? undefined,
      txn_date: existing ? existing.txn_date.slice(0, 10) : todayDate(),
      description: (existing ?? copyFrom)!.description ?? '',
      notes: (existing ?? copyFrom)!.notes ?? '',
      tags: (existing ?? copyFrom)!.tags ?? '',
    } : {
      txn_date: todayDate(),
      account_id: defaultAccountId ?? (activeAccounts.length === 1 ? activeAccounts[0].id : undefined),
      description: initialDescription ?? '',
    },
  });

  const amount = Number(watch('amount')) || 0;
  // Expense / Income switch. Typing "-" always means expense (like the sheet); a plain number follows the switch.
  const [kind, setKind] = useState<'income' | 'expense'>(
    (existing ?? copyFrom)?.type === 'income' ? 'income' : (existing ?? copyFrom)?.type === 'expense' ? 'expense' : defaultType
  );
  useEffect(() => { if (amount < 0) setKind('expense'); }, [amount]);
  const type: 'income' | 'expense' = amount < 0 ? 'expense' : kind;
  const pickKind = (k: 'income' | 'expense') => {
    setKind(k);
    if (amount !== 0) setValue('amount', k === 'expense' ? -Math.abs(amount) : Math.abs(amount), { shouldValidate: true });
  };

  const onSubmit = async (data: FormData) => {
    setServerError(null);
    const txnType: 'income' | 'expense' = data.amount < 0 ? 'expense' : kind;
    // Keep the existing (or quick-bill) category when it still fits the type; otherwise
    // pick one from the description.
    const keepCategory = existing && existing.type === txnType && existing.category_id
      ? existing.category_id
      : !existing && initialCategoryId && txnType === defaultType ? initialCategoryId : null;
    const category_id = keepCategory ?? guessCategoryId(categories, data.description ?? '', txnType);
    try {
      let receipt_path: string | undefined;
      if (receiptFile) {
        setUploading(true);
        const fd = new FormData();
        fd.append('receipt', receiptFile);
        const up = await api.post('/upload.php', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        receipt_path = up.data.path;
        setUploading(false);
      }
      const payload = {
        type: txnType,
        amount: Math.abs(data.amount),
        account_id: data.account_id,
        category_id,
        expense_group_id: existing?.expense_group_id ?? null,
        // Keep the original time of day when the date wasn't changed.
        txn_date: `${data.txn_date} ${existing && existing.txn_date.slice(0, 10) === data.txn_date ? existing.txn_date.slice(11, 19) : '12:00:00'}`,
        description: data.description,
        notes: data.notes,
        tags: data.tags,
        receipt_path,
      };
      if (existing) {
        await api.put('/transactions.php', { id: existing.id, ...payload });
      } else {
        await api.post('/transactions.php', payload);
      }
      onSaved();
    } catch (err) {
      setUploading(false);
      setServerError(apiErrorMessage(err, 'Could not save transaction.'));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="label !mb-0">Amount</label>
          <div className="inline-flex rounded-lg bg-ink/5 p-0.5 text-xs font-semibold">
            {(['expense', 'income'] as const).map((k) => (
              <button key={k} type="button" onClick={() => pickKind(k)}
                className={clsx('px-2.5 py-1 rounded-md transition-colors',
                  type === k ? (k === 'expense' ? 'bg-expense text-white' : 'bg-income text-white') : 'text-muted')}>
                {k === 'expense' ? '− Expense' : '+ Income'}
              </button>
            ))}
          </div>
        </div>
        <AmountInput
          value={watch('amount')}
          onChange={(n) => setValue('amount', n, { shouldValidate: true })}
          placeholder="-1000 expense · 1000 income"
          allowNegative
          autoFocus
        />
        {errors.amount && <p className="text-xs text-expense mt-1">{errors.amount.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Account</label>
          <select className="input" {...register('account_id')}>
            <option value="">Select…</option>
            <AccountOptions accounts={activeAccounts} />
          </select>
          {errors.account_id && <p className="text-xs text-expense mt-1">{errors.account_id.message}</p>}
        </div>
        <div>
          <label className="label">Date</label>
          <DateInput value={watch('txn_date') ?? ''} onChange={(v) => setValue('txn_date', v, { shouldValidate: true })} />
          {errors.txn_date && <p className="text-xs text-expense mt-1">{errors.txn_date.message}</p>}
        </div>
      </div>

      <div>
        <label className="label">Description</label>
        <input className="input" placeholder="e.g. petrol, light bill" {...register('description')} />
      </div>

      <div>
        <label className="label">Notes</label>
        <textarea className="input" rows={2} placeholder="Optional details" {...register('notes')} />
      </div>

      <div>
        <label className="label">Tags (comma-separated)</label>
        <input className="input" placeholder="e.g. weekend, family" {...register('tags')} />
      </div>

      <div>
        <label className="label">Receipt</label>
        <input
          className="input file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-brand/10 file:text-brand file:text-sm"
          type="file" accept="image/*,application/pdf"
          onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
        />
        {existing?.receipt_path && !receiptFile && <p className="text-xs text-muted mt-1">Existing receipt will be kept unless you upload a new one.</p>}
      </div>

      {serverError && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{serverError}</p>}

      <div className="flex gap-2 pt-2">
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
        <button type="submit" disabled={isSubmitting || uploading} className="btn-primary flex-1">
          {uploading ? 'Uploading…' : isSubmitting ? 'Saving…' : existing ? 'Save changes' : type === 'expense' ? 'Add expense' : 'Add income'}
        </button>
      </div>
    </form>
  );
}

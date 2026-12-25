export type TxnType = 'income' | 'expense' | 'transfer';
export type AccountType = 'cash' | 'bank' | 'credit_card' | 'wallet' | 'upi' | 'other' | 'person';

export interface User {
  id: number;
  name: string;
  email: string;
  currency: string;
  theme: 'light' | 'dark';
  /** Only decides whether the Users link shows; the server checks the role itself. */
  is_superadmin?: boolean;
}

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  /** Accounts sharing a bank_group are sub-accounts (pockets) of one real bank account. */
  bank_group: string | null;
  /** 1 = entries stay out of income / expense totals (e.g. a Bonus pocket); balance still counts. */
  exclude_from_totals: number;
  opening_balance: string | number;
  current_balance: string | number;
  color: string;
  is_archived: number;
}

export interface Category {
  id: number;
  name: string;
  type: 'income' | 'expense';
  icon: string;
  color: string;
}

export interface ExpenseGroup {
  id: number;
  name: string;
  icon: string;
  color: string;
  is_default: number;
}

export interface Transaction {
  id: number;
  type: TxnType;
  amount: string | number;
  expense_group_id: number | null;
  category_id: number | null;
  account_id: number | null;
  to_account_id: number | null;
  payment_method: string | null;
  txn_date: string;
  description: string | null;
  notes: string | null;
  receipt_path: string | null;
  tags: string | null;
  category_name?: string;
  category_color?: string;
  group_name?: string;
  group_color?: string;
  account_name?: string;
  to_account_name?: string;
}

/** Totals for everything matching the current filters (GET /transactions.php). */
export interface TxnSummary { income: number; expense: number; transfer_in: number; transfer_out: number }

export interface Budget {
  id: number;
  category_id: number | null;
  expense_group_id: number | null;
  amount: string | number;
  period_month: number;
  period_year: number;
  category_name?: string;
  category_color?: string;
  group_name?: string;
  spent?: number;
}

export interface DashboardData {
  current_balance: number;
  total_income: number;
  total_expense: number;
  savings: number;
  overall_budget: number | null;
  recent_transactions: Transaction[];
  top_categories: { name: string; color: string; total: number }[];
  spending_by_group: { name: string; color: string; total: number }[];
  income_vs_expense_trend: { month: string; income: number; expense: number }[];
  account_summary: { id: number; name: string; type: string; bank_group: string | null; color: string; inflow: number; expense: number; balance: number; last_txn: string | null }[];
  month_summary: { month: string; inflow: number; expense: number }[];
}

export type BillFrequency = 'once' | 'monthly' | 'quarterly' | 'yearly';

export interface Bill {
  id: number;
  name: string;
  amount: string | number;
  account_id: number | null;
  category_id: number | null;
  frequency: BillFrequency;
  due_day: number;
  next_due_date: string; // YYYY-MM-DD
  remind_days_before: number;
  notes: string | null;
  is_active: number;
  last_paid_date: string | null;
  account_name?: string | null;
  category_name?: string | null;
}

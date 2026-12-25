import { Category } from '@/types';

// Keyword → category name, so an entry lands in a sensible category from its
// description alone (the forms no longer ask for one). First match wins; no match → "Others".
const CATEGORY_GUESS: { re: RegExp; name: string; type: 'income' | 'expense' }[] = [
  { re: /payoneer|ebay|payout|freelanc/i, name: 'Freelancing', type: 'income' },
  { re: /ipo/i, name: 'Investment Return', type: 'income' },
  { re: /salary/i, name: 'Salary', type: 'income' },
  { re: /inflow/i, name: 'Family Inflow', type: 'income' },
  { re: /light|electric/i, name: 'Electricity', type: 'expense' },
  { re: /\bgas\b/i, name: 'Gas', type: 'expense' },
  { re: /petrol|diesel|fuel/i, name: 'Fuel', type: 'expense' },
  { re: /\bemi\b/i, name: 'EMI', type: 'expense' },
  { re: /ipo/i, name: 'Investment', type: 'expense' },
  { re: /zomato|swiggy|dosa|food|pizza|hotel/i, name: 'Food', type: 'expense' },
  { re: /movie|netflix|ticket/i, name: 'Entertainment', type: 'expense' },
  { re: /fasttag|fastag|toll|travel|bus|train|uber|ola/i, name: 'Travel', type: 'expense' },
  { re: /kapda|kapada|cloth|buds|amazon|flipkart|shopping/i, name: 'Shopping', type: 'expense' },
  { re: /milk|doodh/i, name: 'Milk', type: 'expense' },
  { re: /grocery|kirana/i, name: 'Grocery', type: 'expense' },
  { re: /recharge|internet|wifi/i, name: 'Internet', type: 'expense' },
  { re: /doctor|medical|medicine/i, name: 'Medical', type: 'expense' },
];

export function guessCategoryId(categories: Category[], text: string, type: 'income' | 'expense'): number | null {
  const hit = CATEGORY_GUESS.find((g) => g.type === type && g.re.test(text));
  const name = (hit?.name ?? 'Others').toLowerCase();
  return categories.find((c) => c.type === type && c.name.toLowerCase() === name)?.id ?? null;
}

/**
 * Sub-accounts: accounts that share a `bank_group` (e.g. "2801") are pockets of one real bank
 * account. Each pocket keeps its own balance; the group's balance is their sum.
 */

interface Groupable { id: number; name: string; bank_group: string | null }

export type AccountEntry<T> =
  | { kind: 'single'; account: T }
  | { kind: 'group'; name: string; accounts: T[] };

/** Keeps the original order; a group appears where its first member does. */
export function groupAccounts<T extends Groupable>(list: T[]): AccountEntry<T>[] {
  const out: AccountEntry<T>[] = [];
  const groups = new Map<string, { kind: 'group'; name: string; accounts: T[] }>();
  for (const a of list) {
    const g = a.bank_group?.trim();
    if (!g) { out.push({ kind: 'single', account: a }); continue; }
    let entry = groups.get(g);
    if (!entry) { entry = { kind: 'group', name: g, accounts: [] }; groups.set(g, entry); out.push(entry); }
    entry.accounts.push(a);
  }
  return out;
}

/** Group names in use, for the "Bank" field's suggestions. */
export const bankGroupNames = (list: Groupable[]) =>
  Array.from(new Set(list.map((a) => a.bank_group?.trim()).filter(Boolean) as string[]));

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "2801 MD" inside group "2801" → "MD". Falls back to the full name. */
export function subName(a: Groupable): string {
  const g = a.bank_group?.trim();
  if (!g) return a.name;
  const short = a.name.replace(new RegExp(`^${escapeRe(g)}[\\s\\-_:·.]*`, 'i'), '').trim();
  return short || a.name;
}

/** Ledger / navigation filter value for a whole group. */
export const groupFilter = (name: string) => `g:${name}`;

/** Account ids a filter value covers ('' = all, 'g:2801' = every pocket of 2801, '12' = one account). */
export function idsForFilter(filter: string, list: Groupable[]): Set<number> | null {
  if (!filter) return null;
  if (filter.startsWith('g:')) {
    const g = filter.slice(2);
    return new Set(list.filter((a) => a.bank_group?.trim() === g).map((a) => a.id));
  }
  return new Set([Number(filter)]);
}

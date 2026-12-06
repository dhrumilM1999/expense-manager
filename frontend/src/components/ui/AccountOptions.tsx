import { Account } from '@/types';
import { groupAccounts, subName } from '@/lib/accountGroups';
import { formatMoney } from '@/lib/format';

/** <option>s for an account <select>, with sub-accounts listed under their bank (<optgroup>). */
export default function AccountOptions({ accounts, showBalance = false }: { accounts: Account[]; showBalance?: boolean }) {
  const label = (a: Account, name: string) => (showBalance ? `${name} · ${formatMoney(a.current_balance)}` : name);
  return (
    <>
      {groupAccounts(accounts).map((e) =>
        e.kind === 'single' ? (
          <option key={e.account.id} value={e.account.id}>{label(e.account, e.account.name)}</option>
        ) : (
          <optgroup key={`g:${e.name}`} label={`${e.name} (bank)`}>
            {e.accounts.map((a) => <option key={a.id} value={a.id}>{label(a, `${e.name} · ${subName(a)}`)}</option>)}
          </optgroup>
        )
      )}
    </>
  );
}

// One real account can reach us through two Plaid connections: Betterment linked
// once for its cash (transactions) and again for its positions (investments).
// Each connection has its own account row, so a plain sum counts the money twice.

export type LinkedAccount = {
  id: string; institution: string | null; mask: string | null; account_type: string | null
  plaid_item_id: string | null; products: string[] | null
}

/** Keep one row per real account: same institution, last four digits and type, from different connections.
 *  Investment accounts keep the row that has positions; bank accounts keep the one that has transactions.
 *  Two rows inside one connection are always two accounts, and a row without last four digits is never matched. */
export function dropDuplicateAccounts<T extends LinkedAccount>(accounts: T[], holdingsCount: (id: string) => number): T[] {
  const score = (a: T) => {
    const wanted = a.account_type === 'investment' ? 'investments' : 'transactions'
    return (a.plaid_item_id ? 4 : 0) + (a.products?.includes(wanted) ? 2 : 0) + (holdingsCount(a.id) > 0 ? 1 : 0)
  }
  const groups = new Map<string, T[]>()
  for (const a of accounts) {
    if (!a.institution || !a.mask) continue
    const key = [a.institution.toLowerCase(), a.mask, a.account_type ?? ''].join('|')
    groups.set(key, [...(groups.get(key) ?? []), a])
  }
  const drop = new Set<string>()
  for (const rows of groups.values()) {
    const best = rows.reduce((x, y) => (score(y) > score(x) ? y : x))
    for (const r of rows) if (r.plaid_item_id !== best.plaid_item_id) drop.add(r.id)
  }
  return accounts.filter((a) => !drop.has(a.id))
}

/** The share of a stock plan's listed positions the household owns today. A plan lists shares that have
 *  not vested next to the ones that have, while its balance counts only what could be taken out now.
 *  Every other kind of account owns all it lists. */
export function ownedShare(a: { account_subtype: string | null; balance_current_cents: number | null }, listed_cents: number): number {
  if (a.account_subtype !== 'stock plan' || a.balance_current_cents == null || listed_cents <= 0) return 1
  const share = Math.max(0, Number(a.balance_current_cents)) / listed_cents
  return share > 0.95 ? 1 : share // the balance and the prices can be a day apart
}

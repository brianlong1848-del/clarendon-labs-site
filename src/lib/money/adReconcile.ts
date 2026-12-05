// ─── Ad spend reconciliation: platform lifetime vs ad_spend ─────────────────
//
// Pure helpers for /api/cron/ad-spend (2026-12-05). Each ad account's lifetime
// spend, as the platform itself reports it, is compared with what ad_spend
// holds for that account. More than $1 apart means days are missing (a
// campaign deleted before it was synced, a window never pulled), so the cron
// re-pulls the account from its first spend and, if it is still off, sends a
// Studio notification.
//
// A "ledger" account is one whose ads were bought inside an app through the
// App Store (Meta "Funds for ads"): no ad_spend rows on purpose, the Money
// ledger's in-app boost rows are the record. It is only flagged when the
// platform says more was spent than the ledger shows was bought.

export type LifetimeAccount = {
  platform: 'tiktok' | 'meta' | 'apple'
  advertiser_id: string
  /** "TikTok · Rolligan", "Meta · Clarendon Labs", "Apple Ads". */
  label: string
  /** Platform lifetime spend, cents; null when it could not be read. */
  lifetime_cents: number | null
  error?: string
  /** 'ad_spend' (default) or 'ledger' (in-app purchases, compared with the ledger's boost rows). */
  against?: 'ad_spend' | 'ledger'
  /** For a ledger account: what the ledger's boost rows for it add up to, cents. */
  ledger_cents?: number
}
export type StoredAccount = { platform: string; advertiser_id: string; spend_cents: number }
export type ReconcileRow = LifetimeAccount & {
  /** What Money holds for the account (ad_spend, or the ledger's boosts). */
  held_cents: number
  /** lifetime − held; null when the lifetime is unreadable. */
  diff_cents: number | null
  /** Off by more than the tolerance. */
  off: boolean
}

export const TOLERANCE_CENTS = 100

export function reconcile(accounts: LifetimeAccount[], stored: StoredAccount[], tolerance = TOLERANCE_CENTS): ReconcileRow[] {
  const held = new Map<string, number>()
  for (const s of stored) held.set(`${s.platform}:${s.advertiser_id}`, (held.get(`${s.platform}:${s.advertiser_id}`) ?? 0) + (Number(s.spend_cents) || 0))
  return accounts.map((a) => {
    const ledger = a.against === 'ledger'
    const h = ledger ? a.ledger_cents ?? 0 : held.get(`${a.platform}:${a.advertiser_id}`) ?? 0
    const diff = a.lifetime_cents == null ? null : a.lifetime_cents - h
    // Ledger rows include App Store tax and unspent funds, so only "spent more than bought" is wrong.
    const off = diff != null && (ledger ? diff > tolerance : Math.abs(diff) > tolerance)
    return { ...a, held_cents: h, diff_cents: diff, off }
  })
}

const usd = (c: number) => `$${(c / 100).toFixed(2)}`

/** The Studio notification for the accounts that are still off, or null when none are. */
export function reconcileNotice(rows: ReconcileRow[], day: string): { title: string; body: string; dedupe: string } | null {
  const off = rows.filter((r) => r.off && r.diff_cents != null)
  if (!off.length) return null
  const gap = off.reduce((t, r) => t + Math.abs(r.diff_cents!), 0)
  const line = (r: ReconcileRow) => `${r.label}: platform ${usd(r.lifetime_cents!)}, Money ${usd(r.held_cents)}`
  return {
    title: `Ad spend is off by ${usd(gap)}`,
    body: off.slice(0, 3).map(line).join(' · ') + (off.length > 3 ? ` · +${off.length - 3} more` : ''),
    // Once a day per set of accounts, not once per sync.
    dedupe: `ad-reconcile:${day}:${off.map((r) => `${r.platform}:${r.advertiser_id}`).sort().join(',')}`,
  }
}

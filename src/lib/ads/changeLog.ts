// ─── Ad change log: who changed what (2026-11-28) ────────────────────────────
//
// Every on/off, pause/resume, delete and budget change the console or Studio
// makes to a campaign, ad set / ad group or ad goes through ./control.ts, which
// writes one studio_ad_actions row per object changed: who (the signed-in admin
// email), platform, object id + level, from → to, source (web | studio |
// system) and the timestamp (created_at). This file is the pure part (no I/O)
// so it can be unit-tested; control.ts does the reads, writes and inserts.
//
// The request context (actor + source) rides on AsyncLocalStorage: an API
// route wraps its work in withAdContext(), and every control.ts call made
// under it — however deep (a promotion's failure cleanup, duplicate-as-traffic
// pausing the original) — logs with that actor. Anything outside a route
// context logs as source 'system' with no actor, so it still shows up.

import { AsyncLocalStorage } from 'node:async_hooks'

export type AdPlatform = 'meta' | 'tiktok'
export type AdLevel = 'campaign' | 'adset' | 'adgroup' | 'ad'
export type AdSource = 'web' | 'studio' | 'system'
export type ChangeField = 'status' | 'daily_budget'
export type AdContext = { actor: string | null; source: AdSource }

export type AdChange = {
  platform: AdPlatform
  level: AdLevel
  object_id: string
  field: ChangeField
  /** Platform value before the change (null when it couldn't be read). Budgets in cents. */
  from: string | number | null
  to: string | number
  app?: string | null
  /** The campaign the object belongs to (= object_id for a campaign). */
  campaign_id?: string | null
  /** Why: the button / flow that made the change, e.g. 'pause', 'promotion_cleanup'. */
  reason?: string
  extra?: Record<string, unknown>
}

const store = new AsyncLocalStorage<AdContext>()
const SYSTEM: AdContext = { actor: null, source: 'system' }

/** Runs fn with this actor + source attached to every ad change made under it. */
export const withAdContext = <T>(ctx: AdContext, fn: () => Promise<T>): Promise<T> => store.run(ctx, fn)
export const adContext = (): AdContext => store.getStore() ?? SYSTEM

/** The x-studio-client header → source. The Studio iPhone app sends 'ios'. */
export const sourceFrom = (studioClientHeader: string | null | undefined): AdSource =>
  studioClientHeader === 'ios' || studioClientHeader === 'studio' ? 'studio' : 'web'

const str = (v: string | number | null | undefined) => (v == null || v === '' ? null : String(v))

/** The studio_ad_actions row for one change. */
export function changeRow(c: AdChange, ctx: AdContext, outcome: { ok: true } | { ok: false; error: string }) {
  return {
    app: c.app ?? null,
    platform: c.platform,
    action_type: c.field === 'status' ? 'set_status' : 'set_budget',
    campaign_id: c.campaign_id ?? (c.level === 'campaign' ? c.object_id : null),
    level: c.level,
    object_id: c.object_id,
    from_value: str(c.from),
    to_value: String(c.to),
    actor: ctx.actor,
    source: ctx.source,
    status: outcome.ok ? 'done' as const : 'failed' as const,
    error: outcome.ok ? null : outcome.error,
    source_ids: { field: c.field, ...(c.reason ? { reason: c.reason } : {}), ...(c.extra ?? {}) },
  }
}

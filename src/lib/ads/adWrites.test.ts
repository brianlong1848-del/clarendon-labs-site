// Run: npm test. Guard: every Meta / TikTok on-off, delete or budget write in
// the codebase goes through src/lib/ads/control.ts (which logs each change to
// studio_ad_actions). A raw write anywhere else fails this test — route it
// through metaSetStatus / metaSetBudget / tiktokSetStatus / tiktokSetBudget.
// Creating a campaign / ad set / ad with an initial status is not a change and
// is not matched (its first argument is an account path like `${act()}/ads`).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SRC = join(import.meta.dirname, '..', '..')
const ALLOWED = new Set(['lib/ads/control.ts'])

const RAW_WRITES: { what: string; re: RegExp }[] = [
  { what: 'TikTok status update endpoint', re: /\/(?:campaign|adgroup|ad)\/status\/update\// },
  { what: 'TikTok budget update endpoint', re: /\/(?:campaign|adgroup)\/budget\/update\// },
  { what: 'TikTok Smart+ status/budget endpoint', re: /smart_plus\/[a-z_]+\/(?:status|budget)\/update/ },
  // post(id, { status | daily_budget | lifetime_budget: ... }) / metaPost(...) on an existing object
  { what: 'Meta status/budget write on an existing object', re: /\b(?:post|metaPost)\(\s*[A-Za-z_$][\w$.]*\s*,\s*\{\s*(?:status|daily_budget|lifetime_budget)\s*:/ },
]

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return files(p)
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []
  })
}

test('no ad status or budget write bypasses src/lib/ads/control.ts', () => {
  const hits: string[] = []
  for (const f of files(SRC)) {
    const rel = relative(SRC, f)
    if (ALLOWED.has(rel)) continue
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const w of RAW_WRITES) if (w.re.test(line)) hits.push(`src/${rel}:${i + 1} ${w.what}: ${line.trim().slice(0, 120)}`)
    })
  }
  assert.deepEqual(hits, [], `Route these through src/lib/ads/control.ts so they are logged:\n${hits.join('\n')}`)
})

test('the guard catches the raw writes it is meant to', () => {
  const caught = (line: string) => RAW_WRITES.some((w) => w.re.test(line))
  assert.ok(caught(`await metaPost(r.campaign_id, { status: 'PAUSED' })`))
  assert.ok(caught(`await post(p.ad_id, { status: 'PAUSED' })`))
  assert.ok(caught(`await metaPost(s.id, { daily_budget: String(next) })`))
  assert.ok(caught(`tiktokCall('/ad/status/update/', { method: 'POST' })`))
  assert.ok(caught(`tiktokCall('/adgroup/budget/update/', {})`))
  assert.ok(caught(`tiktokCall('/smart_plus/adgroup/status/update/', {})`))
  // creation with an initial status is fine
  assert.ok(!caught('const ad = await post(`${act()}/ads`, { name, adset_id: adset.id, status })'))
  assert.ok(!caught(`tiktokCall('/campaign/create/', { method: 'POST', body: campaign })`))
})

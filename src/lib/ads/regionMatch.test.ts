// Run: npm test. Pins how ad-platform regions land on the map: name slugs,
// Apple's admin-area codes, the UK's four nations (which shade every local
// authority inside them), and country totals that prefer the whole-country row.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adTotals, gbNationOf, regionSlug, resolveAdRegions, type RegionTotalRow } from './regionMatch.ts'

const row = (p: Partial<RegionTotalRow>): RegionTotalRow => ({
  country: 'US', region_code: '', region_name: null, platform: 'tiktok', spend_cents: 0, impressions: 0, clicks: 0, installs: 0,
  spend_cents_30d: 0, installs_30d: 0, first_day: null, last_day: null, ...p,
})
const US = [{ c: 'US-CA', n: 'California', t: 'State' }, { c: 'US-NY', n: 'New York', t: 'State' }, { c: 'US-DC', n: 'Washington', t: 'Federal District' }, { c: 'US-WA', n: 'Washington', t: 'State' }]
const GB = [{ c: 'GB-EDH', n: 'Edinburgh' }, { c: 'GB-GLG', n: 'Glasgow' }, { c: 'GB-CRF', n: 'Cardiff' }, { c: 'GB-BFS', n: 'Belfast' }, { c: 'GB-MAN', n: 'Manchester' }, { c: 'GB-KEN', n: 'Kent' }]

test('slugs are stable across platforms', () => {
  assert.equal(regionSlug('California'), 'california')
  assert.equal(regionSlug('New York State'), 'new-york')
  assert.equal(regionSlug('District of Columbia'), 'district-columbia')
  assert.equal(regionSlug('Québec'), 'quebec')
  assert.equal(regionSlug('Region'), 'region')
})

test('regions merge across platforms, most spend first', () => {
  const out = resolveAdRegions('US', [
    row({ region_code: 'new-york', region_name: 'New York', platform: 'meta', spend_cents: 900 }),
    row({ region_code: 'california', region_name: 'California', platform: 'tiktok', spend_cents: 700, installs: 3 }),
    row({ region_code: 'california', region_name: 'California', platform: 'meta', spend_cents: 500 }),
    row({ region_code: '', spend_cents: 99999 }),
  ], US)
  assert.deepEqual(out.map((r) => [r.code, r.spendCents, r.installs, r.shapes]), [['US-CA', 1200, 3, ['US-CA']], ['US-NY', 900, 0, ['US-NY']]])
  assert.deepEqual(out[0].platforms, ['tiktok', 'meta'])
})

test('Apple admin-area codes and comma names match shapes', () => {
  const out = resolveAdRegions('US', [
    row({ region_code: 'ca', region_name: 'CA', platform: 'apple', spend_cents: 10 }),
    row({ region_code: 'washington-district-columbia', region_name: 'Washington, District of Columbia', platform: 'meta', spend_cents: 5 }),
  ], US)
  assert.deepEqual(out.map((r) => r.code), ['US-CA', 'US-DC'])
})

test('the District of Columbia and Washington state stay apart', () => {
  const out = resolveAdRegions('US', [
    row({ region_code: 'washington', region_name: 'Washington', spend_cents: 9 }),
    row({ region_code: 'district-columbia', region_name: 'District of Columbia', spend_cents: 4 }),
  ], US)
  assert.deepEqual(out.map((r) => [r.code, r.name, r.shapes]), [['US-WA', 'Washington', ['US-WA']], ['US-DC', 'District of Columbia', ['US-DC']]])
})

test('UK nations shade every authority inside them', () => {
  assert.equal(gbNationOf('GB-EDH'), 'GB-SCT')
  assert.equal(gbNationOf('GB-KEN'), 'GB-ENG')
  const out = resolveAdRegions('GB', [
    row({ country: 'GB', region_code: 'england', region_name: 'England', spend_cents: 300, installs: 2 }),
    row({ country: 'GB', region_code: 'scotland', region_name: 'Scotland', spend_cents: 100 }),
    row({ country: 'GB', region_code: 'northern-ireland', region_name: 'Northern Ireland', spend_cents: 50 }),
    row({ country: 'GB', region_code: 'wales', region_name: 'Wales', platform: 'meta', spend_cents: 20 }),
  ], GB)
  assert.deepEqual(out.map((r) => [r.code, r.name, r.shapes]), [
    ['GB-ENG', 'England', ['GB-MAN', 'GB-KEN']], ['GB-SCT', 'Scotland', ['GB-EDH', 'GB-GLG']],
    ['GB-NIR', 'Northern Ireland', ['GB-BFS']], ['GB-WLS', 'Wales', ['GB-CRF']],
  ])
})

test('a region with no shape is still listed', () => {
  const out = resolveAdRegions('US', [row({ region_code: 'atlantis', region_name: 'Atlantis', spend_cents: 1 })], US)
  assert.deepEqual(out.map((r) => [r.code, r.name, r.shapes]), [['US:atlantis', 'Atlantis', []]])
})

test('country totals use the whole-country row, else the regions', () => {
  const t = adTotals([
    row({ platform: 'meta', region_code: '', spend_cents: 1000, installs: 9, spend_cents_30d: 400, installs_30d: 4, first_day: '2026-11-23', last_day: '2026-12-01' }),
    row({ platform: 'meta', region_code: 'england', spend_cents: 950 }),
    row({ platform: 'apple', region_code: 'ca', spend_cents: 200, installs: 1, first_day: '2026-11-01', last_day: '2026-11-02' }),
  ])
  assert.equal(t.spendCents, 1200); assert.equal(t.installs, 10); assert.equal(t.spendCents30d, 400)
  assert.equal(t.firstDay, '2026-11-01'); assert.equal(t.lastDay, '2026-12-01')
  assert.deepEqual(t.platforms, [{ platform: 'apple', spendCents: 200, installs: 1 }, { platform: 'meta', spendCents: 1000, installs: 9 }])
})

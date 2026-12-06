// ─── Ad regions → map shapes ─────────────────────────────────────────────────
//
// Pure helpers (no imports, so `npm test` can load them). ad_spend_region keeps
// each platform's own region as a slug of its name ("california", "england")
// or, for Apple, its admin-area code ("ca"). This file turns one country's
// totals into the rows the country screen lists and the shapes it shades
// (/public/geo/admin1/<CC>.json, codes like "US-CA").
//
// The UK is the odd one: the ad platforms report its four nations, while the
// map draws ~230 local authorities. A nation row therefore carries every
// authority inside it as `shapes`, so the whole nation takes one shade.

export const normRegion = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\b(state|province|prefecture|region|oblast|county|department|of)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()

/** The stored region_code for a platform's region name. */
export const regionSlug = (name: string) => (normRegion(name) || name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).replace(/ /g, '-')

const NI = 'DRY STB FER DGN ARM NYM LMV CLR MYL LRN CKF NTA BFS NDN ARD DOW MFT OMH CKT CGV BNB ANT LSB BLY BLA CSR'
const WLS = 'FLN WRX POW MON NWP CRF VGL BGE NTL SWA CMN PEM CGN GWN CWY DEN AGY CAY RCT BGW TOF MTY'
const SCT = 'SCB DGY CLK STG FAL WLN EDH MLN ELN SAY NAY IVC RFW WDU AGB HLD MRY ABD ABE ANS DND PKN FIF ELS ORK ZET NLK EDU GLG ERW EAY SLK'
const GB_NATION = new Map<string, string>([
  ...NI.split(' ').map((c) => [`GB-${c}`, 'GB-NIR'] as [string, string]),
  ...WLS.split(' ').map((c) => [`GB-${c}`, 'GB-WLS'] as [string, string]),
  ...SCT.split(' ').map((c) => [`GB-${c}`, 'GB-SCT'] as [string, string]),
])
const GB_NATIONS: Record<string, { code: string; name: string }> = {
  england: { code: 'GB-ENG', name: 'England' }, eng: { code: 'GB-ENG', name: 'England' },
  scotland: { code: 'GB-SCT', name: 'Scotland' }, sct: { code: 'GB-SCT', name: 'Scotland' },
  wales: { code: 'GB-WLS', name: 'Wales' }, wls: { code: 'GB-WLS', name: 'Wales' },
  'northern-ireland': { code: 'GB-NIR', name: 'Northern Ireland' }, nir: { code: 'GB-NIR', name: 'Northern Ireland' },
}
// Shapes whose map name collides with another's: the US map calls the District
// of Columbia "Washington", the same as the state.
const ALIAS: Record<string, Record<string, { code: string; name: string }>> = {
  US: { 'district-columbia': { code: 'US-DC', name: 'District of Columbia' }, 'washington-d-c': { code: 'US-DC', name: 'District of Columbia' } },
}
/** Which UK nation a GB map shape belongs to (everything unlisted is England). */
export const gbNationOf = (shapeCode: string) => GB_NATION.get(shapeCode) ?? 'GB-ENG'

export type RegionTotalRow = {
  country: string; region_code: string; region_name: string | null; platform: string
  spend_cents: number; impressions: number; clicks: number; installs: number
  spend_cents_30d: number; installs_30d: number; first_day: string | null; last_day: string | null
}
export type ShapeProps = { c: string; n: string; t?: string }
export type AdRegion = {
  /** Map shape code ("US-CA"), UK nation ("GB-ENG"), or "<CC>:<slug>" when no shape matches. */
  code: string
  name: string
  spendCents: number; installs: number; impressions: number; clicks: number
  platforms: string[]
  /** Every map shape this row shades. Empty when nothing matched. */
  shapes: string[]
}
export type AdTotals = {
  spendCents: number; installs: number; impressions: number; clicks: number
  spendCents30d: number; installs30d: number
  firstDay: string | null; lastDay: string | null
  platforms: { platform: string; spendCents: number; installs: number }[]
}

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }

/** A country's ad totals: each platform's whole-country row (region_code ''),
 *  or the sum of its regions when it has no such row. */
export function adTotals(rows: RegionTotalRow[]): AdTotals {
  const t: AdTotals = { spendCents: 0, installs: 0, impressions: 0, clicks: 0, spendCents30d: 0, installs30d: 0, firstDay: null, lastDay: null, platforms: [] }
  for (const platform of Array.from(new Set(rows.map((r) => r.platform))).sort()) {
    const mine = rows.filter((r) => r.platform === platform)
    const whole = mine.filter((r) => r.region_code === '')
    const use = whole.length ? whole : mine
    const p = { platform, spendCents: 0, installs: 0 }
    for (const r of use) {
      p.spendCents += num(r.spend_cents); p.installs += num(r.installs)
      t.impressions += num(r.impressions); t.clicks += num(r.clicks)
      t.spendCents30d += num(r.spend_cents_30d); t.installs30d += num(r.installs_30d)
      if (r.first_day && (!t.firstDay || r.first_day < t.firstDay)) t.firstDay = r.first_day
      if (r.last_day && (!t.lastDay || r.last_day > t.lastDay)) t.lastDay = r.last_day
    }
    t.spendCents += p.spendCents; t.installs += p.installs
    if (p.spendCents || p.installs || use.some((r) => num(r.impressions))) t.platforms.push(p)
  }
  return t
}

/** One country's region rows, merged across platforms and matched to its map
 *  shapes; most spend first, then installs. */
export function resolveAdRegions(country: string, rows: RegionTotalRow[], shapes: ShapeProps[]): AdRegion[] {
  const cc = country.toUpperCase()
  const alias = ALIAS[cc] ?? {}
  const aliased = new Set(Object.values(alias).map((a) => a.code))
  const bySlug = new Map<string, ShapeProps[]>()
  for (const s of shapes) {
    if (aliased.has(s.c)) continue
    const k = regionSlug(s.n)
    bySlug.set(k, [...(bySlug.get(k) ?? []), s])
  }
  const byCode = new Map(shapes.map((s) => [s.c.toUpperCase(), s]))
  const out = new Map<string, AdRegion>()
  for (const r of rows) {
    if (r.region_code === '') continue
    const slug = r.region_code
    // "Washington, District of Columbia" → try the whole name, then each part.
    const tries = [slug, ...(r.region_name ?? '').split(',').map((p) => regionSlug(p)).filter(Boolean)]
    let hit: { code: string; name: string; shapes: string[] } | null = null
    for (const k of tries) {
      const a = alias[k]
      if (a) { hit = { code: a.code, name: a.name, shapes: shapes.some((s) => s.c === a.code) ? [a.code] : [] }; break }
    }
    if (!hit) for (const k of tries) {
      const named = bySlug.get(k)
      if (named) { hit = { code: named[0].c, name: named[0].n, shapes: named.map((s) => s.c) }; break }
    }
    if (!hit && /^[a-z0-9]{1,3}$/.test(slug) && byCode.has(`${cc}-${slug.toUpperCase()}`)) {
      const s = byCode.get(`${cc}-${slug.toUpperCase()}`)!
      hit = { code: s.c, name: s.n, shapes: [s.c] }
    }
    if (!hit && cc === 'GB') {
      const nation = tries.map((k) => GB_NATIONS[k]).find(Boolean)
      if (nation) hit = { ...nation, shapes: shapes.filter((s) => gbNationOf(s.c) === nation.code).map((s) => s.c) }
    }
    if (!hit) hit = { code: `${cc}:${slug}`, name: r.region_name || slug, shapes: [] }
    const row = out.get(hit.code) ?? { code: hit.code, name: hit.name, spendCents: 0, installs: 0, impressions: 0, clicks: 0, platforms: [], shapes: hit.shapes }
    row.spendCents += num(r.spend_cents); row.installs += num(r.installs)
    row.impressions += num(r.impressions); row.clicks += num(r.clicks)
    if (!row.platforms.includes(r.platform)) row.platforms.push(r.platform)
    out.set(hit.code, row)
  }
  return Array.from(out.values())
    .filter((r) => r.spendCents > 0 || r.installs > 0 || r.impressions > 0)
    .sort((a, b) => b.spendCents - a.spendCents || b.installs - a.installs || b.impressions - a.impressions || a.name.localeCompare(b.name))
}

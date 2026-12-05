import { NextResponse } from 'next/server'
import { consoleAuthed } from '@/lib/console'
import { analyticsRegistry, withInstagram } from '@/lib/analytics/registry'
import { fetchAppStore } from '@/lib/analytics/appstore'
import { fetchAudience } from '@/lib/analytics/audience'
import { fetchPlayCached, playConfigured } from '@/lib/analytics/googleplay'
import { PLAY_PACKAGE_IDS } from '@/lib/ads/store'
import { studioDb } from '@/lib/money/studioDb'
import { adTotals, normRegion, resolveAdRegions, type RegionTotalRow } from '@/lib/ads/regionMatch'

// ─── /api/analytics/geo ──────────────────────────────────────────────────────
//
// The map behind "where should I advertise?", shared by the web admin
// (/analytics/<app>) and the Studio iOS app so both show the same numbers.
//
//   ?app=rolligan              → per-country: installs + proceeds (App Store,
//                                30 days) and Instagram followers
//   ?app=rolligan&country=US   → that country's totals plus a state/province
//                                breakdown
//
// Apple only reports sales by storefront country — never by state — so the
// sub-country layer comes from sources that do know, kept apart and each
// labelled with where it came from:
//   `regions`     — Instagram follower cities
//   `ads.regions` — ad-platform delivery reports (Meta, TikTok, Apple Ads) from
//                   ad_spend_region, all time: spend + installs per region and
//                   the map shapes each one shades (2026-12-05)
// `ads.totals` is the country's ad spend + installs per platform (the "Ad
// results" tile). Everything under `ads` except status + note is optional, so
// Studio builds that predate it keep decoding.
// Region shapes live in /public/geo so both clients draw identical maps.

export const dynamic = 'force-dynamic'

type Feature = { properties: { c: string; n: string; t?: string } }

const norm = normRegion
const usd = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const ADS_LABEL = 'From ads only — Apple and Google report organic downloads by country, not region'

/** ad_spend_region totals for one app (or every app), one country or all. */
async function adRows(app: string, country: string | null): Promise<RegionTotalRow[] | null> {
  const db = studioDb()
  if (!db) return null
  const res = await db.rpc<RegionTotalRow[]>('ad_region_totals', { p_owner: db.owner, p_app: app === 'all' ? null : app, p_country: country })
  return res.ok ? res.data ?? [] : null
}

export async function GET(req: Request) {
  if (!(await consoleAuthed())) return NextResponse.json({ error: 'not authorised' }, { status: 401 })

  const url = new URL(req.url)
  const wanted = url.searchParams.get('app')
  // app=all merges every app — the studio-wide map on /analytics and Home.
  const apps = await withInstagram(wanted === 'all' ? analyticsRegistry() : analyticsRegistry().filter((a) => a.id === wanted))
  if (!apps.length) return NextResponse.json({ error: 'unknown app' }, { status: 404 })
  const app = { id: wanted === 'all' ? 'all' : apps[0].id }
  const country = url.searchParams.get('country')?.toUpperCase() ?? null

  // Google Play installs by country (last 30 days) join the App Store's on the
  // same map; Play's sales reports carry no country, so proceeds stay Apple-only.
  const playFor = async (id: string) => {
    const pkg = PLAY_PACKAGE_IDS[id]
    if (!pkg || !playConfigured()) return null
    const m = await fetchPlayCached(pkg)
    return 'error' in m ? null : m
  }
  const perApp = await Promise.all(apps.map((a) => Promise.all([fetchAppStore(a.appStoreId), fetchAudience(a.instagramAccountId), playFor(a.id)])))
  const stores = perApp.map(([s]) => s).filter(Boolean)
  const audiences = perApp.map(([, a]) => a)
  const plays = perApp.map(([, , p]) => p).filter((p) => !!p)
  const store = stores.length || plays.length ? {
    reportDate: stores.map((s) => s!.reportDate).sort().pop() ?? null,
    playReportDate: plays.map((p) => p!.reportDate ?? '').sort().pop() || null,
    countries: (() => {
      const m = new Map<string, { code: string; installs: number; proceeds: number; appStoreInstalls: number; playInstalls: number }>()
      const row = (code: string) => { const r = m.get(code) ?? { code, installs: 0, proceeds: 0, appStoreInstalls: 0, playInstalls: 0 }; m.set(code, r); return r }
      for (const s of stores) for (const c of s!.countries ?? []) {
        const r = row(c.code); r.installs += c.installs; r.appStoreInstalls += c.installs; r.proceeds += c.proceeds
      }
      for (const p of plays) for (const c of p!.countries) {
        const r = row(c.code); r.installs += c.installs; r.playInstalls += c.installs
      }
      return Array.from(m.values())
    })(),
  } : null
  const audience = {
    status: audiences.some((a) => a.status === 'ok') ? 'ok' as const : audiences[0]?.status ?? 'not_connected' as const,
    countries: (() => {
      const m = new Map<string, number>()
      for (const a of audiences) for (const c of a.countries) m.set(c.code, (m.get(c.code) ?? 0) + c.followers)
      return Array.from(m.entries()).map(([code, followers]) => ({ code, followers })).sort((a, b) => b.followers - a.followers)
    })(),
    cities: audiences.flatMap((a) => a.cities),
  }
  const adData = await adRows(app.id, country)

  if (!country) {
    // Ad spend + installs per country (whole-country rows), all time.
    const adCountries = Array.from(new Set((adData ?? []).map((r) => r.country))).filter((c) => c !== 'ZZ').map((code) => {
      const t = adTotals(adData!.filter((r) => r.country === code))
      return { code, spendCents: t.spendCents, installs: t.installs, spendCents30d: t.spendCents30d, installs30d: t.installs30d }
    }).filter((c) => c.spendCents > 0 || c.installs > 0).sort((a, b) => b.spendCents - a.spendCents)
    const ads = adCountries.length
      ? { status: 'ok' as const, note: `Ads have run in ${adCountries.length} ${adCountries.length === 1 ? 'country' : 'countries'}. Open a country for its regions.`, countries: adCountries }
      : { status: adData ? 'none' as const : 'not_connected' as const, note: 'Region-level results appear here once Meta, TikTok or Apple ads run for this app.' }
    const byCode = new Map<string, { code: string; installs: number; proceeds: number; followers: number; appStoreInstalls: number; playInstalls: number }>()
    const row = (code: string) => {
      if (!byCode.has(code)) byCode.set(code, { code, installs: 0, proceeds: 0, followers: 0, appStoreInstalls: 0, playInstalls: 0 })
      return byCode.get(code)!
    }
    for (const c of store?.countries ?? []) Object.assign(row(c.code), { installs: c.installs, proceeds: c.proceeds, appStoreInstalls: c.appStoreInstalls, playInstalls: c.playInstalls })
    for (const c of audience.countries) row(c.code).followers = c.followers
    return NextResponse.json({
      app: app.id,
      reportDate: store?.reportDate ?? null,
      playReportDate: store?.playReportDate ?? null,
      countries: Array.from(byCode.values()).sort((a, b) => b.installs - a.installs || b.proceeds - a.proceeds || b.followers - a.followers),
      audienceStatus: audience.status,
      ads,
    })
  }

  // Region shapes (served statically) → names to match Instagram cities against.
  let features: Feature[] = []
  try {
    const res = await fetch(new URL(`/geo/admin1/${country}.json`, url.origin), { cache: 'force-cache' })
    if (res.ok) features = (await res.json()).features ?? []
  } catch { /* no shapes for this country — list still works */ }

  const lookup = new Map(features.map((f) => [norm(f.properties.n), f.properties]))
  const regions = new Map<string, { code: string; name: string; followers: number; cities: { name: string; followers: number }[] }>()
  let matchedFollowers = 0
  for (const city of audience.cities) {
    const regionName = city.name.split(',').slice(1).join(',').trim() || city.name
    const hit = lookup.get(norm(regionName))
    if (!hit) continue
    const r = regions.get(hit.c) ?? { code: hit.c, name: hit.n, followers: 0, cities: [] }
    r.followers += city.followers
    r.cities.push({ name: city.name.split(',')[0].trim(), followers: city.followers })
    regions.set(hit.c, r)
    matchedFollowers += city.followers
  }

  const storeRow = store?.countries?.find((c) => c.code === country)
  const followersInCountry = audience.countries.find((c) => c.code === country)?.followers ?? 0
  const types = features.map((f) => f.properties.t).filter(Boolean) as string[]
  const regionType = types.sort((a, b) => types.filter((t) => t === b).length - types.filter((t) => t === a).length)[0] ?? 'Region'

  // Ad results for this country: totals per platform (the tile) and regions
  // (the card + the shaded map), all time, from the ad platforms' own reports.
  const totals = adTotals(adData ?? [])
  const adRegions = resolveAdRegions(country, adData ?? [], features.map((f) => f.properties))
  const hasAds = totals.spendCents > 0 || totals.installs > 0 || totals.impressions > 0
  // The UK's ad regions are its four nations, whatever the map's shapes are called.
  const adRegionType = adRegions.some((r) => /^GB-(ENG|SCT|WLS|NIR)$/.test(r.code)) ? 'Nation' : regionType
  const adNotes: string[] = []
  const regionPlatforms = new Set(adRegions.flatMap((r) => r.platforms))
  if (regionPlatforms.has('meta')) adNotes.push('Meta reports spend by region but not installs, so Meta installs count toward the country total only.')
  const unassigned = Math.max(0, totals.spendCents - adRegions.reduce((t, r) => t + r.spendCents, 0))
  if (hasAds && adRegions.length && unassigned >= 100) adNotes.push(`${usd(unassigned)} of the spend here has no region in the platforms' reports.`)
  for (const p of totals.platforms) if (!regionPlatforms.has(p.platform) && p.spendCents > 0) adNotes.push(`${p.platform === 'apple' ? 'Apple Ads' : p.platform === 'meta' ? 'Meta' : 'TikTok'} returned no region rows for this country.`)
  const ads = hasAds ? {
    status: 'ok' as const,
    note: `Ads here: ${usd(totals.spendCents)} spent, ${totals.installs.toLocaleString('en-US')} installs, all time.`,
    label: ADS_LABEL, window: 'all' as const, regionType: adRegionType,
    totals, regions: adRegions, notes: adNotes,
  } : {
    status: adData ? 'none' as const : 'not_connected' as const,
    note: 'No ads have run here for this app yet.',
    label: ADS_LABEL, window: 'all' as const, regionType: adRegionType,
    totals, regions: [], notes: [],
  }

  return NextResponse.json({
    app: app.id,
    country,
    regionType,
    appStore: { installs: storeRow?.appStoreInstalls ?? 0, proceeds: storeRow?.proceeds ?? 0, note: 'Apple reports sales by country only.' },
    googlePlay: { installs: storeRow?.playInstalls ?? 0, note: 'Google Play reports installs by country; its sales reports carry no country.' },
    instagram: {
      status: audience.status,
      followers: followersInCountry,
      // Instagram only lists each account's top cities, so regions won't
      // always add up to the country total.
      mappedFollowers: matchedFollowers,
    },
    regions: Array.from(regions.values()).sort((a, b) => b.followers - a.followers),
    ads,
  })
}

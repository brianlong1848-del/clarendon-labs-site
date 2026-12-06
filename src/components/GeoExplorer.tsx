'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { C } from '@/components/AdminNav'
import { GeoMap } from '@/components/GeoMap'

// ─── GeoExplorer ─────────────────────────────────────────────────────────────
//
// World map + ranked list for one app (or app="all" for the whole studio),
// coloured by downloads, money or Instagram audience; click a country to drop
// into its states/provinces. Used on /analytics (studio-wide) and on
// /analytics/<app>. The Studio iOS app's AppMapSection is the twin — both
// read /api/analytics/geo.
//
// Inside a country two sources are shown, never mixed: ad results by region
// (ad_spend_region, from the ad platforms' reports — these shade the map when
// there are any) and Instagram follower cities.

type Metric = 'installs' | 'proceeds' | 'followers'
type CountryRow = { code: string; installs: number; proceeds: number; followers: number }
type GeoWorld = { countries: CountryRow[]; audienceStatus: string; reportDate: string | null }
type Region = { code: string; name: string; followers: number; cities: { name: string; followers: number }[] }
type GeoCountry = {
  country: string; regionType: string
  appStore: { installs: number; proceeds: number }
  instagram: { status: string; followers: number }
  regions: Region[]
  ads: {
    status?: string; note: string; label?: string; regionType?: string; notes?: string[]
    totals?: { spendCents: number; installs: number; spendCents30d: number; installs30d: number; firstDay: string | null; lastDay: string | null; platforms: { platform: string; spendCents: number; installs: number }[] }
    regions?: AdRegion[]
  }
}
type AdRegion = { code: string; name: string; spendCents: number; installs: number; impressions: number; platforms: string[]; shapes: string[] }
const PLATFORM: Record<string, string> = { meta: 'Meta', tiktok: 'TikTok', apple: 'Apple Ads' }

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const num = (n: number) => n.toLocaleString('en-US')
const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null
const countryName = (cc: string) => regionNames?.of(cc) ?? cc
const plural = (t: string) => (/y$/i.test(t) ? t.replace(/y$/i, 'ies') : t.endsWith('s') ? t : t + 's').toLowerCase()

const METRICS: { key: Metric; label: string; hint: string }[] = [
  { key: 'installs', label: 'Downloads', hint: 'First-time App Store + Google Play installs, last 30 days' },
  { key: 'proceeds', label: 'Money', hint: 'App Store proceeds (USD) — purchases, in-app buys and subscriptions, last 30 days; Google Play sales carry no country' },
  { key: 'followers', label: 'Audience', hint: 'Where Instagram followers live' },
]

export function GeoExplorer({ pw, app, accent = C.mint, title }: { pw: string; app: string; accent?: string; title?: string }) {
  const [world, setWorld] = useState<GeoWorld | null>(null)
  const [metric, setMetric] = useState<Metric>('installs')
  const [country, setCountry] = useState<string | null>(null)
  const [detail, setDetail] = useState<GeoCountry | null>(null)
  const [error, setError] = useState<string | null>(null)

  const get = useCallback(async (path: string) => {
    const res = await fetch(path, { headers: {} })
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`)
    return res.json()
  }, [pw])

  useEffect(() => { get(`/api/analytics/geo?app=${app}`).then(setWorld).catch((e) => setError(e.message)) }, [app, get])
  useEffect(() => {
    if (!country) { setDetail(null); return }
    setDetail(null)
    get(`/api/analytics/geo?app=${app}&country=${country}`).then(setDetail).catch((e) => setError(e.message))
  }, [app, country, get])

  const rows = useMemo(() => (world?.countries ?? []).filter((c) => c[metric] > 0).sort((a, b) => b[metric] - a[metric]), [world, metric])
  const total = rows.reduce((n, c) => n + c[metric], 0)
  const fmt = metric === 'proceeds' ? money : num
  const label: React.CSSProperties = { fontFamily: C.mono, fontSize: 10.5, letterSpacing: '.14em', textTransform: 'uppercase', color: C.soft }
  const adRegions = detail?.ads.regions ?? []
  const adTotals = detail?.ads.totals
  const hasAds = !!adTotals && (adTotals.spendCents > 0 || adTotals.installs > 0)
  // One value per map shape: a UK nation shades every authority inside it.
  const adShapeValues = useMemo(() => adRegions.flatMap((r) => r.shapes.map((code) => ({ code, value: r.spendCents / 100 }))), [adRegions])
  const adsOnMap = adShapeValues.length > 0
  const empty = metric === 'followers'
    ? world?.audienceStatus === 'too_small' ? 'Instagram shares follower locations once an account passes 100 followers.'
      : world?.audienceStatus === 'not_connected' ? 'Instagram isn’t connected yet.' : 'No audience location data yet.'
    : 'No App Store sales in the last 30 days yet.'

  return (
    <section style={{ background: C.card, border: `1px solid ${C.rule}`, borderRadius: 16, padding: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <nav style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: C.serif, fontSize: 20, fontWeight: 800 }}>
          <button onClick={() => setCountry(null)} style={{ all: 'unset', cursor: country ? 'pointer' : 'default', color: country ? C.soft : C.ink }}>{title ?? 'World'}</button>
          {country && <><span style={{ color: C.faint }}>›</span><span>{countryName(country)}</span></>}
        </nav>
        <span style={{ flex: 1 }} />
        {!country && (
          <div role="tablist" style={{ display: 'flex', background: C.card2, borderRadius: 10, padding: 3 }}>
            {METRICS.map((m) => (
              <button key={m.key} role="tab" aria-selected={metric === m.key} title={m.hint} onClick={() => setMetric(m.key)}
                style={{ border: 0, cursor: 'pointer', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 700, fontFamily: C.sans,
                         background: metric === m.key ? C.card : 'transparent', color: metric === m.key ? C.ink : C.soft,
                         boxShadow: metric === m.key ? '0 1px 3px rgba(0,0,0,.08)' : 'none' }}>{m.label}</button>
            ))}
          </div>
        )}
      </div>
      <p style={{ fontSize: 12.5, color: C.soft, margin: '6px 0 16px' }}>
        {country
          ? adsOnMap
            ? `${plural(detail?.ads.regionType ?? detail?.regionType ?? 'Region').replace(/^./, (c) => c.toUpperCase())} shaded by ad spend, all time. Apple and Google report downloads and money per country only.`
            : `${(detail ? plural(detail.regionType) : 'Regions').replace(/^./, (c) => c.toUpperCase())} shaded by Instagram followers. Apple only reports downloads and money per country.`
          : `${METRICS.find((m) => m.key === metric)!.hint}${world?.reportDate ? ` · through ${world.reportDate}` : ''} · click a country to zoom in`}
      </p>
      {error && <p style={{ color: C.red, fontSize: 13 }}>{error}</p>}

      <div className="geo-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 280px', gap: 22, alignItems: 'start' }}>
        <GeoMap
          scope={country ?? 'world'} accent={accent} height={country ? 420 : 380}
          values={country ? (adsOnMap ? adShapeValues : (detail?.regions ?? []).map((r) => ({ code: r.code, value: r.followers }))) : (world?.countries ?? []).map((c) => ({ code: c.code, value: c[metric] }))}
          format={country ? (adsOnMap ? (n) => `${money(n)} ad spend` : (n) => `${num(n)} followers`) : fmt}
          onSelect={country ? undefined : (code) => setCountry(code)}
        />
        <aside style={{ display: 'grid', gap: 10 }}>
          {!country ? (
            !world ? <p style={{ fontSize: 13.5, color: C.soft }}>Loading…</p>
              : rows.length === 0 ? <p style={{ fontSize: 13.5, color: C.soft }}>{empty}</p>
              : rows.slice(0, 12).map((c, i) => (
                <button key={c.code} onClick={() => setCountry(c.code)} style={{ all: 'unset', cursor: 'pointer', display: 'grid', gap: 5 }}>
                  <div style={{ display: 'flex', fontSize: 13.5 }}>
                    <span style={{ fontWeight: i === 0 ? 800 : 600 }}>{countryName(c.code)}</span><span style={{ flex: 1 }} />
                    <span style={{ fontFamily: C.serif, fontWeight: 800 }}>{fmt(c[metric])}</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 99, background: C.card2 }}>
                    <div style={{ height: 6, borderRadius: 99, width: `${Math.max(3, (c[metric] / total) * 100)}%`, background: accent, opacity: i === 0 ? 1 : 0.55 }} />
                  </div>
                </button>
              ))
          ) : !detail ? <p style={{ fontSize: 13.5, color: C.soft }}>Loading {countryName(country)}…</p> : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><div style={label}>Downloads</div><div style={{ fontFamily: C.serif, fontSize: 22, fontWeight: 900 }}>{num(detail.appStore.installs)}</div></div>
                <div><div style={label}>Money</div><div style={{ fontFamily: C.serif, fontSize: 22, fontWeight: 900 }}>{money(detail.appStore.proceeds)}</div></div>
                <div><div style={label}>IG followers</div><div style={{ fontFamily: C.serif, fontSize: 22, fontWeight: 900 }}>{num(detail.instagram.followers)}</div></div>
                <div>
                  <div style={label}>Ad results</div>
                  {hasAds ? (
                    <div title={adTotals!.platforms.map((p) => `${PLATFORM[p.platform] ?? p.platform} ${money(p.spendCents / 100)} · ${num(p.installs)} installs`).join('\n')}>
                      <div style={{ fontFamily: C.serif, fontSize: 22, fontWeight: 900 }}>{money(adTotals!.spendCents / 100)}</div>
                      <div style={{ fontSize: 12, color: C.soft }}>{num(adTotals!.installs)} {adTotals!.installs === 1 ? 'install' : 'installs'} · all time</div>
                      <div style={{ fontSize: 12, color: C.soft }}>{adTotals!.spendCents30d > 0 ? `${money(adTotals!.spendCents30d / 100)} in the last 30 days` : 'none in the last 30 days'}</div>
                    </div>
                  ) : <div style={{ fontSize: 13, color: C.soft, marginTop: 6 }}>No ads yet</div>}
                </div>
              </div>
              <div style={{ height: 1, background: C.rule, margin: '4px 0' }} />
              <div style={label}>By {(detail.ads.regionType ?? detail.regionType).toLowerCase()}</div>
              <p style={{ fontSize: 12, color: C.soft, lineHeight: 1.45, margin: 0 }}>{detail.ads.label ?? 'From ads only — Apple and Google report organic downloads by country, not region'}</p>
              {adRegions.length === 0 ? (
                <p style={{ fontSize: 13, color: C.soft, lineHeight: 1.5, margin: 0 }}>
                  {hasAds ? 'The ad platforms gave no region breakdown for this country.' : 'No ads have run here yet.'}
                </p>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', columnGap: 12, rowGap: 7, alignItems: 'baseline', fontSize: 13.5 }}>
                    <span /><span style={{ ...label, fontSize: 9.5, textAlign: 'right' }}>Installs</span><span style={{ ...label, fontSize: 9.5, textAlign: 'right' }}>Spend</span>
                    {adRegions.slice(0, 12).map((r, i) => (
                      <div key={r.code} title={r.platforms.map((p) => PLATFORM[p] ?? p).join(' + ')} style={{ display: 'contents' }}>
                        <span style={{ fontWeight: i === 0 ? 800 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                        <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{num(r.installs)}</span>
                        <span style={{ fontFamily: C.serif, fontWeight: 800, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(r.spendCents / 100)}</span>
                      </div>
                    ))}
                  </div>
                  {adRegions.length > 12 && <p style={{ fontSize: 12, color: C.soft, margin: 0 }}>+ {adRegions.length - 12} more with less spend</p>}
                  {(detail.ads.notes ?? []).map((n) => <p key={n} style={{ fontSize: 12, color: C.soft, lineHeight: 1.45, margin: 0 }}>{n}</p>)}
                </>
              )}
              <div style={{ height: 1, background: C.rule, margin: '4px 0' }} />
              <div style={label}>Instagram followers by {detail.regionType.toLowerCase()}</div>
              {detail.regions.length === 0 ? (
                <p style={{ fontSize: 13, color: C.soft, lineHeight: 1.5, margin: 0 }}>
                  {detail.instagram.status === 'too_small' ? 'Instagram shares follower cities once an account passes 100 followers.' : 'No follower cities here yet.'}
                </p>
              ) : detail.regions.slice(0, 12).map((r) => (
                <div key={r.code} title={r.cities.map((c) => `${c.name} ${c.followers}`).join(' · ')} style={{ display: 'flex', fontSize: 13.5 }}>
                  <span style={{ fontWeight: 600 }}>{r.name}</span><span style={{ flex: 1 }} />
                  <span style={{ fontFamily: C.serif, fontWeight: 800 }}>{num(r.followers)}</span>
                </div>
              ))}
            </>
          )}
        </aside>
      </div>
      <style>{`@media (max-width: 860px){ .geo-grid{ grid-template-columns: 1fr !important } }`}</style>
    </section>
  )
}

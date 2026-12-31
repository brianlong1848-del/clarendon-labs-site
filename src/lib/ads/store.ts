// Client-safe: each live app's App Store page, and the Clarendon landing page
// ads use as their Download link. Meta refuses apps.apple.com as an ad link
// unless the campaign is an App Installs campaign, so Download buttons point
// to clarendon.dev/get/<app>, which forwards straight to the App Store.
export const STORE_APPS: Record<string, { name: string; store: string; tagline: string; offer?: string; icon?: string; light?: boolean }> = {
  rolligan: { name: 'Rolligan', store: 'https://apps.apple.com/us/app/rolligan/id6774974562', tagline: 'The push-your-luck dice party game.' },
  gagorder: { name: 'Gag Order', store: 'https://apps.apple.com/us/app/gag-order-party-game/id6776382535', tagline: 'The anonymous “most likely to” party game.' },
  borea: { name: 'Borea', store: 'https://apps.apple.com/us/app/borea/id6799219647', tagline: 'Calories, macros and an AI coach.',
    // A subscription app: never "Free on the App Store" on the download page.
    offer: 'Try it free for 7 days, then it’s a paid subscription.',
    // 2.0's look, like the app's social profiles: the orb icon on cool daylight.
    icon: 'borea-orb', light: true },
  yulepick: { name: 'YulePick', store: 'https://apps.apple.com/us/app/id6778490588', tagline: 'Secret Santa, made merry.' },
}
export const downloadLink = (appId: string) => `https://clarendon.dev/get/${appId}`

/** The line under the app's name on /get/<app>: what it is, then what it costs. */
export function storeLine(appId: string, onPlay: boolean): string {
  const a = STORE_APPS[appId]
  return `${a?.tagline ?? ''} ${a?.offer ?? `Free on the App Store${onPlay ? ' and Google Play' : ''}.`}`.trim()
}

// ─── "Learn more" ads ───────────────────────────────────────────────────────
// Apps with a website of their own. A "Learn more" ad opens the site instead of
// the store; its utm tags say which network and which day's ad sent the visit.
// These visits are NOT in Apple's campaign report: the site's own App Store
// button doesn't carry the tag on.
export const SITE_LINKS: Record<string, string> = {
  borea: 'https://boreaapp.com/',
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Where a "Learn more" button goes; undefined when the app has no site. */
export function learnMoreLink(appId: string, source: 'facebook' | 'instagram' | 'tiktok', at = new Date()): string | undefined {
  const site = SITE_LINKS[appId]
  if (!site) return undefined
  const u = new URL(site)
  u.searchParams.set('utm_source', source)
  u.searchParams.set('utm_medium', 'paid_social')
  u.searchParams.set('utm_campaign', `${appId}-learn-more-${MONTHS[at.getUTCMonth()]}${String(at.getUTCDate()).padStart(2, '0')}`)
  return u.toString()
}

type GoalOption = { id: string; label: string }
/** The goals an app can pick: Download needs a store page, Learn more needs a site. */
export const goalsFor = <T extends GoalOption>(goals: T[], appId: string, storeApps: string[], siteApps: string[]): T[] =>
  goals.filter((g) => (g.id !== 'downloads' || storeApps.includes(appId)) && (g.id !== 'learn_more' || siteApps.includes(appId)))

// ─── App Store campaign links (FEAT-CLA-024) ────────────────────────────────
// /get/<app>?ct=<token> lands on a page that jumps to Apple's campaign URL
//   https://apps.apple.com/app/apple-store/id<APP_ID>?pt=<provider>&ct=<token>&mt=8
// (2026-11-06: now an HTML landing page with a JS jump — a server 302 made Meta reject the ad as an "App Url")
// so App Store Connect → App Analytics → Sources → Campaigns attributes the
// installs. Apps without an App Store ID yet 404 at /get/<app> until it's set.

/** App Store numeric IDs. `undefined` = not on the App Store yet (404 at /get/<app>). */
export const APP_STORE_IDS: Record<string, string | undefined> = {
  rolligan: '6774974562',
  gagorder: '6776382535',
  borea: '6799219647',
  yulepick: '6778490588',
  jinglewire: undefined,
}

// ─── Google Play (FEAT-CLA-025, added 2026-11-07) ───────────────────────────
// Package names of the apps that are PUBLIC on Google Play. `undefined` = not
// on Play yet; /get/<app> then sends Android to the App Store page as before.
// Play attribution: the `referrer` query carries utm_source/utm_campaign and the
// Play Console → Statistics → Acquisition report groups installs by it.
export const PLAY_PACKAGE_IDS: Record<string, string | undefined> = {
  rolligan: 'com.clarendonlabs.rolligan',
  gagorder: 'dev.clarendon.gagorder',
  yulepick: 'com.clarendonlabs.yulepick', // live on Google Play since ~2026-11-09
  borea: undefined,
  jinglewire: undefined,
}

/** Google Play page with install-referrer attribution: utm_source=clarendon&utm_campaign=<ct>. */
export function playStoreUrl(packageId: string, ct: string): string {
  const referrer = `utm_source=clarendon&utm_medium=get&utm_campaign=${cleanCt(ct)}`
  return `https://play.google.com/store/apps/details?id=${packageId}&referrer=${encodeURIComponent(referrer)}`
}

/** Apple's campaign token limit. */
export const CT_MAX = 40
export const CT_DEFAULT = 'direct'

/** Apple campaign token: a-z 0-9 _ - only, lower-cased, at most 40 chars; 'direct' when nothing's left. */
export function cleanCt(v: unknown): string {
  const s = typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, CT_MAX) : ''
  return s || CT_DEFAULT
}

/** A caption/notes fragment as a token slug: "New 3D dice!" → "new-3d-dice". */
export function ctSlug(v: string, max = 20): string {
  return v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '')
}

const yyyymmdd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`

/** The token a post's link carries: <platform>-<yyyymmdd>-<slug>, trimmed to Apple's 40 chars. */
export function campaignToken(platform: string, date: Date, slug: string): string {
  const head = `${platform}-${yyyymmdd(date)}`
  const s = ctSlug(slug, Math.max(0, CT_MAX - head.length - 1))
  return cleanCt(s ? `${head}-${s}` : head)
}

/** clarendon.dev/get/<app>?ct=<token> — what goes in a caption or an ad's Download button. */
export const campaignLink = (appId: string, ct: string) => `${downloadLink(appId)}?ct=${encodeURIComponent(cleanCt(ct))}`

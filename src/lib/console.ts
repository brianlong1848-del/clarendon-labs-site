// ─── Console registry ────────────────────────────────────────────────────────
//
// SERVER ONLY. Never import this from a client component.
//
// THE ARCHITECTURE, because it's the part that matters:
//
// This console does NOT hold any app's Supabase service-role key. Each app
// exposes its own small admin API (see gagorder-web/app/api/admin), keeps its
// own service key inside its own deployment, and this site holds only a bearer
// token per app. The tokens are scoped to whatever endpoints that app chose to
// expose — so a compromise here cannot write arbitrary rows in three databases,
// and a schema change in one app never becomes an edit to the studio site.
//
// The tempting alternative — put every service-role key in one console — is why
// this file exists to say: don't.
//
// Adding an app is two env vars and one entry below.

export type ConsoleApp = {
  id: string
  name: string
  /** Brand colour, matching the studio site's per-app accents. */
  accent: string
  /** Origin of the app's own admin API, e.g. https://gagorder.app */
  baseUrl: string
  token: string
}

/** Configured apps only. An app with no URL/token is simply absent from the
 *  console rather than rendering a broken panel. */
const DEFS: Omit<ConsoleApp, 'baseUrl' | 'token'>[] = [
  { id: 'gagorder', name: 'Gag Order', accent: '#F0509A' },
  { id: 'rolligan', name: 'Rolligan', accent: '#F2814F' },
  { id: 'yulepick', name: 'YulePick', accent: '#E8474C' },
  { id: 'borea', name: 'Borea', accent: '#22D3C4' },
  { id: 'jinglewire', name: 'Jinglewire', accent: '#1F6B3A' },
]

/** Every studio app, configured or not — for "connect this" placeholders. */
export const allApps = () => DEFS.map((d) => ({ ...d }))

export function registry(): ConsoleApp[] {
  const defs = DEFS
  return defs
    .map((d) => ({
      ...d,
      baseUrl: process.env[`${d.id.toUpperCase()}_ADMIN_URL`] ?? '',
      token: process.env[`${d.id.toUpperCase()}_ADMIN_TOKEN`] ?? '',
    }))
    .filter((a) => a.baseUrl && a.token)
}

/** Server-side admin check for API routes (the middleware also guards them).
 *  Verified Supabase session for one of the ADMIN_EMAILS (ADMIN_EMAIL still
 *  read as a fallback) with TOTP completed — see src/lib/supabase/guard.ts.
 *  Replaces the old shared console password. */
export async function consoleAuthed(): Promise<boolean> {
  return !!(await consoleUser())
}
/** Same check as consoleAuthed; answers the signed-in admin's email (null = refused). */
export async function consoleUser(): Promise<string | null> {
  const { supabaseServer } = await import('@/lib/supabase/server')
  const { adminEmail, adminTokenEmail, bearerToken } = await import('@/lib/supabase/guard')
  const { headers } = await import('next/headers')
  const token = bearerToken((await headers()).get('authorization'))
  if (token) return adminTokenEmail(token).catch(() => null)
  return adminEmail(await supabaseServer()).catch(() => null)
}

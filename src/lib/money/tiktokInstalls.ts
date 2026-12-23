// TikTok installs, one source per app and never a mix: TikTok's own attributed
// count (app_install), or Apple's SKAdNetwork count (skan_app_install) for the
// apps below. The two can include the same people, so they are neither added
// nor used to fill each other's empty days: filling days one by one put
// YulePick's November campaign at 38 when TikTok says 33.

/** Apps counted by SKAN only. Borea: no TikTok SDK in the app, so TikTok has no count of its own. */
export const SKAN_ONLY_APPS = new Set(['borea'])

export function tiktokInstalls(app: string | null, m: { app_install?: unknown; skan_app_install?: unknown }): number {
  const x = Number(SKAN_ONLY_APPS.has(app ?? '') ? m.skan_app_install : m.app_install)
  return Number.isFinite(x) ? x : 0
}

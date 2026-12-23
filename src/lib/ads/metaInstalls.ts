// Meta lists one install under several action types (the app event, and an
// "omni" total that already includes it), so adding them up counts it twice.
// Take the first type present, the inclusive total first. Pure, no imports.

export const META_INSTALL_ACTIONS = ['omni_app_install', 'mobile_app_install', 'app_install']

export function metaInstalls(actions: { action_type?: string; value?: unknown }[] | null | undefined): number {
  for (const type of META_INSTALL_ACTIONS) {
    const hit = (actions ?? []).find((a) => a.action_type === type)
    if (hit) return Number(hit.value) || 0
  }
  return 0
}

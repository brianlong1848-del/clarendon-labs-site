// Meta lists one app purchase under the app event and again in the "omni"
// total, so adding the two counts its value twice. Take the first type
// present, the inclusive total first. Pure, no imports.

export const META_PURCHASE_ACTIONS = ['omni_purchase', 'app_custom_event.fb_mobile_purchase']

/** Purchase value in the account's currency (not cents), from `action_values`. */
export function metaPurchaseValue(values: { action_type?: string; value?: unknown }[] | null | undefined): number {
  for (const type of META_PURCHASE_ACTIONS) {
    const hit = (values ?? []).find((a) => a.action_type === type)
    if (hit) return Number(hit.value) || 0
  }
  return 0
}

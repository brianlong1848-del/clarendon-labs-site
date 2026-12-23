// Run: npm test. One purchase listed under several Meta action types counts once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { metaPurchaseValue } from './metaPurchases.ts'

const app = (value: string) => ({ action_type: 'app_custom_event.fb_mobile_purchase', value })
const omni = (value: string) => ({ action_type: 'omni_purchase', value })

test('the same purchase under both types counts once, in either order', () => {
  assert.equal(metaPurchaseValue([app('7.99'), omni('7.99')]), 7.99)
  assert.equal(metaPurchaseValue([omni('7.99'), app('7.99')]), 7.99)
})
test('the total wins when it also holds purchases made outside the app', () => {
  assert.equal(metaPurchaseValue([app('7.99'), omni('27.99')]), 27.99)
})
test('only one type present still counts', () => {
  assert.equal(metaPurchaseValue([app('4.99')]), 4.99)
  assert.equal(metaPurchaseValue([omni('12.50')]), 12.5)
})
test('none is 0', () => {
  assert.equal(metaPurchaseValue([{ action_type: 'link_click', value: '9' }]), 0)
  assert.equal(metaPurchaseValue([]), 0)
  assert.equal(metaPurchaseValue(undefined), 0)
})

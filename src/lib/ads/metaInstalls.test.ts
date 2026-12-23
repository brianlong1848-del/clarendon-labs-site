// Run: npm test. One install listed under several Meta action types counts once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { metaInstalls } from './metaInstalls.ts'

test('the same installs under two or three action types count once', () => {
  assert.equal(metaInstalls([{ action_type: 'link_click', value: '40' }, { action_type: 'mobile_app_install', value: '3' }, { action_type: 'omni_app_install', value: '3' }]), 3)
  assert.equal(metaInstalls([{ action_type: 'app_install', value: '2' }, { action_type: 'mobile_app_install', value: '3' }, { action_type: 'omni_app_install', value: '5' }]), 5)
})
test('whichever single type is there is used; none is 0', () => {
  assert.equal(metaInstalls([{ action_type: 'mobile_app_install', value: '4' }]), 4)
  assert.equal(metaInstalls([{ action_type: 'app_install', value: '1' }]), 1)
  assert.equal(metaInstalls([{ action_type: 'link_click', value: '9' }]), 0)
  assert.equal(metaInstalls(undefined), 0)
})

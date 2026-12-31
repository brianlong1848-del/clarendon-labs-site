// Run: npm test. The "AI-made" switch: which platforms get a label field, and
// when the caption has to say it instead.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aiLabelField, saysAi, validate, type MediaItem, type Target } from './rules.ts'

const video: MediaItem = { url: 'https://x/v.mp4', kind: 'video', width: 1080, height: 1920, duration: 20 }
const on = { is_ai_generated: 'true' }

test('label fields go only where the platform has one, and only when switched on', () => {
  assert.deepEqual(aiLabelField({ platform: 'instagram', format: 'reel', aiMade: true }, true), on)
  assert.deepEqual(aiLabelField({ platform: 'instagram', format: 'feed', aiMade: true }, false), on)
  assert.deepEqual(aiLabelField({ platform: 'facebook', format: 'reel', aiMade: true }, true), on)
  assert.deepEqual(aiLabelField({ platform: 'facebook', format: 'post', aiMade: true }, false), {})
  assert.deepEqual(aiLabelField({ platform: 'threads', format: 'post', aiMade: true }, true), {})
  assert.deepEqual(aiLabelField({ platform: 'instagram', format: 'reel' }, true), {})
})

test('without a label the caption has to say it', () => {
  const t: Target[] = [{ platform: 'threads', format: 'post', aiMade: true }]
  const warns = (caption: string) => validate(t, [video], caption).filter((i) => /AI label/.test(i.text)).length
  assert.equal(warns('Pizza night.'), 1)
  assert.equal(warns('Pizza night. The people in this video are AI-made.'), 0)
  assert.ok(!saysAi('Ask the AI coach.'))
})

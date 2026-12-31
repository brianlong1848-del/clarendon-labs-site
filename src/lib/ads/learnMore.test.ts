// Run: npm test. "Learn more" ads: where the button goes and which apps offer it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goalsFor, learnMoreLink, storeLine } from './store.ts'

test('Learn more opens the app’s own site, tagged by network and day', () => {
  assert.equal(learnMoreLink('borea', 'tiktok', new Date('2027-01-05T12:00:00Z')),
    'https://boreaapp.com/?utm_source=tiktok&utm_medium=paid_social&utm_campaign=borea-learn-more-jan05')
  assert.match(learnMoreLink('borea', 'instagram')!, /utm_source=instagram/)
  assert.equal(learnMoreLink('rolligan', 'tiktok'), undefined)
})

test('an app only sees the goals it can use', () => {
  const goals = ['downloads', 'learn_more', 'views'].map((id) => ({ id, label: id }))
  const ids = (app: string) => goalsFor(goals, app, ['borea', 'rolligan'], ['borea']).map((g) => g.id)
  assert.deepEqual(ids('borea'), ['downloads', 'learn_more', 'views'])
  assert.deepEqual(ids('rolligan'), ['downloads', 'views'])
  assert.deepEqual(ids('jinglewire'), ['views'])
})

test('the download page never calls a subscription app free', () => {
  assert.doesNotMatch(storeLine('borea', true), /free on/i)
  assert.match(storeLine('borea', false), /paid subscription/)
  assert.equal(storeLine('rolligan', true), 'The push-your-luck dice party game. Free on the App Store and Google Play.')
})

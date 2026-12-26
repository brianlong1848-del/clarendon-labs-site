// Run: npm test. Linking Betterment a second time (for its positions) must not
// double the household's net worth.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dropDuplicateAccounts, type LinkedAccount } from './accounts.ts'

const acct = (id: string, item: string | null, mask: string | null, account_type = 'investment', institution = 'Betterment'): LinkedAccount =>
  ({ id, institution, mask, account_type, plaid_item_id: item, products: item === 'inv' ? ['investments'] : item ? ['transactions'] : null })
const ids = (rows: LinkedAccount[], held: string[] = []) => dropDuplicateAccounts(rows, (id) => (held.includes(id) ? 3 : 0)).map((a) => a.id)

test('an investment account linked twice keeps the row with positions', () => {
  assert.deepEqual(ids([acct('old', 'bank', '3725'), acct('new', 'inv', '3725')], ['new']), ['new'])
})

test('before the first positions arrive it is still counted once', () => {
  assert.deepEqual(ids([acct('old', 'bank', '3725'), acct('new', 'inv', '3725')]), ['new'])
})

test('a cash account linked twice keeps the row with transactions', () => {
  assert.deepEqual(ids([acct('new', 'inv', '3045', 'depository'), acct('old', 'bank', '3045', 'depository')]), ['old'])
})

test('a leftover row from a removed connection gives way to the live one', () => {
  assert.deepEqual(ids([acct('left', null, '3725'), acct('live', 'bank', '3725')], ['left']), ['live'])
})

test('different accounts are all kept', () => {
  const rows = [acct('a', 'bank', '1'), acct('b', 'bank', '1'), acct('c', 'inv', '2'), acct('d', 'inv', '1', 'depository'), acct('e', 'inv', '1', 'investment', 'Fidelity'), acct('f', 'bank', null), acct('g', 'inv', null)]
  assert.deepEqual(ids(rows), ['a', 'b', 'c', 'd', 'e', 'f', 'g'])
})

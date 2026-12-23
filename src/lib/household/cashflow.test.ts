// Run: npm test. Pins what counts as household spending. The advisor sizes the
// cash buffer from it, so leaving out the mortgage or an unconnected card makes
// it call money "surplus" that the household lives on.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cardPayments, cleanMerchant, summarizeCashflow, type CashRow } from './cashflow.ts'

const CARD = 'card', BANK = 'bank'
const credit = new Set([CARD])
const row = (posted_on: string, amount: number, plaid_category: string, merchant = 'Shop', account_id = BANK): CashRow => ({ posted_on, amount_cents: amount * 100, plaid_category, merchant, account_id })

test('a payment to a connected card is not spending; its purchases are', () => {
  const s = summarizeCashflow([
    row('2026-12-08', 500, 'LOAN_PAYMENTS', 'CHASE CREDIT CRD'),
    row('2026-12-07', -500, 'LOAN_PAYMENTS', 'Payment Thank You', CARD),
    row('2026-12-01', 500, 'FOOD_AND_DRINK', 'Cafe', CARD),
  ], credit, '2026-10-01', 90)
  assert.equal(s.outflow_cents, 50000)
  assert.equal(s.card_payments_cents, 50000)
  assert.deepEqual(s.loan_payments, [])
})

test('the mortgage and a card that is not connected are spending', () => {
  const s = summarizeCashflow([row('2026-12-08', 3000, 'LOAN_PAYMENTS', 'Lender'), row('2026-12-05', 600, 'LOAN_PAYMENTS', 'Apple Card')], credit, '2026-10-01', 90)
  assert.equal(s.outflow_cents, 360000)
  assert.equal(s.avg_monthly_outflow_cents, 120000)
  assert.deepEqual(s.loan_payments.map((l) => l.payee), ['Lender', 'Apple Card'])
})

test('one card receipt cancels one payment only, and only within five days', () => {
  const two = [row('2026-12-08', 500, 'LOAN_PAYMENTS'), row('2026-12-09', 500, 'LOAN_PAYMENTS'), row('2026-12-08', -500, 'LOAN_PAYMENTS', 'Thanks', CARD)]
  assert.equal(cardPayments(two, credit).size, 2)
  const late = [row('2026-12-20', 500, 'LOAN_PAYMENTS'), row('2026-12-08', -500, 'LOAN_PAYMENTS', 'Thanks', CARD)]
  assert.equal(cardPayments(late, credit).has(late[0]), false)
})

test('a payment on the first day of the window still pairs with a receipt just before it', () => {
  const s = summarizeCashflow([row('2026-10-01', 500, 'LOAN_PAYMENTS'), row('2026-09-30', -500, 'LOAN_PAYMENTS', 'Thanks', CARD)], credit, '2026-10-01', 90)
  assert.equal(s.outflow_cents, 0)
})

test('transfers are neither income nor spending', () => {
  const s = summarizeCashflow([row('2026-12-01', -900, 'TRANSFER_IN'), row('2026-12-01', 900, 'TRANSFER_OUT'), row('2026-12-04', -4000, 'INCOME')], credit, '2026-10-01', 90)
  assert.equal(s.income_cents, 400000)
  assert.equal(s.outflow_cents, 0)
})

test('ids and names in bank descriptions are dropped', () => {
  assert.equal(cleanMerchant('ACME CORP DES:PAYROLL ID:XXXXX123 INDN:DOE,JANE CO ID:XXXXX1'), 'ACME CORP')
  assert.equal(cleanMerchant('Netflix'), 'Netflix')
})

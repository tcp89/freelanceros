import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateInvoice, calculateStatus, validatePayment } from '../server/calculations.js'

test('invoice applies discount and tax precisely', () => {
  const total = calculateInvoice([{ quantity: 2, unitPrice: '125.50' }], 10, 8)
  assert.equal(total, '243.97')
})

test('payment status follows paid balance', () => {
  assert.equal(calculateStatus('100.00', '100.00'), 'Paid')
  assert.equal(calculateStatus('100.00', '25.00'), 'Partially Paid')
  assert.equal(calculateStatus('100.00', '0'), 'Unpaid')
})

test('overpayment is rejected', () => {
  assert.throws(() => validatePayment('100.00', '80.00', '25.00'), /outstanding/)
  assert.doesNotThrow(() => validatePayment('100.00', '80.00', '20.00'))
})

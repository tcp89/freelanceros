import { Decimal } from 'decimal.js'

export function calculateInvoice(items, discountPercent = 0, taxPercent = 0) {
  const subtotal = items.reduce(
    (sum, item) => sum.plus(new Decimal(item.quantity).times(item.unitPrice)),
    new Decimal(0),
  )
  const discount = subtotal.times(new Decimal(discountPercent).div(100))
  const taxable = subtotal.minus(discount)
  const tax = taxable.times(new Decimal(taxPercent).div(100))
  return subtotal.minus(discount).plus(tax).toFixed(2)
}

export function calculateStatus(total, paid) {
  const remaining = new Decimal(total).minus(paid)
  if (remaining.lte(0)) return 'Paid'
  if (new Decimal(paid).gt(0)) return 'Partially Paid'
  return 'Unpaid'
}

export function validatePayment(total, paid, amount) {
  const payment = new Decimal(amount)
  if (payment.lte(0)) throw new Error('Payment amount must be positive')
  if (payment.gt(new Decimal(total).minus(paid))) throw new Error('Payment exceeds outstanding balance')
  return true
}

export type StorePaymentMethod = 'mercadopago' | 'cash' | 'transfer'

export const paymentDiscountRate: Record<StorePaymentMethod, number> = {
  mercadopago: 0,
  cash: 0.15,
  transfer: 0.05,
}

export function paymentDiscountPercent(method: StorePaymentMethod) {
  return Math.round(paymentDiscountRate[method] * 100)
}

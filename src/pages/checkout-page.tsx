import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSEO } from '../hooks/use-seo'
import { api } from '../lib/api'
import { formatCurrency, normalizeCouponCode } from '../lib/utils'
import { useCartStore } from '../store/cart-store'
import { paymentDiscountRate, paymentDiscountPercent, type StorePaymentMethod } from '../lib/payment-methods'
import type { CouponValidation, Order } from '../types'

type CheckoutResult = { order: Order; whatsappUrl?: string; initPoint?: string; message: string }

export function CheckoutPage() {
  useSEO({ title: 'Checkout' })
  const { items, clearCart } = useCartStore()
  const [searchParams] = useSearchParams()
  const [paymentMethod, setPaymentMethod] = useState<StorePaymentMethod>('mercadopago')
  const [confirmation, setConfirmation] = useState<{ order: Order; whatsappUrl?: string; message?: string } | null>(null)
  const [form, setForm] = useState({
    customerName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    province: '',
    postalCode: '',
    notes: '',
    sendWhatsAppSummary: true,
    couponCode: '',
    shippingMethod: 'delivery' as 'delivery' | 'branch',
  })
  const [orderFeedback, setOrderFeedback] = useState('')
  const [couponFeedback, setCouponFeedback] = useState('')
  const [couponResult, setCouponResult] = useState<CouponValidation | null>(null)

  const settingsQuery = useQuery({
    queryKey: ['store-settings'],
    queryFn: () => api.settings(),
  })

  const subtotal = useMemo(
    () => items.reduce((acc, item) => acc + item.product.price * item.quantity, 0),
    [items],
  )

  const settings = settingsQuery.data

  const payload = {
    ...form,
    paymentMethod,
    couponCode: couponResult?.valid ? couponResult.coupon?.code : undefined,
    shippingLabel:
      form.shippingMethod === 'branch'
        ? settings?.branchShippingLabel
        : settings?.standardShippingLabel,
    shippingCost: 0,
    items: items.map((item) => ({
      productId: item.product.id,
      productName: `${item.product.name}${item.selectedVariant ? ` - ${item.selectedVariant.name || item.selectedVariant.color}` : ''}`,
      variantId: item.selectedVariant?.id,
      variantLabel: item.selectedVariant ? item.selectedVariant.name || item.selectedVariant.color : undefined,
      quantity: item.quantity,
      unitPrice: item.product.price,
    })),
  }

  const checkoutMutation = useMutation({
    mutationFn: async (): Promise<CheckoutResult> => {
      const created = await api.createOrder(payload)
      if (paymentMethod !== 'mercadopago') return { ...created, initPoint: undefined, message: '' }
      try {
        const preference = await api.createPreference({ ...payload, orderNumber: created.order.orderNumber })
        return { ...created, initPoint: preference.initPoint, message: '' }
      } catch (error) {
        return { ...created, message: error instanceof Error ? error.message : 'No pudimos abrir Mercado Pago.' }
      }
    },
    onSuccess: (result) => {
      setOrderFeedback('')
      setConfirmation({ order: result.order, whatsappUrl: result.whatsappUrl, message: result.message })
      if (paymentMethod === 'mercadopago' && result.initPoint) {
        window.location.assign(result.initPoint)
        return
      }
      if (paymentMethod !== 'mercadopago') clearCart()
      else setOrderFeedback(`El pedido ${result.order.orderNumber} quedó guardado. El carrito sigue disponible; podés reintentar el pago.`)
    },
    onError: (error) => setOrderFeedback(error instanceof Error ? error.message : 'No se pudo registrar el pedido.'),
  })

  const couponMutation = useMutation({
    mutationFn: () => api.validateCoupon(normalizeCouponCode(form.couponCode), subtotal),
    onSuccess: (result) => {
      setCouponResult(result.valid ? result : null)
      setCouponFeedback(result.message || (result.valid ? 'Cupon aplicado.' : 'No se pudo aplicar el cupon.'))
      if (result.valid && result.coupon?.code) {
        setForm((current) => ({ ...current, couponCode: result.coupon!.code }))
      }
    },
    onError: (error) => {
      setCouponResult(null)
      setCouponFeedback(error instanceof Error ? error.message : 'No se pudo validar el cupon.')
    },
  })

  const subtotalAfterDiscount = couponResult?.valid ? couponResult.total : subtotal
  const couponDiscountAmount = couponResult?.valid ? couponResult.discountAmount : 0
  const paymentDiscountAmount = Math.round(subtotalAfterDiscount * paymentDiscountRate[paymentMethod] * 100) / 100
  const subtotalAfterAllDiscounts = subtotalAfterDiscount - paymentDiscountAmount
  const qualifiesForFreeShipping = Boolean(
    settings?.freeShippingEnabled && form.shippingMethod === 'delivery' && subtotalAfterAllDiscounts >= settings.freeShippingThreshold,
  )
  const shippingCost =
    form.shippingMethod === 'branch'
      ? settings?.branchShippingCost || 0
      : qualifiesForFreeShipping
        ? 0
        : settings?.standardShippingCost || 0
  const total = subtotalAfterAllDiscounts + shippingCost
  const shippingLabel =
    form.shippingMethod === 'branch'
      ? settings?.branchShippingLabel || 'Envio a sucursal'
      : qualifiesForFreeShipping
        ? settings?.freeShippingThreshold
          ? `Envio gratis desde ${formatCurrency(settings.freeShippingThreshold)}`
          : 'Envio gratis'
        : settings?.standardShippingLabel || 'Envio a domicilio'
  const returnedPayment = searchParams.get('payment')
  const returnedOrder = searchParams.get('order') || searchParams.get('external_reference')
  const completedManualOrder = confirmation?.order.paymentMethod !== 'mercadopago' ? confirmation?.order : null
  const summaryLines = completedManualOrder
    ? completedManualOrder.items.map((item, index) => ({ id: `${item.productId}-${index}`, name: item.productName || 'Producto', quantity: item.quantity, lineTotal: item.unitPrice * item.quantity }))
    : items.map((item) => ({ id: `${item.product.id}-${item.selectedVariant?.id || 'base'}`, name: item.product.name + (item.selectedVariant ? ` · ${item.selectedVariant.name || item.selectedVariant.color}` : ''), quantity: item.quantity, lineTotal: item.product.price * item.quantity }))
  const summarySubtotal = completedManualOrder?.subtotal ?? subtotal
  const summaryCouponDiscount = completedManualOrder ? Math.max(0, completedManualOrder.discountAmount - completedManualOrder.paymentDiscountAmount) : couponDiscountAmount
  const summaryPaymentDiscount = completedManualOrder?.paymentDiscountAmount ?? paymentDiscountAmount
  const summaryShippingCost = completedManualOrder?.shippingCost ?? shippingCost
  const summaryShippingLabel = completedManualOrder?.shippingLabel ?? shippingLabel
  const summaryTotal = completedManualOrder?.total ?? total

  return (
    <section className="bg-transparent py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-8 text-center">
          <p className="text-xs uppercase tracking-[0.3em] text-[var(--color-muted)]">Checkout</p>
          <h1 className="font-display mt-2 text-4xl font-extrabold tracking-[-0.03em] text-[var(--color-primary)]">
            Finalizar compra
          </h1>
        </div>
        {returnedPayment && returnedPayment !== 'success' ? <div role="status" className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><b>{returnedPayment === 'cancelled' ? 'El pago no se completó.' : 'El pago está pendiente.'}</b><p className="mt-1">Tu carrito sigue acá y el pedido{returnedOrder ? ` ${returnedOrder}` : ''} quedó registrado. Podés elegir otro medio de pago o volver a intentarlo.</p></div> : null}
        <div className="grid gap-6 lg:grid-cols-[1fr,360px]">
          <form
            className="rounded-[2rem] border border-[var(--color-border)] bg-white p-6 text-[var(--color-primary)] shadow-[0_14px_30px_rgba(17,24,39,0.05)]"
            onSubmit={(event) => {
              event.preventDefault()
              checkoutMutation.mutate()
            }}
          >
            <h2 className="mb-4 font-display text-xl font-semibold">Tus datos</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {[
                ['customerName', 'Nombre completo'],
                ['email', 'Email'],
                ['phone', 'Telefono'],
                ['address', 'Direccion'],
                ['city', 'Ciudad'],
                ['province', 'Provincia'],
                ['postalCode', 'Codigo postal'],
              ].map(([key, label]) => (
                <label key={key} className={key === 'address' ? 'md:col-span-2' : ''}>
                  <span className="mb-2 block text-sm font-medium text-[var(--color-primary)]">{label}</span>
                  <input
                    required
                    value={form[key as keyof typeof form] as string}
                    onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
                    className="w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-primary)] outline-none"
                  />
                </label>
              ))}
              <label className="md:col-span-2">
                <span className="mb-2 block text-sm font-medium text-[var(--color-primary)]">Forma de envío</span>
                <div className="grid gap-3">
                  <button
                    type="button"
                    onClick={() => setForm((current) => ({ ...current, shippingMethod: 'delivery' }))}
                    className={`rounded-[1.5rem] border px-4 py-4 text-left transition ${
                      form.shippingMethod === 'delivery'
                        ? 'border-[var(--color-primary)] bg-[#fff7f4]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface)]'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-[var(--color-primary)]">
                      {settings?.standardShippingLabel || 'Envío a domicilio'}
                    </span>
                    <span className="mt-1 block text-sm text-[var(--color-muted)]">
                      {qualifiesForFreeShipping ? 'Gratis para este pedido.' : formatCurrency(settings?.standardShippingCost || 0)}
                    </span>
                  </button>
                  {settings?.branchShippingEnabled ? (
                    <button
                      type="button"
                      onClick={() => setForm((current) => ({ ...current, shippingMethod: 'branch' }))}
                      className={`rounded-[1.5rem] border px-4 py-4 text-left transition ${
                        form.shippingMethod === 'branch'
                          ? 'border-[var(--color-primary)] bg-[#fff7f4]'
                          : 'border-[var(--color-border)] bg-[var(--color-surface)]'
                      }`}
                    >
                      <span className="block text-sm font-semibold text-[var(--color-primary)]">
                        {settings.branchShippingLabel}
                      </span>
                      <span className="mt-1 block text-sm text-[var(--color-muted)]">
                        {formatCurrency(settings.branchShippingCost)}
                      </span>
                    </button>
                  ) : null}
                </div>
                {settings?.freeShippingEnabled ? (
                  <p className="mt-2 text-sm text-emerald-700">
                    Envío gratis automático a partir de {formatCurrency(settings.freeShippingThreshold)}.
                  </p>
                ) : null}
              </label>
              <fieldset className="md:col-span-2">
                <legend className="mb-3 text-base font-semibold">¿Cómo querés pagar?</legend>
                <div className="grid gap-3 md:grid-cols-3">
                  {([
                    { id: 'mercadopago', title: 'Mercado Pago', detail: 'Pagá online de forma segura.', badge: 'Pago online' },
                    { id: 'cash', title: 'Efectivo en el local', detail: 'Pagás cuando estés en el local.', badge: `${paymentDiscountPercent('cash')}% de descuento` },
                    { id: 'transfer', title: 'Transferencia', detail: 'En el local o coordinada online por WhatsApp.', badge: `${paymentDiscountPercent('transfer')}% de descuento` },
                  ] as const).map((method) => <label key={method.id} className={`flex min-h-36 cursor-pointer flex-col rounded-2xl border p-4 transition ${paymentMethod === method.id ? 'border-[var(--color-primary)] bg-[#fff7f4] ring-2 ring-[var(--color-primary)]/10' : 'border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-primary)]/40'}`}>
                    <span className="flex items-center justify-between gap-2"><span className="font-semibold">{method.title}</span><input type="radio" name="paymentMethod" value={method.id} checked={paymentMethod === method.id} onChange={() => { setPaymentMethod(method.id); setConfirmation(null); setOrderFeedback('') }} className="h-5 w-5 accent-[var(--color-primary)]"/></span>
                    <span className="mt-2 text-sm leading-5 text-[var(--color-muted)]">{method.detail}</span>
                    <span className={`mt-auto pt-3 text-xs font-bold ${method.id === 'mercadopago' ? 'text-[var(--color-primary)]' : 'text-emerald-700'}`}>{method.badge}</span>
                  </label>)}
                </div>
                {paymentMethod === 'cash' ? <p className="mt-3 rounded-xl bg-[var(--color-surface)] p-3 text-sm leading-5 text-[var(--color-muted)]">Al continuar, reservamos tu pedido con el descuento. El pago queda pendiente hasta que se confirme en el local.</p> : null}
                {paymentMethod === 'transfer' ? <p className="mt-3 rounded-xl bg-[var(--color-surface)] p-3 text-sm leading-5 text-[var(--color-muted)]">Al continuar, reservamos tu pedido con el descuento. Te contactaremos por WhatsApp para coordinar la transferencia y confirmar el pago.</p> : null}
              </fieldset>
              <label className="md:col-span-2">
                <span className="mb-2 block text-sm font-medium text-[var(--color-primary)]">Cupon de descuento</span>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    value={form.couponCode}
                    onChange={(event) => {
                      const nextCode = normalizeCouponCode(event.target.value)
                      setForm((current) => ({ ...current, couponCode: nextCode }))
                      if (couponResult?.coupon?.code !== nextCode) {
                        setCouponResult(null)
                      }
                    }}
                    placeholder="Ej: BIENVENIDA10"
                    className="w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm uppercase text-[var(--color-primary)] outline-none"
                  />
                  <button
                    type="button"
                    disabled={!form.couponCode || couponMutation.isPending || items.length === 0}
                    onClick={() => couponMutation.mutate()}
                    className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3 text-sm font-semibold text-[var(--color-primary)]"
                  >
                    {couponMutation.isPending ? 'Validando...' : 'Aplicar'}
                  </button>
                </div>
                {couponFeedback ? (
                  <p className={`mt-2 text-sm ${couponResult?.valid ? 'text-emerald-700' : 'text-rose-500'}`}>
                    {couponFeedback}
                  </p>
                ) : null}
              </label>
              <label className="md:col-span-2">
                <span className="mb-2 block text-sm font-medium text-[var(--color-primary)]">Notas del pedido</span>
                <textarea
                  value={form.notes}
                  onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                  className="min-h-28 w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-primary)] outline-none"
                />
              </label>
            </div>
            <div className="mt-7 rounded-2xl bg-[var(--color-surface)] p-4 text-sm text-[var(--color-muted)]">
              {paymentMethod === 'mercadopago' ? 'Vas a continuar a Mercado Pago para completar el pago.' : 'El pedido quedará pendiente de confirmación de pago. No se te cobrará ahora.'}
            </div>
            <button type="submit" disabled={checkoutMutation.isPending || items.length === 0 || Boolean(confirmation)} className="btn-primary mt-4 inline-flex w-full justify-center rounded-full px-6 py-4 text-base font-bold disabled:cursor-not-allowed disabled:opacity-50">
              {checkoutMutation.isPending ? 'Preparando tu pedido…' : confirmation ? 'Pedido registrado' : 'Continuar'}
            </button>
            {confirmation ? <div role="status" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950"><p className="font-bold">Pedido {confirmation.order.orderNumber} registrado</p><p className="mt-1">{confirmation.order.paymentMethod === 'mercadopago' ? (confirmation.message || 'No pudimos abrir Mercado Pago. El carrito se conserva y el pedido quedó guardado.') : confirmation.order.paymentMethod === 'cash' ? 'Pendiente de confirmación de pago. Presentá este número de pedido en el local para abonar en efectivo.' : 'Pendiente de confirmación de pago. Te contactaremos por WhatsApp para coordinar la transferencia, en el local o a distancia.'}</p><p className="mt-2 font-semibold">Total: {formatCurrency(confirmation.order.total)}</p>{confirmation.whatsappUrl ? <a href={confirmation.whatsappUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-full bg-emerald-700 px-5 py-3 font-semibold text-white">Coordinar por WhatsApp</a> : null}</div> : null}
            {orderFeedback ? <p className="mt-5 text-sm text-[var(--color-muted)]">{orderFeedback}</p> : null}
          </form>
          <aside className="h-fit rounded-[2rem] border border-[var(--color-border)] bg-white p-6 shadow-[0_14px_30px_rgba(17,24,39,0.05)]">
            <h2 className="font-display text-xl font-semibold text-[var(--color-primary)]">Resumen del pedido</h2>
            <div className="mt-6 space-y-4">
              {summaryLines.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 text-sm text-[var(--color-muted)]">
                  <span>{item.name} x {item.quantity}</span>
                  <span>{formatCurrency(item.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="mt-6 border-t border-[var(--color-border)] pt-4">
              <div className="flex items-center justify-between text-sm text-[var(--color-muted)]">
                <span>Subtotal</span>
                <span>{formatCurrency(summarySubtotal)}</span>
              </div>
              {summaryCouponDiscount > 0 ? (
                <div className="mt-3 flex items-center justify-between text-sm text-emerald-700">
                  <span>Descuento de cupón</span>
                  <span>-{formatCurrency(summaryCouponDiscount)}</span>
                </div>
              ) : null}
              {summaryPaymentDiscount > 0 ? <div className="mt-3 flex items-center justify-between text-sm text-emerald-700"><span>Descuento por {completedManualOrder?.paymentMethod === 'cash' || paymentMethod === 'cash' ? 'efectivo' : 'transferencia'}</span><span>-{formatCurrency(summaryPaymentDiscount)}</span></div> : null}
              <div className="mt-3 flex items-center justify-between text-sm text-[var(--color-muted)]">
                <span>{summaryShippingLabel}</span>
                <span>{summaryShippingCost === 0 ? 'Gratis' : formatCurrency(summaryShippingCost)}</span>
              </div>
              <div className="mt-4 flex items-center justify-between font-display text-lg font-semibold text-[var(--color-primary)]">
                <span>Total</span>
                <span>{formatCurrency(summaryTotal)}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}

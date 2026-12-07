import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useCartStore } from '../store/cart-store'
import { useSEO } from '../hooks/use-seo'

export function PaymentReturnPage() {
  useSEO({ title: 'Pago recibido' })
  const [searchParams] = useSearchParams()
  const clearCart = useCartStore((state) => state.clearCart)
  const approved = searchParams.get('payment') === 'success' || searchParams.get('status') === 'approved' || searchParams.get('collection_status') === 'approved'
  const orderNumber = searchParams.get('order') || searchParams.get('external_reference')

  useEffect(() => {
    if (approved) clearCart()
  }, [approved, clearCart])

  return <section className="mx-auto max-w-2xl px-4 py-20 text-center">
    <p className="text-xs font-bold uppercase tracking-[0.25em] text-[var(--color-muted)]">Pedido {orderNumber || ''}</p>
    <h1 className="font-display mt-3 text-4xl font-extrabold text-[var(--color-primary)]">{approved ? '¡Pago recibido!' : 'Estado de tu pago'}</h1>
    <p className="mt-4 text-base leading-7 text-[var(--color-muted)]">{approved ? 'Mercado Pago informó que el pago fue aprobado. Ya registramos tu pedido.' : 'El pedido quedó registrado. El estado del pago se actualizará cuando recibamos la confirmación.'}</p>
    <Link to="/anahinails/productos" className="btn-primary mt-8 inline-flex rounded-full px-7 py-4 font-semibold">Volver a la tienda</Link>
  </section>
}

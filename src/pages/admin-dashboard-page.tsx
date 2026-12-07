import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Menu, Package, Settings, Shapes, ShoppingCart, TicketPercent, Trash2, X } from 'lucide-react'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useSEO } from '../hooks/use-seo'
import { api } from '../lib/api'
import { brandConfigs, storeSites } from '../lib/constants'
import { cn, formatCurrency, normalizeCouponCode, slugify } from '../lib/utils'
import type {
  Category,
  DiscountCoupon,
  Product,
  ProductBadge,
  ProductVariant,
  Order,
  StoreSettings,
  StoreSite,
} from '../types'

type AdminTab = 'products' | 'categories' | 'orders' | 'coupons' | 'settings'

const panelClass =
  'rounded-[2rem] border border-[var(--color-border)] bg-[var(--color-surface-card)] shadow-[0_18px_40px_rgba(17,24,39,0.08)]'
const inputClass =
  'w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] outline-none'
const outlineButtonClass =
  'rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-text)]'

const adminTabs: Array<{
  key: AdminTab
  label: string
  description: string
  icon: typeof Package
}> = [
  { key: 'products', label: 'Productos', description: 'Listado, edición y stock', icon: Package },
  { key: 'categories', label: 'Categorias', description: 'Ordená la tienda', icon: Shapes },
  { key: 'orders', label: 'Pedidos', description: 'Seguimiento comercial', icon: ShoppingCart },
  { key: 'coupons', label: 'Cupones', description: 'Promos y descuentos', icon: TicketPercent },
  { key: 'settings', label: 'Configuracion', description: 'Envios y checkout', icon: Settings },
]

const emptyProductForm = (): Partial<Product> => ({
  name: '',
  slug: '',
  sku: '',
  shortDescription: '',
  description: '',
  price: 0,
  compareAtPrice: 0,
  stock: 0,
  imageUrls: [''],
  badges: [],
  featured: false,
  visible: true,
  categoryId: '',
  site: 'anahinails',
  subcategory: '',
  brand: '',
  variants: [],
})

const emptyCategoryForm: Partial<Category> = {
  name: '',
  description: '',
  slug: '',
  site: 'anahinails',
  imageUrl: '',
  subcategories: [],
}

const emptyCouponForm: Partial<DiscountCoupon> = {
  code: '',
  description: '',
  type: 'percentage',
  value: 0,
  minSubtotal: null,
  active: true,
  startsAt: '',
  endsAt: '',
  usageLimit: null,
}

const defaultSettingsForm: StoreSettings = {
  id: 'main',
  installmentsCount: 3,
  standardShippingLabel: 'Envío a domicilio',
  standardShippingCost: 0,
  branchShippingEnabled: true,
  branchShippingLabel: 'Envío a sucursal',
  branchShippingCost: 0,
  freeShippingEnabled: true,
  freeShippingThreshold: 250000,
}

const badgeOptions: Array<{ value: ProductBadge; label: string }> = [
  { value: 'new', label: 'Nuevo' },
  { value: 'sale', label: 'Oferta' },
  { value: 'best-seller', label: 'Mas vendido' },
]

function emptyVariant(): ProductVariant {
  return { id: '', name: '', color: '', imageUrl: '', stock: 0 }
}

function toLocalDateTime(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset()
  const local = new Date(date.getTime() - offset * 60000)
  return local.toISOString().slice(0, 16)
}

function parseSubcategories(value: string) {
  return Array.from(
    new Set(
      value
        .split(/\r?\n|,/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  )
}

function ProductEditorModal({
  open,
  form,
  categories,
  uploadingImage,
  onClose,
  onChange,
  onSubmit,
  onUpload,
  pending,
}: {
  open: boolean
  form: Partial<Product>
  categories: Category[]
  uploadingImage: boolean
  onClose: () => void
  onChange: (updater: (current: Partial<Product>) => Partial<Product>) => void
  onSubmit: () => void
  onUpload: (files: FileList | File[]) => void
  pending: boolean
}) {
  if (!open) return null

  const selectedCategory = categories.find((category) => category.id === form.categoryId)
  const availableSubcategories = selectedCategory?.subcategories || []

  return (
    <div className="fixed inset-0 z-50 bg-black/50 p-3 sm:p-6" onClick={onClose}>
      <div
        className="mx-auto h-full max-w-4xl overflow-y-auto rounded-[2rem] bg-[var(--color-surface-card)] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.22)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-[var(--color-muted)]">Editor de producto</p>
            <h3 className="mt-2 font-display text-3xl font-black tracking-[-0.04em] text-[var(--color-text)]">
              {form.id ? 'Editar producto' : 'Nuevo producto'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-full border border-[var(--color-border)] p-3">
            <X size={18} />
          </button>
        </div>

        <form
          className="mt-6 grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Nombre</span>
              <input
                value={form.name || ''}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    name: event.target.value,
                    slug: current.id ? current.slug : slugify(event.target.value),
                  }))
                }
                className={inputClass}
              />
            </label>
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">SKU</span>
              <input
                value={form.sku || ''}
                onChange={(event) => onChange((current) => ({ ...current, sku: event.target.value }))}
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Sitio</span>
              <select
                value={form.site || 'anahinails'}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    site: event.target.value as StoreSite,
                    categoryId: '',
                  }))
                }
                className={inputClass}
              >
                {storeSites.map((site) => (
                  <option key={site} value={site}>
                    {brandConfigs[site].name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Categoría</span>
              <select
                value={form.categoryId || ''}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    categoryId: event.target.value,
                    subcategory: '',
                  }))
                }
                className={inputClass}
              >
                <option value="">Seleccionar</option>
                {categories
                  .filter((category) => category.site === (form.site || 'anahinails'))
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Subcategoría</span>
              {availableSubcategories.length > 0 ? (
                <select
                  value={form.subcategory || ''}
                  onChange={(event) => onChange((current) => ({ ...current, subcategory: event.target.value }))}
                  className={cn(inputClass, 'mb-3')}
                >
                  <option value="">Seleccionar subcategoría</option>
                  {availableSubcategories.map((subcategory) => (
                    <option key={subcategory} value={subcategory}>
                      {subcategory}
                    </option>
                  ))}
                </select>
              ) : null}
              <input
                value={form.subcategory || ''}
                onChange={(event) => onChange((current) => ({ ...current, subcategory: event.target.value }))}
                placeholder={availableSubcategories.length > 0 ? 'O escribir una nueva subcategoría' : 'Subcategoría'}
                className={inputClass}
              />
            </label>
          </div>

          <label>
            <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Marca</span>
            <input
              value={form.brand || ''}
              onChange={(event) => onChange((current) => ({ ...current, brand: event.target.value }))}
              placeholder="Ej: Navi, Bompassy"
              className={inputClass}
            />
          </label>

          <label>
            <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Descripción corta</span>
            <input
              value={form.shortDescription || ''}
              onChange={(event) => onChange((current) => ({ ...current, shortDescription: event.target.value }))}
              className={inputClass}
            />
          </label>

          <label>
            <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Descripción</span>
            <textarea
              value={form.description || ''}
              onChange={(event) => onChange((current) => ({ ...current, description: event.target.value }))}
              className={cn(inputClass, 'min-h-32')}
            />
          </label>

          <div className="grid gap-4 md:grid-cols-4">
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Precio</span>
              <input
                type="number"
                min="0"
                value={form.price || 0}
                onChange={(event) => onChange((current) => ({ ...current, price: Number(event.target.value) }))}
                className={inputClass}
              />
            </label>
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Precio anterior</span>
              <input
                type="number"
                min="0"
                value={form.compareAtPrice || 0}
                onChange={(event) =>
                  onChange((current) => ({ ...current, compareAtPrice: Number(event.target.value) || null }))
                }
                className={inputClass}
              />
            </label>
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Stock</span>
              <input
                type="number"
                min="0"
                value={form.stock || 0}
                onChange={(event) => onChange((current) => ({ ...current, stock: Number(event.target.value) }))}
                className={inputClass}
              />
            </label>
            <label className="flex items-end">
              <span className="flex w-full items-center gap-3 rounded-2xl bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-text)]">
                <input
                  type="checkbox"
                  checked={Boolean(form.featured)}
                  onChange={(event) => onChange((current) => ({ ...current, featured: event.target.checked }))}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
                Producto destacado
              </span>
            </label>
            <label className="flex items-end">
              <span className="flex w-full items-center gap-3 rounded-2xl bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-text)]">
                <input type="checkbox" checked={form.visible !== false} onChange={(event) => onChange((current) => ({ ...current, visible: event.target.checked }))} className="h-4 w-4 accent-[var(--color-accent)]" />
                Visible en tienda
              </span>
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr),280px]">
            <label>
              <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Imagen principal</span>
              <input
                value={form.imageUrls?.[0] || ''}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    imageUrls: [event.target.value, ...(current.imageUrls || []).slice(1)],
                  }))
                }
                className={inputClass}
              />
            </label>
            <label className="rounded-[1.5rem] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4 text-sm text-[var(--color-muted)]">
              <span className="mb-2 block font-medium text-[var(--color-text)]">Subir imágenes</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => {
                  const files = event.target.files
                  if (files?.length) {
                    onUpload(files)
                    event.target.value = ''
                  }
                }}
                className="block w-full"
              />
              <span className="mt-2 block text-xs">{uploadingImage ? 'Subiendo...' : 'Carga directa a Cloudinary al seleccionar'}</span>
            </label>
          </div>

          <div className={cn(panelClass, 'p-5')}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="font-semibold text-[var(--color-text)]">Galería del producto</h4>
                <p className="text-sm text-[var(--color-muted)]">Podés subir varias imágenes. La primera queda como principal.</p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(form.imageUrls || []).filter(Boolean).map((image, index) => (
                <div key={`${image}-${index}`} className="overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-surface)]">
                  <div className="aspect-square bg-white">
                    <img src={image} alt={`Imagen ${index + 1}`} className="h-full w-full object-contain p-3" />
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] px-3 py-3">
                    <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-muted)]">
                      {index === 0 ? 'Principal' : `Imagen ${index + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange((current) => ({
                          ...current,
                          imageUrls: (current.imageUrls || []).filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      className="inline-flex items-center gap-2 rounded-full border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600"
                    >
                      <Trash2 size={14} />
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {badgeOptions.map((badge) => (
              <label
                key={badge.value}
                className="flex items-center gap-3 rounded-2xl bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-text)]"
              >
                <input
                  type="checkbox"
                  checked={Boolean(form.badges?.includes(badge.value))}
                  onChange={(event) =>
                    onChange((current) => ({
                      ...current,
                      badges: event.target.checked
                        ? [...new Set([...(current.badges || []), badge.value])]
                        : (current.badges || []).filter((item) => item !== badge.value),
                    }))
                  }
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
                {badge.label}
              </label>
            ))}
          </div>

          <div className={cn(panelClass, 'p-5')}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="font-semibold text-[var(--color-text)]">Variantes</h4>
                <p className="text-sm text-[var(--color-muted)]">Color, nombre, foto y stock por variante.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange((current) => ({ ...current, variants: [...(current.variants || []), emptyVariant()] }))
                }
                className={outlineButtonClass}
              >
                Agregar variante
              </button>
            </div>

            <div className="mt-4 grid gap-4">
              {(form.variants || []).map((variant, index) => (
                <div key={`${variant.id || 'variant'}-${index}`} className="rounded-[1.5rem] border border-[var(--color-border)] p-4">
                  <div className="grid gap-4 md:grid-cols-4">
                    <input
                      value={variant.name || ''}
                      onChange={(event) =>
                        onChange((current) => ({
                          ...current,
                          variants: (current.variants || []).map((item, itemIndex) =>
                            itemIndex === index ? { ...item, name: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Nombre"
                      className={inputClass}
                    />
                    <input
                      value={variant.color || ''}
                      onChange={(event) =>
                        onChange((current) => ({
                          ...current,
                          variants: (current.variants || []).map((item, itemIndex) =>
                            itemIndex === index ? { ...item, color: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Color"
                      className={inputClass}
                    />
                    <input
                      type="number"
                      min="0"
                      value={variant.stock || 0}
                      onChange={(event) =>
                        onChange((current) => ({
                          ...current,
                          variants: (current.variants || []).map((item, itemIndex) =>
                            itemIndex === index ? { ...item, stock: Number(event.target.value) } : item,
                          ),
                        }))
                      }
                      placeholder="Stock"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChange((current) => ({
                          ...current,
                          variants: (current.variants || []).filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      className="rounded-full border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600"
                    >
                      Eliminar
                    </button>
                  </div>
                  <input
                    value={variant.imageUrl || ''}
                    onChange={(event) =>
                      onChange((current) => ({
                        ...current,
                        variants: (current.variants || []).map((item, itemIndex) =>
                          itemIndex === index ? { ...item, imageUrl: event.target.value } : item,
                        ),
                      }))
                    }
                    placeholder="URL de imagen de la variante"
                    className={cn(inputClass, 'mt-4')}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className={outlineButtonClass}>
              Cancelar
            </button>
            <button className="btn-primary rounded-full px-6 py-4 text-sm font-semibold">
              {pending ? 'Guardando...' : 'Guardar producto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function AdminModal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 bg-black/50 p-3 sm:p-6" onClick={onClose}>
    <div className="mx-auto max-h-full max-w-3xl overflow-y-auto rounded-[2rem] bg-[var(--color-surface-card)] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.22)]" onClick={(event) => event.stopPropagation()}>
      <div className="mb-6 flex items-center justify-between gap-4"><h3 className="font-display text-2xl font-black text-[var(--color-text)]">{title}</h3><button type="button" onClick={onClose} className="rounded-full border border-[var(--color-border)] p-3"><X size={18} /></button></div>
      {children}
    </div>
  </div>
}

function CategoryEditorModal({ form, pending, onChange, onSubmit, onClose }: { form: Partial<Category>; pending: boolean; onChange: (value: Partial<Category>) => void; onSubmit: () => void; onClose: () => void }) {
  const subcategoriesValue = (form.subcategories || []).join('\n')
  return <AdminModal title={form.id ? 'Editar categoría' : 'Nueva categoría'} onClose={onClose}>
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); onSubmit() }}>
      <label><span className="mb-2 block text-sm font-medium">Nombre</span><input value={form.name || ''} onChange={(event) => onChange({ ...form, name: event.target.value, slug: slugify(event.target.value) })} className={inputClass} required /></label>
      <label><span className="mb-2 block text-sm font-medium">Slug</span><input value={form.slug || ''} onChange={(event) => onChange({ ...form, slug: event.target.value })} className={inputClass} required /></label>
      <label><span className="mb-2 block text-sm font-medium">Descripción</span><textarea value={form.description || ''} onChange={(event) => onChange({ ...form, description: event.target.value })} className={cn(inputClass, 'min-h-28')} /></label>
      <div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-medium">Sitio</span><select value={form.site || 'anahinails'} onChange={(event) => onChange({ ...form, site: event.target.value as StoreSite })} className={inputClass}>{storeSites.map((site) => <option key={site} value={site}>{brandConfigs[site].name}</option>)}</select></label><label><span className="mb-2 block text-sm font-medium">Imagen</span><input value={form.imageUrl || ''} onChange={(event) => onChange({ ...form, imageUrl: event.target.value })} placeholder="https://..." className={inputClass} /></label></div>
      <label><span className="mb-2 block text-sm font-medium">Subcategorías</span><textarea value={subcategoriesValue} onChange={(event) => onChange({ ...form, subcategories: parseSubcategories(event.target.value) })} placeholder="Una por línea o separadas por coma" className={cn(inputClass, 'min-h-32')} /></label>
      <div className="flex justify-end gap-3"><button type="button" onClick={onClose} className={outlineButtonClass}>Cancelar</button><button className="btn-primary rounded-full px-5 py-3 text-sm font-semibold">{pending ? 'Guardando...' : 'Guardar categoría'}</button></div>
    </form>
  </AdminModal>
}

function CouponEditorModal({ form, pending, onChange, onSubmit, onClose }: { form: Partial<DiscountCoupon>; pending: boolean; onChange: (value: Partial<DiscountCoupon>) => void; onSubmit: () => void; onClose: () => void }) {
  return <AdminModal title={form.id ? 'Editar cupón' : 'Nuevo cupón'} onClose={onClose}>
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); onSubmit() }}>
      <div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-medium">Código</span><input value={form.code || ''} onChange={(event) => onChange({ ...form, code: normalizeCouponCode(event.target.value) })} className={cn(inputClass, 'uppercase')} required /></label><label><span className="mb-2 block text-sm font-medium">Tipo</span><select value={form.type || 'percentage'} onChange={(event) => onChange({ ...form, type: event.target.value as DiscountCoupon['type'] })} className={inputClass}><option value="percentage">Porcentaje</option><option value="fixed">Monto fijo</option></select></label></div>
      <label><span className="mb-2 block text-sm font-medium">Descripción</span><input value={form.description || ''} onChange={(event) => onChange({ ...form, description: event.target.value })} className={inputClass} /></label>
      <div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-medium">Valor</span><input type="number" min="0" value={form.value || 0} onChange={(event) => onChange({ ...form, value: Number(event.target.value) })} className={inputClass} /></label><label><span className="mb-2 block text-sm font-medium">Compra mínima</span><input type="number" min="0" value={form.minSubtotal ?? ''} onChange={(event) => onChange({ ...form, minSubtotal: event.target.value ? Number(event.target.value) : null })} className={inputClass} /></label></div>
      <div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-medium">Límite de usos</span><input type="number" min="0" value={form.usageLimit ?? ''} onChange={(event) => onChange({ ...form, usageLimit: event.target.value ? Number(event.target.value) : null })} className={inputClass} /></label><label className="flex items-end gap-3 pb-3 text-sm font-medium"><input type="checkbox" checked={Boolean(form.active)} onChange={(event) => onChange({ ...form, active: event.target.checked })} className="h-4 w-4 accent-[var(--color-accent)]" />Cupón activo</label></div>
      <div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-medium">Desde</span><input type="datetime-local" value={form.startsAt || ''} onChange={(event) => onChange({ ...form, startsAt: event.target.value })} className={inputClass} /></label><label><span className="mb-2 block text-sm font-medium">Hasta</span><input type="datetime-local" value={form.endsAt || ''} onChange={(event) => onChange({ ...form, endsAt: event.target.value })} className={inputClass} /></label></div>
      <div className="flex justify-end gap-3"><button type="button" onClick={onClose} className={outlineButtonClass}>Cancelar</button><button className="btn-primary rounded-full px-5 py-3 text-sm font-semibold">{pending ? 'Guardando...' : 'Guardar cupón'}</button></div>
    </form>
  </AdminModal>
}

const orderStatusLabels: Record<string, string> = { pending: 'Pendiente de pago', pending_payment_confirmation: 'Pendiente de confirmación de pago', paid: 'Pago confirmado', packing: 'Preparando pedido', shipped: 'Enviado', cancelled: 'Cancelado' }
const paymentMethodLabels: Record<string, string> = { mercadopago: 'Mercado Pago', cash: 'Efectivo en el local', transfer: 'Transferencia' }

function OrderLineItems({ order, compact = false }: { order: Order; compact?: boolean }) {
  if (!order.items?.length) return <span className="text-xs text-[var(--color-muted)]">Sin detalle de productos</span>
  const visibleItems = compact ? order.items.slice(0, 2) : order.items
  return <div className="space-y-2">
    {visibleItems.map((item, index) => <div key={`${item.productId}-${index}`} className="flex justify-between gap-3 text-sm">
      <span className="min-w-0"><b>{item.quantity} ×</b> {item.productName || 'Producto'}{item.variantLabel ? <span className="block pl-6 text-xs text-[var(--color-muted)]">Variante: {item.variantLabel}</span> : null}</span>
      {!compact ? <span className="shrink-0 font-medium">{formatCurrency(item.unitPrice * item.quantity)}</span> : null}
    </div>)}
    {compact && order.items.length > visibleItems.length ? <p className="text-xs text-[var(--color-muted)]">+ {order.items.length - visibleItems.length} producto(s) más</p> : null}
  </div>
}

function OrderEditorModal({ order, onClose, onStatusChange }: { order: Order; onClose: () => void; onStatusChange: (status: string) => void }) {
  return <AdminModal title={`Pedido ${order.orderNumber}`} onClose={onClose}><div className="grid gap-4 text-sm"><div className="grid gap-4 rounded-2xl bg-[var(--color-surface)] p-4 sm:grid-cols-2"><p><b>Cliente:</b> {order.customerName}</p><p><b>Total:</b> {formatCurrency(order.total)}</p><p><b>Email:</b> {order.email}</p><p><b>Teléfono:</b> {order.phone}</p><p><b>Medio de pago:</b> {paymentMethodLabels[order.paymentMethod] || order.paymentMethod}</p><p><b>Descuento por pago:</b> {formatCurrency(order.paymentDiscountAmount || 0)}</p><p className="sm:col-span-2"><b>Envío:</b> {order.shippingLabel || 'Envío'} · {order.shippingCost ? formatCurrency(order.shippingCost) : 'Gratis'}</p><p className="sm:col-span-2"><b>Dirección:</b> {[order.address, order.city, order.province, order.postalCode].filter(Boolean).join(', ')}</p></div><section className="rounded-2xl border border-[var(--color-border)] p-4"><h3 className="mb-3 font-semibold">Productos para preparar</h3><OrderLineItems order={order}/></section><label><span className="mb-2 block font-medium">Estado del pago/pedido</span><select value={order.status} onChange={(event) => onStatusChange(event.target.value)} className={inputClass}>{['pending', 'pending_payment_confirmation', 'paid', 'packing', 'shipped', 'cancelled'].map((status) => <option key={status} value={status}>{orderStatusLabels[status]}</option>)}</select></label></div></AdminModal>
}

export function AdminDashboardPage() {
  useSEO({ title: 'Dashboard admin' })
  const queryClient = useQueryClient()
  const [token] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('admin-token') || '' : '',
  )
  const [activeTab, setActiveTab] = useState<AdminTab>('products')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [productEditorOpen, setProductEditorOpen] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [productPage, setProductPage] = useState(1)
  const [productsPerPage, setProductsPerPage] = useState(25)
  const [productListError, setProductListError] = useState('')
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([])
  const [bulkOperation, setBulkOperation] = useState<'set' | 'increase_percent' | 'decrease_percent' | 'increase_fixed' | 'decrease_fixed'>('set')
  const [bulkValue, setBulkValue] = useState('')
  const [categoryDeleteError, setCategoryDeleteError] = useState('')
  const [form, setForm] = useState<Partial<Product>>(emptyProductForm())
  const [categoryForm, setCategoryForm] = useState<Partial<Category>>(emptyCategoryForm)
  const [couponForm, setCouponForm] = useState<Partial<DiscountCoupon>>(emptyCouponForm)
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false)
  const [couponEditorOpen, setCouponEditorOpen] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [settingsForm, setSettingsForm] = useState<StoreSettings | null>(null)
  const showLegacyPanels = false
  const categoryEditorRef = useRef<HTMLFormElement | null>(null)

  const productsQuery = useQuery({
    queryKey: ['admin-products', token],
    queryFn: () => api.adminProducts(token),
    enabled: Boolean(token),
  })
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', token],
    queryFn: () => api.adminCategories(token),
    enabled: Boolean(token),
  })
  const ordersQuery = useQuery({
    queryKey: ['admin-orders', token],
    queryFn: () => api.adminOrders(token),
    enabled: Boolean(token),
  })
  const couponsQuery = useQuery({
    queryKey: ['admin-coupons', token],
    queryFn: () => api.adminCoupons(token),
    enabled: Boolean(token),
  })
  const settingsQuery = useQuery({
    queryKey: ['admin-settings', token],
    queryFn: () => api.adminSettings(token),
    enabled: Boolean(token),
  })

  const categories = categoriesQuery.data || []
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase()
    const items = productsQuery.data || []
    const matchingItems = !query ? items : items.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query) ||
        product.categoryName.toLowerCase().includes(query) ||
        (product.brand || '').toLowerCase().includes(query),
    )
    return [...matchingItems].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [productSearch, productsQuery.data])

  const productPageCount = Math.max(1, Math.ceil(filteredProducts.length / productsPerPage))
  const currentProductPage = Math.min(productPage, productPageCount)
  const paginatedProducts = filteredProducts.slice(
    (currentProductPage - 1) * productsPerPage,
    currentProductPage * productsPerPage,
  )
  const firstProductOnPage = filteredProducts.length === 0 ? 0 : (currentProductPage - 1) * productsPerPage + 1
  const lastProductOnPage = Math.min(currentProductPage * productsPerPage, filteredProducts.length)
  const pageProductIds = paginatedProducts.map((product) => product.id)
  const allPageProductsSelected = pageProductIds.length > 0 && pageProductIds.every((id) => selectedProductIds.includes(id))

  const settingsDraft = settingsForm || settingsQuery.data || defaultSettingsForm
  const categorySubcategoriesValue = (categoryForm.subcategories || []).join('\n')
  const editingCategory = categories.find((category) => category.id === categoryForm.id) || null

  const refreshProducts = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-products'] })
    queryClient.invalidateQueries({ queryKey: ['products'] })
    queryClient.invalidateQueries({ queryKey: ['product'] })
    queryClient.invalidateQueries({ queryKey: ['storefront'] })
  }

  const productMutation = useMutation({
    mutationFn: () => (form.id ? api.updateProduct(token, form.id, form) : api.saveProduct(token, form)),
    onSuccess: () => {
      refreshProducts()
      setForm(emptyProductForm())
      setUploadError('')
      setProductEditorOpen(false)
    },
  })

  const deleteProductMutation = useMutation({
    mutationFn: (id: string) => api.deleteProduct(token, id),
    onSuccess: () => {
      setProductListError('')
      refreshProducts()
    },
    onError: (error) => {
      setProductListError(error instanceof Error ? error.message : 'No se pudo eliminar el producto.')
    },
  })

  const bulkPriceMutation = useMutation({
    mutationFn: () => api.bulkUpdatePrices(token, { productIds: selectedProductIds, operation: bulkOperation, value: Number(bulkValue) }),
    onSuccess: () => { setSelectedProductIds([]); setBulkValue(''); setProductListError(''); refreshProducts() },
    onError: (error) => setProductListError(error instanceof Error ? error.message : 'No se pudieron actualizar los precios.'),
  })

  const categoryMutation = useMutation({
    mutationFn: () =>
      categoryForm.id
        ? api.updateCategory(token, categoryForm.id, categoryForm)
        : api.saveCategory(token, categoryForm),
    onSuccess: () => {
      setCategoryDeleteError('')
      queryClient.invalidateQueries({ queryKey: ['admin-categories'] })
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      setCategoryForm(emptyCategoryForm)
      setCategoryEditorOpen(false)
    },
  })

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) => api.deleteCategory(token, id),
    onSuccess: () => {
      setCategoryDeleteError('')
      queryClient.invalidateQueries({ queryKey: ['admin-categories'] })
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      if (categoryForm.id) {
        setCategoryForm(emptyCategoryForm)
      }
    },
    onError: (error) => {
      setCategoryDeleteError(error instanceof Error ? error.message : 'No se pudo eliminar la categoría.')
    },
  })

  const couponMutation = useMutation({
    mutationFn: () =>
      couponForm.id ? api.updateCoupon(token, couponForm.id, couponForm) : api.saveCoupon(token, couponForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-coupons'] })
      setCouponForm(emptyCouponForm)
      setCouponEditorOpen(false)
    },
  })

  const deleteCouponMutation = useMutation({
    mutationFn: (id: string) => api.deleteCoupon(token, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-coupons'] }),
  })

  const orderStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.updateOrderStatus(token, id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
  })

  const settingsMutation = useMutation({
    mutationFn: () => api.saveSettings(token, settingsDraft),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] })
      queryClient.invalidateQueries({ queryKey: ['store-settings'] })
    },
  })

  async function uploadImage(files: FileList | File[]) {
    setUploadingImage(true)
    setUploadError('')
    try {
      const selectedFiles = Array.from(files)
      if (selectedFiles.length === 0) return
      const signature = await api.signCloudinaryUpload(token, 'anahi-nails-diamond/products')
      const uploadedUrls: string[] = []

      for (const file of selectedFiles) {
        const data = new FormData()
        data.append('file', file)
        data.append('api_key', signature.apiKey)
        data.append('timestamp', String(signature.timestamp))
        data.append('signature', signature.signature)
        data.append('folder', signature.folder)

        const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, {
          method: 'POST',
          body: data,
        })
        const result = (await response.json()) as { secure_url?: string; error?: { message?: string } }
        if (!response.ok) {
          throw new Error(result.error?.message || `No se pudo subir ${file.name}.`)
        }
        if (!result.secure_url) {
          throw new Error(`Cloudinary no devolvió la URL para ${file.name}.`)
        }
        uploadedUrls.push(result.secure_url)
      }

      setForm((current) => ({
        ...current,
        imageUrls: [...new Set([...(current.imageUrls || []).filter(Boolean), ...uploadedUrls])],
      }))
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'No se pudo subir la imagen.')
    } finally {
      setUploadingImage(false)
    }
  }

  function openNewProduct() {
    setForm(emptyProductForm())
    setUploadError('')
    setProductEditorOpen(true)
  }

  function openEditProduct(product: Product) {
    setForm({
      ...product,
      imageUrls: product.imageUrls?.length ? product.imageUrls : [''],
      variants: product.variants || [],
    })
    setUploadError('')
    setProductEditorOpen(true)
  }

  function openDuplicateProduct(product: Product) {
    const baseSlug = slugify(product.slug || product.name || 'producto')
    setForm({
      ...product,
      id: undefined,
      sku: '',
      slug: `${baseSlug || 'producto'}-${Date.now().toString().slice(-6)}`,
      name: `${product.name} copia`,
      imageUrls: product.imageUrls?.length ? [...product.imageUrls] : [''],
      variants: (product.variants || []).map((variant, index) => ({
        ...variant,
        id: `copy-${Date.now()}-${index}`,
      })),
    })
    setUploadError('')
    setProductEditorOpen(true)
  }

  function openCategoryEditor(category: Category) {
    setCategoryForm(category)
    categoryMutation.reset()
    setCategoryEditorOpen(true)
  }

  function renderSidebar() {
    return (
      <aside className={cn(panelClass, 'flex h-full flex-col p-5')}>
        <div className="border-b border-[var(--color-border)] pb-5">
          <p className="text-xs uppercase tracking-[0.34em] text-[var(--color-muted)]">Administrador</p>
          <h1 className="mt-3 font-display text-2xl font-black tracking-[-0.04em] text-[var(--color-text)]">
            Anahi Nails Diamond
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-muted)]">
            Productos, stock, envíos y checkout en un solo lugar.
          </p>
        </div>

        <nav className="mt-6 grid gap-2">
          {adminTabs.map((tab) => {
            const Icon = tab.icon
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key)
                  setSidebarOpen(false)
                }}
                className={cn(
                  'flex items-center gap-3 rounded-[1.5rem] px-4 py-4 text-left transition',
                  activeTab === tab.key ? 'btn-primary' : 'bg-[var(--color-surface)] text-[var(--color-text)]',
                )}
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-card)]">
                  <Icon size={18} />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{tab.label}</span>
                  <span className={cn('block text-xs', activeTab === tab.key ? 'text-current/80' : 'text-[var(--color-muted)]')}>
                    {tab.description}
                  </span>
                </span>
              </button>
            )
          })}
        </nav>

        <div className="mt-auto pt-6">
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('admin-token')
              window.location.href = '/admin'
            }}
            className="w-full rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3 text-sm font-semibold text-[var(--color-text)]"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>
    )
  }

  if (!token) return <Navigate to="/admin" replace />

  return (
    <section className="bg-[var(--color-surface)] py-6 text-[var(--color-text)] sm:py-8">
      <ProductEditorModal
        open={productEditorOpen}
        form={form}
        categories={categories}
        uploadingImage={uploadingImage}
        onClose={() => {
          setProductEditorOpen(false)
          productMutation.reset()
          setUploadError('')
        }}
        onChange={(updater) => setForm((current) => updater(current))}
        onSubmit={() => productMutation.mutate()}
        onUpload={uploadImage}
        pending={productMutation.isPending}
      />
      {categoryEditorOpen ? <CategoryEditorModal form={categoryForm} pending={categoryMutation.isPending} onChange={setCategoryForm} onSubmit={() => categoryMutation.mutate()} onClose={() => setCategoryEditorOpen(false)} /> : null}
      {couponEditorOpen ? <CouponEditorModal form={couponForm} pending={couponMutation.isPending} onChange={setCouponForm} onSubmit={() => couponMutation.mutate()} onClose={() => setCouponEditorOpen(false)} /> : null}
      {selectedOrder ? <OrderEditorModal order={selectedOrder} onClose={() => setSelectedOrder(null)} onStatusChange={(status) => { setSelectedOrder((current) => current ? { ...current, status: status as Order['status'] } : null); orderStatusMutation.mutate({ id: selectedOrder.id, status }) }} /> : null}

      <div className="mx-auto max-w-[1800px] px-4 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="hidden lg:col-span-1 lg:block">
            <div className="sticky top-24 h-[calc(100vh-7rem)]">{renderSidebar()}</div>
          </div>

          {sidebarOpen ? (
            <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)}>
              <div className="h-full w-[86%] max-w-[320px] p-4" onClick={(event) => event.stopPropagation()}>
                {renderSidebar()}
              </div>
            </div>
          ) : null}

          <div className="min-w-0 lg:col-span-3">
            <div className={cn(panelClass, 'mb-6 p-5 sm:p-6')}>
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] lg:hidden"
                    aria-label="Abrir menú"
                  >
                    <Menu size={20} />
                  </button>
                  <div>
                    <p className="text-xs uppercase tracking-[0.32em] text-[var(--color-muted)]">Panel admin</p>
                    <h2 className="mt-2 font-display text-3xl font-black tracking-[-0.04em] text-[var(--color-text)]">
                      {adminTabs.find((item) => item.key === activeTab)?.label}
                    </h2>
                    <p className="mt-2 text-sm text-[var(--color-muted)]">
                      {adminTabs.find((item) => item.key === activeTab)?.description}
                    </p>
                  </div>
                </div>

                {activeTab === 'products' || activeTab === 'categories' || activeTab === 'coupons' ? (
                  <button type="button" onClick={() => {
                    if (activeTab === 'products') openNewProduct()
                    if (activeTab === 'categories') { setCategoryForm(emptyCategoryForm); setCategoryEditorOpen(true) }
                    if (activeTab === 'coupons') { setCouponForm(emptyCouponForm); setCouponEditorOpen(true) }
                  }} className="btn-primary rounded-full px-5 py-3 text-sm font-semibold">
                    {activeTab === 'products' ? 'Nuevo producto' : activeTab === 'categories' ? 'Nueva categoría' : 'Nuevo cupón'}
                  </button>
                ) : null}
              </div>
            </div>

            {activeTab === 'products' ? (
              <div className="grid gap-6">
                <div className={cn(panelClass, 'grid gap-3 p-4 xl:grid-cols-12 xl:items-center')}>
                  <input
                    value={productSearch}
                    onChange={(event) => {
                      setProductSearch(event.target.value)
                      setProductPage(1)
                    }}
                    placeholder="Buscar por nombre, SKU o categoría"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] outline-none xl:col-span-5"
                  />
                  <select
                    value={productsPerPage}
                    onChange={(event) => {
                      setProductsPerPage(Number(event.target.value))
                      setProductPage(1)
                    }}
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] outline-none xl:col-span-2"
                    aria-label="Productos por página"
                  >
                    <option value={25}>25 por página</option>
                    <option value={50}>50 por página</option>
                    <option value={100}>100 por página</option>
                  </select>
                  <div className="rounded-xl bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-muted)] xl:col-span-2">
                    <span className="block text-xs uppercase tracking-[0.12em]">Productos</span>
                    <span className="mt-1 block font-semibold text-[var(--color-text)]">{(productsQuery.data || []).length} cargados</span>
                  </div>
                  <div className="rounded-xl bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-muted)] xl:col-span-3">
                    <span className="block text-xs uppercase tracking-[0.12em]">Atención</span>
                    <span className="mt-1 block font-semibold text-amber-700">{(productsQuery.data || []).filter((item) => item.stock <= 4).length} con stock bajo</span>
                  </div>
                </div>

                {selectedProductIds.length > 0 ? (
                  <div className={cn(panelClass, 'flex flex-col gap-3 p-5 lg:flex-row lg:items-center')}>
                    <p className="text-sm font-semibold text-[var(--color-text)]">{selectedProductIds.length} producto(s) seleccionado(s)</p>
                    <select value={bulkOperation} onChange={(event) => setBulkOperation(event.target.value as typeof bulkOperation)} className={inputClass}>
                      <option value="set">Establecer precio</option><option value="increase_percent">Aumentar %</option><option value="decrease_percent">Disminuir %</option><option value="increase_fixed">Aumentar monto</option><option value="decrease_fixed">Disminuir monto</option>
                    </select>
                    <input type="number" min="0" value={bulkValue} onChange={(event) => setBulkValue(event.target.value)} placeholder="Valor" className={inputClass} />
                    <button type="button" disabled={!bulkValue || bulkPriceMutation.isPending} onClick={() => {
                      const labels = { set: 'establecer el precio', increase_percent: 'aumentar por porcentaje', decrease_percent: 'disminuir por porcentaje', increase_fixed: 'aumentar por monto', decrease_fixed: 'disminuir por monto' }
                      if (window.confirm(`Vas a ${labels[bulkOperation]} de ${selectedProductIds.length} producto(s). ¿Confirmás el cambio?`)) bulkPriceMutation.mutate()
                    }} className="btn-primary rounded-full px-5 py-3 text-sm font-semibold">{bulkPriceMutation.isPending ? 'Aplicando...' : 'Confirmar cambio'}</button>
                  </div>
                ) : null}

                {productMutation.isError ? (
                  <div className="rounded-[1.5rem] border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700">
                    {productMutation.error instanceof Error ? productMutation.error.message : 'No se pudo guardar el producto.'}
                  </div>
                ) : null}
                {uploadError ? (
                  <div className="rounded-[1.5rem] border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-medium text-amber-700">
                    {uploadError}
                  </div>
                ) : null}
                {productListError ? (
                  <div className="rounded-[1.5rem] border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700">
                    {productListError}
                  </div>
                ) : null}

                <div className={cn(panelClass, 'overflow-hidden')}>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] border-collapse text-left">
                      <thead className="bg-[var(--color-surface)] text-xs uppercase tracking-[0.14em] text-[var(--color-muted)]">
                        <tr>
                          <th className="w-12 px-5 py-4">
                            <input
                              type="checkbox"
                              checked={allPageProductsSelected}
                              onChange={(event) => setSelectedProductIds((current) => event.target.checked
                                ? Array.from(new Set([...current, ...pageProductIds]))
                                : current.filter((id) => !pageProductIds.includes(id)))}
                              className="h-4 w-4 accent-[var(--color-accent)]"
                              aria-label="Seleccionar productos de esta página"
                            />
                          </th>
                          <th className="px-3 py-4">Producto</th>
                          <th className="px-3 py-4">Categoría</th>
                          <th className="px-3 py-4">Precio</th>
                          <th className="px-3 py-4">Stock</th>
                          <th className="px-3 py-4">Estado</th>
                          <th className="px-5 py-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {paginatedProducts.map((product) => (
                            <tr key={product.id} className="hover:bg-[var(--color-surface)]/60">
                              <td className="px-5 py-4 align-top">
                                <input
                                  type="checkbox"
                                  checked={selectedProductIds.includes(product.id)}
                                  onChange={(event) => setSelectedProductIds((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))}
                                  className="h-4 w-4 accent-[var(--color-accent)]"
                                  aria-label={`Seleccionar ${product.name}`}
                                />
                              </td>
                              <td className="max-w-[280px] px-3 py-4 align-top">
                                <p className="truncate font-semibold text-[var(--color-text)]" title={product.name}>{product.name}</p>
                                <p className="mt-1 text-xs text-[var(--color-muted)]">{product.sku || 'Sin SKU'} · {brandConfigs[product.site].shortName}</p>
                              </td>
                              <td className="max-w-[180px] px-3 py-4 align-top text-sm text-[var(--color-muted)]">
                                <p className="truncate">{product.categoryName}</p>
                                {product.subcategory ? <p className="mt-1 truncate text-xs">{product.subcategory}</p> : null}
                              </td>
                              <td className="w-36 px-3 py-4 align-top text-sm font-semibold text-[var(--color-text)]">
                                <p>{formatCurrency(product.price)}</p>
                                {product.compareAtPrice ? <p className="mt-1 text-xs font-medium text-emerald-700">Promo: {formatCurrency(product.compareAtPrice)}</p> : <p className="mt-1 text-xs font-normal text-[var(--color-muted)]">Sin promoción</p>}
                              </td>
                              <td className="w-28 px-3 py-4 align-top">
                                <span className={cn('inline-flex min-w-10 justify-center rounded-full px-3 py-1 text-sm font-semibold', product.stock <= 4 ? 'bg-amber-100 text-amber-700' : 'bg-[var(--color-surface)] text-[var(--color-text)]')}>{product.stock}</span>
                              </td>
                              <td className="px-3 py-4 align-top">
                                <span className={cn('inline-flex rounded-full px-3 py-1 text-xs font-semibold', product.visible ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                                  {product.visible ? 'Visible' : 'Oculto'}
                                </span>
                                {product.stock <= 4 ? <p className="mt-2 text-xs font-medium text-amber-700">Stock bajo</p> : null}
                              </td>
                              <td className="px-5 py-4 align-top">
                                <div className="flex justify-end gap-2">
                                  <button type="button" onClick={() => openEditProduct(product)} className="rounded-full bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white">Editar</button>
                                  <button type="button" onClick={() => openDuplicateProduct(product)} className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] px-3 py-2 text-xs font-semibold text-[var(--color-text)]"><Copy size={13} />Duplicar</button>
                                  <button type="button" onClick={() => deleteProductMutation.mutate(product.id)} className="rounded-full border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-600">Eliminar</button>
                                </div>
                              </td>
                            </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {paginatedProducts.length === 0 ? <p className="px-5 py-12 text-center text-sm text-[var(--color-muted)]">No encontramos productos con esa búsqueda.</p> : null}
                  <div className="flex flex-col gap-3 border-t border-[var(--color-border)] px-5 py-4 text-sm text-[var(--color-muted)] sm:flex-row sm:items-center sm:justify-between">
                    <span>Mostrando {firstProductOnPage}–{lastProductOnPage} de {filteredProducts.length} productos</span>
                    <div className="flex items-center gap-2">
                      <button type="button" disabled={currentProductPage === 1} onClick={() => setProductPage((current) => Math.max(1, current - 1))} className="rounded-full border border-[var(--color-border)] px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-40">Anterior</button>
                      <span className="min-w-24 text-center">Página {currentProductPage} de {productPageCount}</span>
                      <button type="button" disabled={currentProductPage === productPageCount} onClick={() => setProductPage((current) => Math.min(productPageCount, current + 1))} className="rounded-full border border-[var(--color-border)] px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-40">Siguiente</button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {activeTab === 'categories' ? (
              <div className={cn(panelClass, 'overflow-hidden')}>
                <div className="border-b border-[var(--color-border)] px-5 py-4 text-sm text-[var(--color-muted)]">{categories.length} categorías organizando el catálogo</div>
                <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-[var(--color-surface)] text-xs uppercase tracking-[0.14em] text-[var(--color-muted)]"><tr><th className="px-5 py-4">Categoría</th><th className="px-4 py-4">Sitio</th><th className="px-4 py-4">Subcategorías</th><th className="px-5 py-4 text-right">Acciones</th></tr></thead><tbody className="divide-y divide-[var(--color-border)]">{categories.map((category) => <tr key={category.id} className="hover:bg-[var(--color-surface)]/60"><td className="px-5 py-4"><p className="font-semibold text-[var(--color-text)]">{category.name}</p><p className="mt-1 max-w-md truncate text-xs text-[var(--color-muted)]">{category.description || 'Sin descripción'}</p></td><td className="px-4 py-4 text-sm">{brandConfigs[category.site].shortName}</td><td className="px-4 py-4"><div className="flex max-w-sm flex-wrap gap-1">{category.subcategories.length ? category.subcategories.map((item) => <span key={item} className="rounded-full bg-[var(--color-surface)] px-2 py-1 text-xs">{item}</span>) : <span className="text-sm text-[var(--color-muted)]">Sin subcategorías</span>}</div></td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => openCategoryEditor(category)} className="rounded-full bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white">Editar</button><button type="button" onClick={() => deleteCategoryMutation.mutate(category.id)} className="rounded-full border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-600">Eliminar</button></div></td></tr>)}</tbody></table></div>
                {categoryDeleteError ? <p className="border-t border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-700">{categoryDeleteError}</p> : null}
              </div>
            ) : null}

            {activeTab === 'orders' ? (
              <div className={cn(panelClass, 'overflow-hidden')}><div className="border-b border-[var(--color-border)] px-5 py-4 text-sm text-[var(--color-muted)]">{ordersQuery.data?.length || 0} pedidos recibidos</div><div className="overflow-x-auto"><table className="w-full min-w-[960px] text-left"><thead className="bg-[var(--color-surface)] text-xs uppercase tracking-[0.14em] text-[var(--color-muted)]"><tr><th className="px-5 py-4">Pedido</th><th className="px-4 py-4">Cliente y pago</th><th className="px-4 py-4">Productos</th><th className="px-4 py-4">Envío</th><th className="px-4 py-4">Total</th><th className="px-4 py-4">Estado</th><th className="px-5 py-4 text-right">Acciones</th></tr></thead><tbody className="divide-y divide-[var(--color-border)]">{ordersQuery.data?.map((order) => <tr key={order.id} className="hover:bg-[var(--color-surface)]/60"><td className="px-5 py-4"><p className="font-semibold">{order.orderNumber}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{order.createdAt ? new Date(order.createdAt).toLocaleDateString('es-AR') : ''}</p></td><td className="px-4 py-4"><p className="font-medium">{order.customerName}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{order.email}</p><p className="mt-1 text-xs font-semibold text-[var(--color-primary)]">{paymentMethodLabels[order.paymentMethod] || order.paymentMethod}</p></td><td className="px-4 py-4"><OrderLineItems order={order} compact/></td><td className="px-4 py-4 text-sm">{order.shippingLabel || 'Envío'}<p className="mt-1 text-xs text-[var(--color-muted)]">{order.shippingCost ? formatCurrency(order.shippingCost) : 'Gratis'}</p></td><td className="px-4 py-4 font-semibold">{formatCurrency(order.total)}</td><td className="px-4 py-4"><span className="rounded-full bg-[var(--color-surface)] px-3 py-1 text-xs font-semibold">{orderStatusLabels[order.status] || order.status}</span></td><td className="px-5 py-4 text-right"><button type="button" onClick={() => setSelectedOrder(order)} className="rounded-full bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white">Ver pedido</button></td></tr>)}</tbody></table></div></div>
            ) : null}

            {activeTab === 'coupons' ? (
              <div className={cn(panelClass, 'overflow-hidden')}><div className="border-b border-[var(--color-border)] px-5 py-4 text-sm text-[var(--color-muted)]">{couponsQuery.data?.length || 0} cupones configurados</div><div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left"><thead className="bg-[var(--color-surface)] text-xs uppercase tracking-[0.14em] text-[var(--color-muted)]"><tr><th className="px-5 py-4">Código</th><th className="px-4 py-4">Beneficio</th><th className="px-4 py-4">Usos</th><th className="px-4 py-4">Estado</th><th className="px-5 py-4 text-right">Acciones</th></tr></thead><tbody className="divide-y divide-[var(--color-border)]">{couponsQuery.data?.map((coupon) => <tr key={coupon.id} className="hover:bg-[var(--color-surface)]/60"><td className="px-5 py-4"><p className="font-semibold">{coupon.code}</p><p className="mt-1 max-w-xs truncate text-xs text-[var(--color-muted)]">{coupon.description || 'Sin descripción'}</p></td><td className="px-4 py-4 text-sm font-semibold">{coupon.type === 'percentage' ? `${coupon.value}%` : formatCurrency(coupon.value)}{coupon.minSubtotal ? <p className="mt-1 text-xs font-normal text-[var(--color-muted)]">Mínimo: {formatCurrency(coupon.minSubtotal)}</p> : null}</td><td className="px-4 py-4 text-sm">{coupon.usageCount}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : ' / sin límite'}</td><td className="px-4 py-4"><span className={cn('rounded-full px-3 py-1 text-xs font-semibold', coupon.active ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--color-surface)] text-[var(--color-muted)]')}>{coupon.active ? 'Activo' : 'Inactivo'}</span></td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => { setCouponForm({ ...coupon, startsAt: toLocalDateTime(coupon.startsAt), endsAt: toLocalDateTime(coupon.endsAt) }); setCouponEditorOpen(true) }} className="rounded-full bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white">Editar</button><button type="button" onClick={() => deleteCouponMutation.mutate(coupon.id)} className="rounded-full border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-600">Eliminar</button></div></td></tr>)}</tbody></table></div></div>
            ) : null}

            {showLegacyPanels && activeTab === 'categories' ? (
              <div className="grid gap-6 xl:grid-cols-[360px,minmax(0,1fr)]">
                <form
                  ref={categoryEditorRef}
                  className={cn(panelClass, 'p-6')}
                  onSubmit={(event) => {
                    event.preventDefault()
                    categoryMutation.mutate()
                  }}
                >
                  <div className="rounded-[1.75rem] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--color-accent)]">
                          {editingCategory ? 'Modo edición' : 'Nueva categoría'}
                        </p>
                        <h3 className="mt-2 font-display text-2xl font-bold text-[var(--color-text)]">
                          {editingCategory ? editingCategory.name : 'Crear categoría'}
                        </h3>
                        <p className="mt-2 text-sm leading-6 text-[var(--color-muted)]">
                          Separá claramente la categoría principal, el sitio y sus subcategorías para mantener el catálogo ordenado.
                        </p>
                      </div>
                      <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-card)] px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-muted)]">
                        {brandConfigs[categoryForm.site || 'anahinails'].shortName}
                      </span>
                    </div>

                    {editingCategory ? (
                      <div className="mt-4 rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-surface-card)] px-4 py-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-muted)]">Categoría seleccionada</p>
                        <p className="mt-2 text-lg font-semibold text-[var(--color-text)]">{editingCategory.name}</p>
                        <p className="mt-1 text-sm text-[var(--color-muted)]">
                          {editingCategory.subcategories.length > 0
                            ? `${editingCategory.subcategories.length} subcategorías configuradas`
                            : 'Todavía no tiene subcategorías cargadas.'}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-5 grid gap-4">
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Nombre de la categoría</span>
                      <input
                        value={categoryForm.name || ''}
                        onChange={(event) =>
                          setCategoryForm((current) => ({
                            ...current,
                            name: event.target.value,
                            slug: slugify(event.target.value),
                          }))
                        }
                        placeholder="Ej: Esmaltes, Herramientas"
                        className={inputClass}
                      />
                    </label>
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Slug</span>
                      <input
                        value={categoryForm.slug || ''}
                        onChange={(event) => setCategoryForm((current) => ({ ...current, slug: event.target.value }))}
                        placeholder="esmaltes"
                        className={inputClass}
                      />
                    </label>
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Descripción</span>
                      <textarea
                        value={categoryForm.description || ''}
                        onChange={(event) => setCategoryForm((current) => ({ ...current, description: event.target.value }))}
                        placeholder="Resumen breve para identificar rápidamente la categoría."
                        className={cn(inputClass, 'min-h-28')}
                      />
                    </label>
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Sitio</span>
                      <select
                        value={categoryForm.site || 'anahinails'}
                        onChange={(event) => setCategoryForm((current) => ({ ...current, site: event.target.value as StoreSite }))}
                        className={inputClass}
                      >
                        {storeSites.map((site) => (
                          <option key={site} value={site}>
                            {brandConfigs[site].name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Imagen de categoría</span>
                      <input
                        value={categoryForm.imageUrl || ''}
                        onChange={(event) => setCategoryForm((current) => ({ ...current, imageUrl: event.target.value }))}
                        placeholder="https://..."
                        className={inputClass}
                      />
                    </label>
                    <label>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="block text-sm font-medium text-[var(--color-muted)]">Subcategorías</span>
                        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-muted)]">
                          {categoryForm.subcategories?.length || 0} cargadas
                        </span>
                      </div>
                      <textarea
                        value={categorySubcategoriesValue}
                        onChange={(event) =>
                          setCategoryForm((current) => ({
                            ...current,
                            subcategories: parseSubcategories(event.target.value),
                          }))
                        }
                        placeholder="Una por línea o separadas por coma"
                        className={cn(inputClass, 'min-h-32')}
                      />
                    </label>
                    <div className="rounded-[1.5rem] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-muted)]">Vista rápida</p>
                      {categoryForm.subcategories?.length ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {categoryForm.subcategories.map((subcategory) => (
                            <span
                              key={subcategory}
                              className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-card)] px-3 py-2 text-xs font-semibold text-[var(--color-text)]"
                            >
                              {subcategory}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 text-sm text-[var(--color-muted)]">Las subcategorías que cargues se van a ver acá como referencia visual.</p>
                      )}
                    </div>
                    {categoryMutation.isError ? (
                      <div className="rounded-[1.5rem] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                        {categoryMutation.error instanceof Error ? categoryMutation.error.message : 'No se pudo guardar la categoría.'}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-3">
                      <button className="btn-primary rounded-full px-5 py-4 text-sm font-semibold">
                        {categoryMutation.isPending
                          ? 'Guardando...'
                          : categoryForm.id
                            ? 'Guardar cambios'
                            : 'Guardar categoría'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryForm(emptyCategoryForm)
                          categoryMutation.reset()
                        }}
                        className={outlineButtonClass}
                      >
                        {categoryForm.id ? 'Cancelar edición' : 'Nueva categoría'}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="grid gap-4">
                  <div className={cn(panelClass, 'p-5')}>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--color-accent)]">Estructura del catálogo</p>
                        <h3 className="mt-2 text-xl font-semibold text-[var(--color-text)]">Categorías y subcategorías</h3>
                        <p className="mt-2 text-sm text-[var(--color-muted)]">
                          Tocá una categoría para editar su información visual y la lista de subcategorías.
                        </p>
                      </div>
                      <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold text-[var(--color-text)]">
                        {categories.length} categorías
                      </span>
                    </div>
                    {categoryDeleteError ? (
                      <div className="mt-4 rounded-[1.25rem] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                        {categoryDeleteError}
                      </div>
                    ) : null}
                  </div>
                  {categories.map((category) => (
                    <article
                      key={category.id}
                      className={cn(
                        panelClass,
                        'flex flex-col gap-4 p-5 transition sm:p-6',
                        editingCategory?.id === category.id
                          ? 'border-[var(--color-accent)] shadow-[0_22px_45px_rgba(17,24,39,0.14)]'
                          : 'hover:border-[var(--color-accent)]/40',
                      )}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-semibold text-[var(--color-text)]">{category.name}</h3>
                            <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--color-muted)]">
                              {brandConfigs[category.site].shortName}
                            </span>
                            {editingCategory?.id === category.id ? (
                              <span className="rounded-full bg-[var(--color-accent)] px-3 py-1 text-xs font-semibold text-white">
                                Editando ahora
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-2 text-sm leading-6 text-[var(--color-muted)]">
                            {category.description || 'Sin descripción cargada.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => openCategoryEditor(category)}
                            className={outlineButtonClass}
                          >
                            {editingCategory?.id === category.id ? 'Seguir editando' : 'Editar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCategoryMutation.mutate(category.id)}
                            className="rounded-full border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-600"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>

                      <div className="rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-muted)]">Subcategorías</p>
                          <span className="text-sm font-semibold text-[var(--color-text)]">{category.subcategories.length}</span>
                        </div>
                        {category.subcategories.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {category.subcategories.map((subcategory) => (
                              <span
                                key={`${category.id}-${subcategory}`}
                                className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-card)] px-3 py-2 text-xs font-semibold text-[var(--color-text)]"
                              >
                                {subcategory}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-3 text-sm text-[var(--color-muted)]">No hay subcategorías definidas todavía.</p>
                        )}
                      </div>

                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => openCategoryEditor(category)}
                          className={outlineButtonClass}
                        >
                          Editar estructura
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            {showLegacyPanels && activeTab === 'orders' ? (
              <div className="grid gap-4">
                {ordersQuery.data?.map((order) => (
                  <article key={order.id} className={cn(panelClass, 'p-6')}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-[0.24em] text-[var(--color-muted)]">{order.orderNumber}</p>
                        <h3 className="mt-2 text-lg font-semibold text-[var(--color-text)]">{order.customerName}</h3>
                        <p className="text-sm text-[var(--color-muted)]">{order.email} · {order.phone}</p><p className="mt-1 text-sm font-medium text-[var(--color-primary)]">{paymentMethodLabels[order.paymentMethod] || order.paymentMethod} · {orderStatusLabels[order.status] || order.status}</p>
                        <p className="mt-2 text-sm text-[var(--color-muted)]">
                          {order.shippingLabel || 'Envío'} · {order.shippingCost ? formatCurrency(order.shippingCost) : 'Gratis'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <select
                          value={order.status}
                          onChange={(event) => orderStatusMutation.mutate({ id: order.id, status: event.target.value })}
                          className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--color-text)]"
                        >
                          {['pending', 'pending_payment_confirmation', 'paid', 'packing', 'shipped', 'cancelled'].map((status) => (
                            <option key={status} value={status}>
                              {orderStatusLabels[status] || status}
                            </option>
                          ))}
                        </select>
                        <span className="text-sm font-semibold text-[var(--color-text)]">{formatCurrency(order.total)}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : null}

            {showLegacyPanels && activeTab === 'coupons' ? (
              <div className="grid gap-6 2xl:grid-cols-[420px,minmax(0,1fr)]">
                <form
                  className={cn(panelClass, 'p-6')}
                  onSubmit={(event) => {
                    event.preventDefault()
                    setCouponForm((current) => ({ ...current, code: normalizeCouponCode(current.code || '') }))
                    couponMutation.mutate()
                  }}
                >
                  <h3 className="font-display text-2xl font-bold text-[var(--color-text)]">
                    {couponForm.id ? 'Editar cupón' : 'Nuevo cupón'}
                  </h3>
                  <div className="mt-5 grid gap-4">
                    <input
                      value={couponForm.code || ''}
                      onChange={(event) => setCouponForm((current) => ({ ...current, code: normalizeCouponCode(event.target.value) }))}
                      placeholder="Código"
                      className={cn(inputClass, 'uppercase')}
                    />
                    <input
                      value={couponForm.description || ''}
                      onChange={(event) => setCouponForm((current) => ({ ...current, description: event.target.value }))}
                      placeholder="Descripción"
                      className={inputClass}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <select
                        value={couponForm.type || 'percentage'}
                        onChange={(event) => setCouponForm((current) => ({ ...current, type: event.target.value as DiscountCoupon['type'] }))}
                        className={inputClass}
                      >
                        <option value="percentage">Porcentaje</option>
                        <option value="fixed">Monto fijo</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        value={couponForm.value || 0}
                        onChange={(event) => setCouponForm((current) => ({ ...current, value: Number(event.target.value) }))}
                        placeholder="Valor"
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <input
                        type="number"
                        min="0"
                        value={couponForm.minSubtotal ?? ''}
                        onChange={(event) =>
                          setCouponForm((current) => ({
                            ...current,
                            minSubtotal: event.target.value ? Number(event.target.value) : null,
                          }))
                        }
                        placeholder="Compra mínima"
                        className={inputClass}
                      />
                      <input
                        type="number"
                        min="0"
                        value={couponForm.usageLimit ?? ''}
                        onChange={(event) =>
                          setCouponForm((current) => ({
                            ...current,
                            usageLimit: event.target.value ? Number(event.target.value) : null,
                          }))
                        }
                        placeholder="Límite de usos"
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <input
                        type="datetime-local"
                        value={couponForm.startsAt || ''}
                        onChange={(event) => setCouponForm((current) => ({ ...current, startsAt: event.target.value }))}
                        className={inputClass}
                      />
                      <input
                        type="datetime-local"
                        value={couponForm.endsAt || ''}
                        onChange={(event) => setCouponForm((current) => ({ ...current, endsAt: event.target.value }))}
                        className={inputClass}
                      />
                    </div>
                    <label className="flex items-center gap-3 rounded-2xl bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-text)]">
                      <input
                        type="checkbox"
                        checked={Boolean(couponForm.active)}
                        onChange={(event) => setCouponForm((current) => ({ ...current, active: event.target.checked }))}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      Cupón activo
                    </label>
                    <button className="btn-primary rounded-full px-5 py-4 text-sm font-semibold">
                      {couponMutation.isPending ? 'Guardando...' : 'Guardar cupón'}
                    </button>
                  </div>
                </form>

                <div className="grid gap-4">
                  {couponsQuery.data?.map((coupon) => (
                    <article key={coupon.id} className={cn(panelClass, 'p-5')}>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex items-center gap-3">
                            <h3 className="text-lg font-semibold text-[var(--color-text)]">{coupon.code}</h3>
                            <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', coupon.active ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--color-surface)] text-[var(--color-muted)]')}>
                              {coupon.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-[var(--color-muted)]">{coupon.description || 'Sin descripción.'}</p>
                        </div>
                        <div className="flex gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setCouponForm({
                                ...coupon,
                                startsAt: toLocalDateTime(coupon.startsAt),
                                endsAt: toLocalDateTime(coupon.endsAt),
                              })
                            }
                            className={outlineButtonClass}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCouponMutation.mutate(coupon.id)}
                            className="rounded-full border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-600"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            {activeTab === 'settings' ? (
              <form
                className={cn(panelClass, 'max-w-4xl p-6')}
                onSubmit={(event) => {
                  event.preventDefault()
                  settingsMutation.mutate()
                }}
              >
                <h3 className="font-display text-2xl font-bold text-[var(--color-text)]">Envíos y checkout</h3>
                <p className="mt-2 text-sm text-[var(--color-muted)]">
                  Configurá envío a sucursal y envío gratis desde un monto mínimo.
                </p>

                <div className="mt-6 grid gap-4">
                  <label>
                    <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Cuotas sin interés</span>
                    <input
                      type="number"
                      min="1"
                      max="24"
                      value={settingsDraft.installmentsCount}
                      onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), installmentsCount: Math.max(1, Number(event.target.value) || 1) }))}
                      className={inputClass}
                    />
                    <span className="mt-2 block text-xs text-[var(--color-muted)]">Se mostrará “Mismo precio en X cuotas sin interés” en los productos.</span>
                  </label>
                  <div className="grid gap-4 md:grid-cols-2">
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Nombre del envío a domicilio</span>
                      <input
                        value={settingsDraft.standardShippingLabel}
                        onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), standardShippingLabel: event.target.value }))}
                        className={inputClass}
                      />
                    </label>
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Costo envío a domicilio</span>
                      <input
                        type="number"
                        min="0"
                        value={settingsDraft.standardShippingCost}
                        onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), standardShippingCost: Number(event.target.value) }))}
                        className={inputClass}
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-3 rounded-2xl bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-text)]">
                    <input
                      type="checkbox"
                      checked={settingsDraft.branchShippingEnabled}
                      onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), branchShippingEnabled: event.target.checked }))}
                      className="h-4 w-4 accent-[var(--color-accent)]"
                    />
                    Habilitar envío a sucursal
                  </label>

                  <div className="grid gap-4 md:grid-cols-2">
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Nombre del envío a sucursal</span>
                      <input
                        value={settingsDraft.branchShippingLabel}
                        onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), branchShippingLabel: event.target.value }))}
                        className={inputClass}
                      />
                    </label>
                    <label>
                      <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Costo envío a sucursal</span>
                      <input
                        type="number"
                        min="0"
                        value={settingsDraft.branchShippingCost}
                        onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), branchShippingCost: Number(event.target.value) }))}
                        className={inputClass}
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-3 rounded-2xl bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-text)]">
                    <input
                      type="checkbox"
                      checked={settingsDraft.freeShippingEnabled}
                      onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), freeShippingEnabled: event.target.checked }))}
                      className="h-4 w-4 accent-[var(--color-accent)]"
                    />
                    Habilitar envío gratis por monto mínimo
                  </label>

                  <label>
                    <span className="mb-2 block text-sm font-medium text-[var(--color-muted)]">Monto mínimo para envío gratis</span>
                    <input
                      type="number"
                      min="0"
                      value={settingsDraft.freeShippingThreshold}
                      onChange={(event) => setSettingsForm((current) => ({ ...(current || settingsDraft), freeShippingThreshold: Number(event.target.value) }))}
                      className={inputClass}
                    />
                  </label>
                </div>

                <div className="mt-6 flex items-center justify-between gap-4 rounded-[1.5rem] bg-[var(--color-surface)] px-4 py-4 text-sm text-[var(--color-muted)]">
                  <span>En checkout se mostrará gratis desde {formatCurrency(settingsDraft.freeShippingThreshold)}.</span>
                  <button className="btn-primary rounded-full px-5 py-3 text-sm font-semibold">
                    {settingsMutation.isPending ? 'Guardando...' : 'Guardar configuración'}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

import { useEffect, useState } from 'react'
import Modal from './Modal'
import { cn, fromMonthInputValue, toMonthInputValue, normalizeSearchText } from '@/lib/utils'
import { Package, Check } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { getProducts } from '@/api/products'
import type { Product } from '@/types/api'

interface AddReceiptLineModalProps {
  open: boolean
  onClose: () => void
  products: Product[]
  firstWarehouseId?: number
  onAdd: (items: Array<{ product: Product; quantity: number; expiryDate: string; kg_per_bag?: number }>) => void
}

interface SelectedProduct {
  product: Product
  quantity: number
  kgPerBag: number | ''
}

export default function AddReceiptLineModal({
  open,
  onClose,
  products,
  firstWarehouseId,
  onAdd,
}: AddReceiptLineModalProps) {
  const [search, setSearch] = useState('')
  const [selectedProducts, setSelectedProducts] = useState<Map<number, SelectedProduct>>(new Map())
  const [expiryDate, setExpiryDate] = useState('')

  useEffect(() => {
    if (!open) return
    setSearch('')
    setSelectedProducts(new Map())
    const oneYear = new Date()
    oneYear.setFullYear(oneYear.getFullYear() + 1)
    setExpiryDate(oneYear.toISOString().slice(0, 10))
  }, [open])

  const { data: searchResultsData, isLoading: isSearching } = useQuery({
    queryKey: ['products', 'search', search],
    queryFn: () => getProducts({ search: normalizeSearchText(search), limit: 50 }),
    enabled: search.trim().length > 0,
    staleTime: 30000,
  })
  const searchResults = searchResultsData?.data ?? []

  const filtered = search.trim().length > 0 ? searchResults : products

  const toggleProduct = (product: Product) => {
    setSelectedProducts((prev) => {
      const next = new Map(prev)
      if (next.has(product.id)) {
        next.delete(product.id)
      } else {
        next.set(product.id, {
          product,
          quantity: 1,
          kgPerBag: product.unit_type === 'bulk' ? ((product.bag_weight_kg as number) || '') : '',
        })
      }
      return next
    })
  }

  const updateQuantity = (productId: number, quantity: number) => {
    setSelectedProducts((prev) => {
      const next = new Map(prev)
      const entry = next.get(productId)
      if (entry) {
        next.set(productId, { ...entry, quantity: Math.max(0, quantity) })
      }
      return next
    })
  }

  const updateKgPerBag = (productId: number, kgPerBag: number | '') => {
    setSelectedProducts((prev) => {
      const next = new Map(prev)
      const entry = next.get(productId)
      if (entry) {
        next.set(productId, { ...entry, kgPerBag })
      }
      return next
    })
  }

  const handleAdd = () => {
    if (!expiryDate || selectedProducts.size === 0) return
    const itemsToAdd: Array<{ product: Product; quantity: number; expiryDate: string; kg_per_bag?: number }> = []
    for (const [, entry] of selectedProducts) {
      const q = Math.max(0, Number(entry.quantity))
      if (!Number.isFinite(q) || q <= 0) continue
      let kg: number | undefined = undefined
      if (entry.product.unit_type === 'bulk') {
        const kgb = Number(entry.kgPerBag)
        if (!Number.isFinite(kgb) || kgb <= 0) continue
        kg = kgb
      }
      itemsToAdd.push({ product: entry.product, quantity: q, expiryDate, kg_per_bag: kg })
    }
    if (itemsToAdd.length > 0) {
      onAdd(itemsToAdd)
    }
    onClose()
  }

  const selectedCount = selectedProducts.size

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="إضافة أصناف من المخزون"
      className="sm:max-w-2xl"
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-gray-400">
          اختر منتجاً أو أكثر من القائمة، حدد الكمية وتاريخ الصلاحية، ثم أضفهم إلى الجدول.
        </p>

        <div>
          <label className="block text-sm font-medium mb-1">بحث</label>
          <input
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="اسم المنتج..."
            className={cn(
              'w-full rounded-lg border border-gray-300 bg-white py-2 ps-4 pe-3 text-sm dark:border-gray-600 dark:bg-gray-800',
              'focus:ring-2 focus:ring-primary-500'
            )}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">تاريخ الصلاحية</label>
            <input
              type="month"
              value={toMonthInputValue(expiryDate)}
              onChange={(e) => setExpiryDate(fromMonthInputValue(e.target.value) ?? '')}
              required
              className={cn(
                'w-full px-3 py-2 rounded-lg border bg-white dark:bg-gray-800 text-sm',
                !expiryDate
                  ? 'border-red-400 dark:border-red-600'
                  : 'border-gray-300 dark:border-gray-600',
                'focus:ring-2 focus:ring-primary-500'
              )}
            />
          </div>
          {selectedCount > 0 && (
            <div className="flex items-end pb-1">
              <span className="text-sm font-medium text-primary-600 dark:text-primary-400">
                {selectedCount} منتج محدد
              </span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">المنتجات</label>
          <div className="rounded-lg border border-gray-200 dark:border-gray-600 max-h-64 overflow-y-auto">
            {isSearching ? (
              <p className="p-4 text-sm text-gray-500 dark:text-gray-400 text-center italic animate-pulse">جاري البحث...</p>
            ) : filtered.length === 0 ? (
              <p className="p-4 text-sm text-gray-500 dark:text-gray-400 text-center">لا توجد نتائج</p>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {filtered.map((p) => {
                  const isSelected = selectedProducts.has(p.id)
                  const entry = selectedProducts.get(p.id)
                  return (
                    <li key={p.id}>
                      <div
                        className={cn(
                          'w-full flex items-center gap-3 text-right px-3 py-2.5 text-sm transition-colors',
                          isSelected
                            ? 'bg-primary-50 dark:bg-primary-900/30'
                            : ''
                        )}
                      >
                        {/* Checkbox area */}
                        <button
                          type="button"
                          onClick={() => toggleProduct(p)}
                          className={cn(
                            'flex-shrink-0 h-5 w-5 rounded border-2 flex items-center justify-center transition-all',
                            isSelected
                              ? 'bg-primary-600 border-primary-600 text-white'
                              : 'border-gray-300 dark:border-gray-500 hover:border-primary-400'
                          )}
                        >
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </button>

                        {/* Product image */}
                        {p.image_url ? (
                          <img src={p.image_url} alt="" className="h-10 w-10 rounded-lg object-cover border border-gray-200 dark:border-gray-600 shadow-sm flex-shrink-0" />
                        ) : (
                          <div className="h-10 w-10 flex items-center justify-center rounded-lg border border-dashed border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 text-gray-400 flex-shrink-0">
                            <Package className="h-5 w-5" />
                          </div>
                        )}

                        {/* Product info — clicking name toggles selection */}
                        <button
                          type="button"
                          onClick={() => toggleProduct(p)}
                          className="flex-1 text-right cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className={cn(isSelected && 'font-medium text-primary-900 dark:text-primary-100')}>{p.name}</span>
                            <span className="text-xs text-gray-400 font-mono">#{p.id}</span>
                          </div>
                          {p.unit_type === 'bulk' && (
                            <span className="text-[10px] text-primary-600 bg-primary-100 dark:bg-primary-900/40 dark:text-primary-300 px-1 py-0.5 rounded">منتج بالوزن (شكاير)</span>
                          )}
                        </button>

                        {/* Inline quantity input when selected */}
                        {isSelected && entry && (
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <input
                              type="number"
                              min={p.unit_type === 'bulk' ? 1 : 0.01}
                              step={p.unit_type === 'bulk' ? '1' : 'any'}
                              value={entry.quantity === 0 ? '' : entry.quantity}
                              onChange={(e) => updateQuantity(p.id, Number(e.target.value) || 0)}
                              onClick={(e) => e.stopPropagation()}
                              className="w-16 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm text-center"
                              placeholder="الكمية"
                            />
                            {p.unit_type === 'bulk' && (
                              <input
                                type="number"
                                min={0.01}
                                step="any"
                                value={entry.kgPerBag}
                                onChange={(e) => updateKgPerBag(p.id, e.target.value === '' ? '' : Number(e.target.value))}
                                onClick={(e) => e.stopPropagation()}
                                placeholder={`${p.bag_weight_kg || '?'} كجم`}
                                className="w-20 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm text-center"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {firstWarehouseId != null && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            بشكل افتراضي تُوضع الكمية كاملة في أول مخزن؛ يمكنك تعديل التوزيع في الجدول قبل الحفظ.
          </p>
        )}

        <div className="flex flex-wrap gap-2 justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 font-medium hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={selectedProducts.size === 0 || !expiryDate}
            onClick={handleAdd}
            className={cn(
              'px-4 py-2 rounded-lg font-medium text-white',
              'bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed'
            )}
          >
            {selectedCount > 1
              ? `إضافة ${selectedCount} أصناف للجدول`
              : 'إضافة للجدول'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

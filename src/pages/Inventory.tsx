import { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { Plus, Package, Search, ArrowLeft, Pencil, Trash2, ChevronDown, ChevronRight, ChevronLeft, FileText, X } from 'lucide-react'
import { getProducts, createProduct, updateProduct, deleteProduct, getProductBatches } from '@/api/products'
import { ApiError } from '@/api/client'
import type { Product } from '@/types/api'
import { getWarehouses } from '@/api/warehouses'
import { getCategoryOptions, createCategory } from '@/api/categories'
import { cn, formatCurrency, formatNumber, normalizeSearchText, formatExpiryMonth } from '@/lib/utils'
import AddProductModal from '@/components/AddProductModal'
import AddCategoryModal from '@/components/AddCategoryModal'
import Modal from '@/components/Modal'
import ContextMenu from '@/components/ContextMenu'
import SetProductStockModal from '@/components/SetProductStockModal'
import EditProductModal from '@/components/EditProductModal'
import FeedbackBanner from '@/components/FeedbackBanner'
import SuccessOverlay from '@/components/SuccessOverlay'
import { useAuthStore } from '@/stores/auth'
import { canManageProductBatches, canViewFinancials } from '@/lib/roles'

/** Exactly one list filter at a time; `low_stock` may come from `?lowStock=1`. */
type InventoryListFilter = 'all' | 'low_stock' | 'unpriced' | 'expiring' | 'expired' | 'out_of_stock'

export default function Inventory() {
  const navigate = useNavigate()
  const role = useAuthStore((s) => s.user?.role)
  const showFinancials = canViewFinancials(role)
  const canEditBatches = canManageProductBatches(role)
  const isSuperAdmin = role === 'super_admin'
  const [search, setSearch] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [inventoryCelebrate, setInventoryCelebrate] = useState<{ title: string; subtitle?: string } | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; product: any } | null>(null)
  const [archiveConfirmProduct, setArchiveConfirmProduct] = useState<Product | null>(null)
  const [editProduct, setEditProduct] = useState<Product | null>(null)
  const [warehouseId, setWarehouseId] = useState<number>()

  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [searchParams, setSearchParams] = useSearchParams()
  const [lowStockMode, setLowStockMode] = useState(() => searchParams.get('lowStock') === '1')
  const listFilter = useMemo((): InventoryListFilter => {
    if (searchParams.get('expired') === '1') return 'expired'
    if (searchParams.get('expiring') === '1') return 'expiring'
    if (searchParams.get('unpriced') === '1') return 'unpriced'
    if (searchParams.get('out_of_stock') === '1') return 'out_of_stock'
    if (searchParams.get('lowStock') === '1' || lowStockMode) return 'low_stock'
    return 'all'
  }, [searchParams, lowStockMode])

  const productIdsParam = searchParams.get('ids')
  const clearIdsFilter = useCallback(() => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        p.delete('ids')
        return p
      },
      { replace: true }
    )
  }, [setSearchParams])

  const applyListFilter = useCallback(
    (next: InventoryListFilter) => {
      if (next === 'low_stock') {
        setLowStockMode(true)
        setSearchParams(
          (prev) => {
            const p = new URLSearchParams(prev)
            p.set('lowStock', '1')
            p.delete('unpriced')
            p.delete('expiring')
            p.delete('expired')
            p.delete('out_of_stock')
            return p
          },
          { replace: true }
        )
        return
      }
      setLowStockMode(false)
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev)
          p.delete('lowStock')
          if (next === 'unpriced') {
            p.set('unpriced', '1')
            p.delete('expiring')
            p.delete('expired')
            p.delete('out_of_stock')
          } else if (next === 'expiring') {
            p.set('expiring', '1')
            p.delete('unpriced')
            p.delete('expired')
            p.delete('out_of_stock')
          } else if (next === 'expired') {
            p.set('expired', '1')
            p.delete('unpriced')
            p.delete('expiring')
            p.delete('out_of_stock')
          } else if (next === 'out_of_stock') {
            p.set('out_of_stock', '1')
            p.delete('unpriced')
            p.delete('expiring')
            p.delete('expired')
          } else {
            p.delete('unpriced')
            p.delete('expiring')
            p.delete('expired')
            p.delete('out_of_stock')
          }
          return p
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )
  useEffect(() => {
    if (
      searchParams.get('expiring') === '1' ||
      searchParams.get('unpriced') === '1' ||
      searchParams.get('expired') === '1' ||
      searchParams.get('out_of_stock') === '1'
    ) {
      setLowStockMode(false)
    }
    if (searchParams.get('lowStock') === '1') {
      setLowStockMode(true)
    }
  }, [searchParams])
  const [addOpen, setAddOpen] = useState(false)
  const [addCategoryOpen, setAddCategoryOpen] = useState(false)
  const [categoryProduct, setCategoryProduct] = useState<Product | null>(null)
  const [selectedCategory, setSelectedCategory] = useState('')
  const [stockEdit, setStockEdit] = useState<{
    product: Product
    warehouseId: number
    warehouseName: string
    currentQuantity: number
  } | null>(null)
  const queryClient = useQueryClient()
  const createMutation = useMutation({
    mutationFn: createProduct,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['warehouse-stock'] })
      queryClient.invalidateQueries({ queryKey: ['product'] })
      if (data?.id != null) {
        queryClient.invalidateQueries({ queryKey: ['product', String(data.id)] })
        queryClient.invalidateQueries({ queryKey: ['product', String(data.id), 'stock'] })
        queryClient.invalidateQueries({ queryKey: ['product', String(data.id), 'batches'] })
      }
    },
  })
  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Parameters<typeof updateProduct>[1] }) => updateProduct(String(id), body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['warehouse-stock'] })
      setEditProduct(null)
    },
  })
  const deleteMutation = useMutation({
    mutationFn: ({ id, force }: { id: number; force?: boolean }) => deleteProduct(String(id), force),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['warehouse-stock'] })
      setContextMenu(null)
      setArchiveConfirmProduct(null)
      setInventoryCelebrate({ title: 'تم حذف المنتج بنجاح' })
    },
    onError: (err: any) => {
      const msg = err instanceof Error ? err.message : 'تعذر حذف المنتج'
      const canOfferArchiveOrForce =
        err instanceof ApiError
          ? err.code === 'PRODUCT_HAS_REFERENCES' || !!err.can_force
          : msg.includes('سجلات') || msg.includes('force')
      if (canOfferArchiveOrForce) {
        setArchiveConfirmProduct(contextMenu?.product || null)
      } else {
        setErrorMessage(msg)
      }
    },
  })
  const archiveMutation = useMutation({
    mutationFn: (id: number) => updateProduct(String(id), { is_active: false } as Partial<Product>),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      setArchiveConfirmProduct(null)
      setInventoryCelebrate({ title: 'تم أرشفة المنتج بنجاح' })
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر أرشفة المنتج')
    },
  })
  const createCategoryMutation = useMutation({
    mutationFn: createCategory,
    onSuccess: (data) => {
      queryClient.setQueryData<string[]>(['categories'], (options = []) =>
        [...new Set([...options, data.name_ar])].sort((a, b) => a.localeCompare(b))
      )
      queryClient.invalidateQueries({ queryKey: ['categories'] })
    },
  })
  const { data: warehouses = [] } = useQuery({
    queryKey: ['warehouses'],
    queryFn: getWarehouses,
  })
  const { data: categoryOptions = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: getCategoryOptions,
  })


  const limit = 50
  const productsKey = ['products', page, search, category, warehouseId, listFilter, productIdsParam] as const
  const { data, isLoading, isFetching } = useQuery({
    queryKey: productsKey,
    queryFn: () =>
      getProducts({
        page,
        limit: 50,
        search: normalizeSearchText(search) || undefined,
        category: productIdsParam ? undefined : (category === '' ? undefined : category),
        warehouse_id: productIdsParam ? undefined : warehouseId,
        low_stock: productIdsParam ? false : listFilter === 'low_stock',
        unpriced: productIdsParam ? false : listFilter === 'unpriced',
        expiring: productIdsParam ? false : listFilter === 'expiring',
        expired: productIdsParam ? false : listFilter === 'expired',
        out_of_stock: productIdsParam ? false : listFilter === 'out_of_stock',
        ids: productIdsParam || undefined,
      }),
    placeholderData: keepPreviousData,
  })
  const saveCategoryMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) =>
      updateProduct(String(id), { category: name || null }),
    onSuccess: (updated) => {
      queryClient.setQueryData<Awaited<ReturnType<typeof getProducts>>>(productsKey, (current) =>
        current && {
          ...current,
          data: current.data.map((product) =>
            product.id === updated.id ? { ...product, category: updated.category } : product
          ),
        }
      )
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['product', String(updated.id)] })
      setCategoryProduct(null)
    },
  })

  const renderCategoryButton = (product: Product) => (
    <button
      type="button"
      aria-label={`${product.category ? `تغيير الفئة (${product.category})` : 'تحديد الفئة'} — ${product.name}`}
      onClick={() => {
        saveCategoryMutation.reset()
        setSelectedCategory(product.category || '')
        setCategoryProduct(product)
      }}
      className={cn(
        'inline-flex w-fit items-center gap-1 rounded-md px-2 py-1 text-start focus-visible:outline focus-visible:outline-2',
        product.category
          ? 'text-gray-500 hover:bg-gray-100 focus-visible:outline-gray-500 dark:text-gray-400 dark:hover:bg-gray-700/50'
          : 'text-amber-600 hover:bg-amber-50 focus-visible:outline-amber-500 dark:text-amber-400 dark:hover:bg-amber-900/30'
      )}
    >
      {product.category || 'تحديد الفئة'}
      <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </button>
  )
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / limit))
  useEffect(() => {
    setPage(1)
  }, [search, category, listFilter, productIdsParam])
  useEffect(() => {
    if (searchParams.get('add') !== '1') return
    setAddOpen(true)
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        p.delete('add')
        return p
      },
      { replace: true }
    )
  }, [searchParams, setSearchParams])
  useEffect(() => {
    if (data !== undefined && totalPages > 0 && page > totalPages) {
      setPage(totalPages)
    }
  }, [totalPages, page, data])

  const products = data?.data ?? []
  const [editPriceId, setEditPriceId] = useState<number | null>(null)
  const [editPurchasePriceVal, setEditPurchasePriceVal] = useState('')
  const [editSellingPriceVal, setEditSellingPriceVal] = useState('')
  /** Captured when saving inline prices; reapplied after refetch so <main> scroll does not jump to top. */
  const restoreInventoryScrollY = useRef<number | null>(null)
  /**
   * Inline prices: PATCH /products/:id → server `updateProduct` → `products.purchase_price` / `products.selling_price`
   * (SQLite `server/db.js` or Postgres `server/pgdb.js`). List refetch keeps UI aligned with DB.
   */
  const priceMutation = useMutation({
    mutationFn: ({
      id,
      purchase_price,
      selling_price,
    }: {
      id: number
      purchase_price: number
      selling_price: number
    }) => updateProduct(String(id), { purchase_price, selling_price }),
    onSuccess: async (updated: Product, { id }) => {
      queryClient.setQueriesData({ queryKey: ['products'] }, (old: unknown) => {
        if (!old || typeof old !== 'object' || !('data' in old)) return old
        const rec = old as { data: Product[]; total: number }
        if (!Array.isArray(rec.data)) return old
        return {
          ...rec,
          data: rec.data.map((row) => (row.id === id ? { ...row, ...updated } : row)),
        }
      })
      await queryClient.invalidateQueries({ queryKey: ['products'] })
      await queryClient.invalidateQueries({ queryKey: ['product', String(id)] })
      setEditPriceId(null)
      setInventoryCelebrate({ title: 'تم حفظ الأسعار بنجاح' })
    },
    onError: (err) => {
      restoreInventoryScrollY.current = null
      setErrorMessage(err instanceof Error ? err.message : 'تعذر حفظ الأسعار')
    },
  })

  useLayoutEffect(() => {
    const y = restoreInventoryScrollY.current
    if (y == null) return
    const main = document.querySelector('main')
    if (!(main instanceof HTMLElement)) {
      restoreInventoryScrollY.current = null
      return
    }
    main.scrollTop = y
    restoreInventoryScrollY.current = null
  }, [data])

  useEffect(() => {
    if (!errorMessage) return
    const t = window.setTimeout(() => setErrorMessage(null), 4500)
    return () => window.clearTimeout(t)
  }, [errorMessage])

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)

  return (
    <div className="space-y-6" dir="rtl">
      <SuccessOverlay
        open={!!inventoryCelebrate}
        title={inventoryCelebrate?.title ?? ''}
        subtitle={inventoryCelebrate?.subtitle}
        durationMs={1500}
        onComplete={() => setInventoryCelebrate(null)}
      />
      {errorMessage && (
        <FeedbackBanner
          type="error"
          message={errorMessage}
          fixed
          className="z-[220]"
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-bold">المخزون</h1>
        <div className="flex gap-2">
          {products.length > 0 && (
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={async () => {
                setIsGeneratingPdf(true)
                try {
                  const { createInventoryPdfBlob } = await import('@/lib/inventoryPdf')
                  let title = 'تقرير المخزون'
                  if (listFilter === 'low_stock') title = 'تقرير نواقص المخزون'
                  else if (listFilter === 'unpriced') title = 'تقرير منتجات بدون سعر'
                  else if (listFilter === 'expiring') title = 'تقرير منتجات قاربت على الانتهاء'
                  else if (listFilter === 'expired') title = 'تقرير منتجات منتهية الصلاحية'
                  else if (listFilter === 'out_of_stock') title = 'تقرير منتجات نفذت'

                  const dateStr = new Date().toLocaleDateString('ar-EG', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })

                  // Fetch all matching products across all pages (up to 5000 items)
                  const allMatchedProductsRes = await getProducts({
                    limit: 5000,
                    search: normalizeSearchText(search) || undefined,
                    category: productIdsParam ? undefined : (category === '' ? undefined : category),
                    warehouse_id: productIdsParam ? undefined : warehouseId,
                    low_stock: productIdsParam ? false : listFilter === 'low_stock',
                    unpriced: productIdsParam ? false : listFilter === 'unpriced',
                    expiring: productIdsParam ? false : listFilter === 'expiring',
                    expired: productIdsParam ? false : listFilter === 'expired',
                    out_of_stock: productIdsParam ? false : listFilter === 'out_of_stock',
                    ids: productIdsParam || undefined,
                  })
                  const exportProducts = allMatchedProductsRes?.data ?? []
                  const expiryFilter = !productIdsParam && (listFilter === 'expiring' || listFilter === 'expired')
                    ? listFilter
                    : undefined

                  const blob = await createInventoryPdfBlob(exportProducts, title, {
                    expiryFilter,
                    warehouseId,
                    fetchBatches: getProductBatches,
                    warehouseName: warehouses.find((w) => w.id === warehouseId)?.name_ar,
                    warehouseStockMap: Object.fromEntries(
                      exportProducts.map((p) => [p.id, p.batch_total_quantity ?? p.warehouse_stock ?? 0])
                    ),
                  })

                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `${title}-${dateStr}.pdf`
                  document.body.appendChild(a)
                  a.click()
                  document.body.removeChild(a)
                  URL.revokeObjectURL(url)

                  setInventoryCelebrate({ title: 'تم إنشاء ملف PDF بنجاح' })
                } catch (err) {
                  setErrorMessage('فشل إنشاء ملف PDF')
                  console.error(err)
                } finally {
                  setIsGeneratingPdf(false)
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 font-medium disabled:opacity-50"
            >
              {isGeneratingPdf ? (
                <div className="w-4 h-4 border-2 border-gray-300 border-t-primary-600 rounded-full animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              تصدير PDF
            </button>
          )}

          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white hover:bg-primary-700 font-medium"
          >
            <Plus className="w-4 h-4" />
            إضافة منتج
          </button>

          <AddProductModal
            open={addOpen}
            onClose={() => setAddOpen(false)}
            categoryOptions={categoryOptions}
            warehouseOptions={warehouses.map((w) => ({ id: w.id, name_ar: w.name_ar }))}
            onSubmit={async (d) => {
              await createMutation.mutateAsync({
                name: d.name,
                company: d.company || null,
                category: d.category || null,
                purchase_price: d.purchase_price,
                selling_price: d.selling_price,
                alert_level: d.alert_level,
                alert_level_kg: d.alert_level_kg ?? null,
                barcode: d.barcode || null,
                notes: d.notes || null,
                image_url: d.image_url ?? null,
                unit_type: d.unit_type,
                bag_weight_kg: d.bag_weight_kg ?? null,
                initial_batches: d.initial_batches ?? [],
                warehouse_id: d.warehouse_id,
              })
              setInventoryCelebrate({ title: 'تم إضافة المنتج بنجاح' })
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم، الفئة أو رقم المنتج..."
            className="w-full py-2 ps-12 pe-4 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent dark:focus:ring-primary-400 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 transition-all"
          />
        </div>
        {productIdsParam && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 rounded-lg border border-primary-100 dark:border-primary-800 animate-in fade-in slide-in-from-left-2">
            <span className="text-sm font-medium">عرض منتجات آخر استلام</span>
            <button
              onClick={clearIdsFilter}
              className="p-0.5 hover:bg-primary-100 dark:hover:bg-primary-800 rounded-full transition-colors"
              title="إلغاء التصفية"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <select
          value={warehouseId ?? ''}
          onChange={(e) => {
            const value = e.target.value
            setWarehouseId(value ? Number(value) : undefined)
          }}
          className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent dark:focus:ring-primary-400 text-gray-900 dark:text-gray-100 transition-all"
        >
          <option value="">جميع المخازن</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name_ar}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent dark:focus:ring-primary-400 text-gray-900 dark:text-gray-100 transition-all"
          >
            <option value="">جميع الفئات</option>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setAddCategoryOpen(true)}
            className="shrink-0 px-3 py-2 rounded-lg border border-primary-500 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 text-sm font-medium"
          >
            + إضافة فئة
          </button>
        </div>
        {addCategoryOpen && <AddCategoryModal
          open
          onClose={() => {
            if (!createCategoryMutation.isPending) setAddCategoryOpen(false)
          }}
          onSubmit={async (name_ar) => {
            const created = await createCategoryMutation.mutateAsync(name_ar)
            if (categoryProduct) {
              setSelectedCategory(created.name_ar)
            } else {
              setCategory(created.name_ar)
              setInventoryCelebrate({ title: 'تم إضافة التصنيف بنجاح' })
            }
            setAddCategoryOpen(false)
          }}
        />}
        {categoryProduct && !addCategoryOpen && (
          <Modal
            open
            title="تحديد الفئة"
            onClose={() => {
              if (!saveCategoryMutation.isPending) setCategoryProduct(null)
            }}
          >
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                if (saveCategoryMutation.isPending || selectedCategory === (categoryProduct.category || '')) return
                saveCategoryMutation.mutate({ id: categoryProduct.id, name: selectedCategory })
              }}
            >
              <label className="block space-y-2 text-sm font-medium">
                <span>{categoryProduct.name}</span>
                <select
                  autoFocus
                  aria-label="فئة المنتج"
                  value={selectedCategory}
                  disabled={saveCategoryMutation.isPending}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                  className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800"
                >
                  <option value="">غير محدد</option>
                  {[...new Set([...categoryOptions, categoryProduct.category, selectedCategory])].filter(Boolean).map((name) => (
                    <option key={name} value={name ?? ''}>{name}</option>
                  ))}
                </select>
              </label>
              {saveCategoryMutation.isError && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {saveCategoryMutation.error.message || 'تعذر حفظ فئة المنتج'}
                </p>
              )}
              <div className="flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  disabled={saveCategoryMutation.isPending}
                  onClick={() => setAddCategoryOpen(true)}
                  className="rounded-lg border border-primary-500 px-3 py-2 text-sm font-medium text-primary-700 disabled:opacity-50 dark:text-primary-300"
                >
                  + إضافة فئة جديدة
                </button>
                <button
                  type="submit"
                  disabled={saveCategoryMutation.isPending || selectedCategory === (categoryProduct.category || '')}
                  className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {saveCategoryMutation.isPending ? 'جاري الحفظ...' : 'حفظ الفئة'}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 bg-gray-50/50 dark:bg-gray-800/10 p-1 rounded-xl border border-gray-200/60 dark:border-gray-800/80 w-max max-w-full shadow-sm backdrop-blur-sm">
        <button
          type="button"
          onClick={() => applyListFilter('all')}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-250 border border-transparent",
            listFilter === 'all'
              ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm border-gray-200/50 dark:border-gray-700"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          الكل
        </button>

        <button
          type="button"
          onClick={() => applyListFilter(listFilter === 'low_stock' ? 'all' : 'low_stock')}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-250 flex items-center gap-1.5 border border-transparent",
            listFilter === 'low_stock'
              ? "bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border-primary-200/40 dark:border-primary-800/50 shadow-sm"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <span className={cn("w-1.5 h-1.5 rounded-full", listFilter === 'low_stock' ? "bg-primary-500" : "bg-gray-400")} />
          منخفض المخزون
        </button>

        <button
          type="button"
          onClick={() => applyListFilter(listFilter === 'unpriced' ? 'all' : 'unpriced')}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-250 flex items-center gap-1.5 border border-transparent",
            listFilter === 'unpriced'
              ? "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200/40 dark:border-amber-800/50 shadow-sm"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <span className={cn("w-1.5 h-1.5 rounded-full", listFilter === 'unpriced' ? "bg-amber-500" : "bg-gray-400")} />
          بدون سعر بيع
        </button>

        <button
          type="button"
          onClick={() => applyListFilter(listFilter === 'expiring' ? 'all' : 'expiring')}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-250 flex items-center gap-1.5 border border-transparent",
            listFilter === 'expiring'
              ? "bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border-rose-200/40 dark:border-rose-800/50 shadow-sm"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <span className={cn("w-1.5 h-1.5 rounded-full", listFilter === 'expiring' ? "bg-rose-500" : "bg-gray-400")} />
          قاربت على الانتهاء
        </button>

        <button
          type="button"
          onClick={() => applyListFilter(listFilter === 'expired' ? 'all' : 'expired')}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-250 flex items-center gap-1.5 border border-transparent",
            listFilter === 'expired'
              ? "bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border-red-200/40 dark:border-red-900/50 shadow-sm"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <span className={cn("w-1.5 h-1.5 rounded-full", listFilter === 'expired' ? "bg-red-500" : "bg-gray-400")} />
          منتهي
        </button>

        <button
          type="button"
          onClick={() => applyListFilter(listFilter === 'out_of_stock' ? 'all' : 'out_of_stock')}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-250 flex items-center gap-1.5 border border-transparent",
            listFilter === 'out_of_stock'
              ? "bg-gray-100 dark:bg-gray-800/60 text-gray-800 dark:text-gray-200 border-gray-200 dark:border-gray-700 shadow-sm"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <span className={cn("w-1.5 h-1.5 rounded-full", listFilter === 'out_of_stock' ? "bg-gray-600 dark:bg-gray-400" : "bg-gray-400")} />
          نفذت
        </button>
      </div>


      <div className="space-y-6">
        {isLoading ? (
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-8 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-14 bg-gray-200 dark:bg-gray-700/50 rounded animate-pulse"
              />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-12 text-center">
            <div className="mx-auto w-16 h-16 bg-gray-100 dark:bg-gray-900/50 rounded-full flex items-center justify-center mb-4">
              <Package className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-1">لا توجد منتجات</h3>
            <p className="text-gray-500 dark:text-gray-400 max-w-xs mx-auto text-sm">
              {search || category || listFilter !== 'all'
                ? 'لم نعثر على أي منتجات تطابق اختياراتك الحالية.'
                : 'ابدأ بإضافة أول منتج للمخزون أو سجل استلام بضاعة.'}
            </p>
            {(warehouseId || category || listFilter !== 'all') && (
              <button
                onClick={() => {
                  setWarehouseId(undefined)
                  setCategory('')
                  applyListFilter('all')
                }}
                className="mt-4 text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 font-medium text-sm"
              >
                عرض جميع المخازن والأصناف
              </button>
            )}
          </div>
        ) : (
          <div className={cn("transition-opacity duration-200", isFetching && "opacity-50 pointer-events-none")}>
            <div className="responsive-table-container">
            <table className="responsive-table">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50 text-gray-700 dark:text-gray-200 font-semibold">
                  <th className="text-right py-3 px-4">المنتج</th>
                  <th className="text-right py-3 px-4 hidden sm:table-cell">الفئة</th>
                  {showFinancials && (
                    <th
                      className={cn(
                        'text-right py-3 px-4',
                        editPriceId != null ? 'table-cell' : 'hidden md:table-cell'
                      )}
                    >
                      سعر الشراء
                    </th>
                  )}
                  <th className="text-right py-3 px-4">سعر البيع</th>
                  <th className="text-right py-3 px-4">المخزون</th>
                  <th className="text-right py-3 px-4"></th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  // Price range helpers
                  const ppMin = p.purchase_price_min
                  const ppMax = p.purchase_price_max
                  const hasBatchPP = ppMin != null && ppMax != null
                  const ppIsSingle = hasBatchPP && ppMin === ppMax
                  const spMin = p.selling_price_min
                  const spMax = p.selling_price_max
                  const hasBatchSP = spMin != null && spMax != null
                  const spIsSingle = hasBatchSP && spMin === spMax
                  /** Inline PATCH only updates `products.*`; ranges block quick edit (use product detail for batches). */
                  const batchRangePreventsInline =
                    (hasBatchPP && !ppIsSingle) || (hasBatchSP && !spIsSingle)
                  // Stock: prefer batch_total_quantity (source of truth), fallback to warehouse_stock
                  const displayQty = Number(p.batch_total_quantity ?? p.warehouse_stock ?? 0)
                  /** Same pattern as «سعر الشراء»: batch min/max when present, else product default or «تحديد السعر». */
                  const sellingPriceCellContent = (hasBatchSP && (spMin! > 0 || spMax! > 0)) ? (
                    spIsSingle ? (
                      formatCurrency(spMin!)
                    ) : (
                      <span>
                        {formatCurrency(spMin!)} — {formatCurrency(spMax!)}
                      </span>
                    )
                  ) : p.selling_price > 0 ? (
                    formatCurrency(p.selling_price)
                  ) : (
                    <span className="text-amber-600">تحديد السعر</span>
                  )
                  return (
                    <tr
                      key={p.id}
                      className={cn(
                        'border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/30 cursor-pointer',
                        /* Top-align row while editing so price cells line up (align-middle vs uneven cell heights skews inputs) */
                        editPriceId === p.id && '[&>td]:!align-top'
                      )}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setContextMenu({ x: e.clientX, y: e.clientY, product: p })
                      }}
                      onClick={(e) => {
                        const target = e.target as HTMLElement
                        if (target.closest('button, input, a, form')) return
                        navigate(`/inventory/products/${p.id}`)
                      }}
                    >
                      <td className="py-2 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative group shrink-0">
                            {p.image_url ? (
                              <img
                                src={p.image_url}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="h-12 w-12 rounded-lg object-cover border border-gray-200 dark:border-gray-700 shadow-sm transition-transform duration-200 group-hover:scale-[2.5] group-hover:z-50 group-hover:relative group-hover:shadow-xl group-hover:ring-4 group-hover:ring-white dark:group-hover:ring-gray-800"
                              />
                            ) : (
                              <div
                                className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 text-gray-400"
                                aria-hidden
                              >
                                <Package className="h-5 w-5" />
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <Link
                              to={`/inventory/products/${p.id}`}
                              className="font-bold text-gray-900 dark:text-gray-100 hover:text-primary-600 dark:hover:text-primary-400 transition-colors truncate"
                            >
                              <div className="text-[15px] sm:text-base font-bold text-gray-900 dark:text-white line-clamp-1">
                                {p.name}{' '}
                                <span className="text-gray-400 dark:text-gray-500 font-normal text-xs">
                                  #{p.id}
                                </span>
                              </div>
                              {(listFilter === 'expiring' || listFilter === 'expired') && p.nearest_expiry && (
                                <div className={cn(
                                  "text-[10px] font-bold mt-0.5",
                                  listFilter === 'expired' ? "text-rose-600" : "text-amber-600"
                                )}>
                                  {listFilter === 'expired' ? 'انتهت: ' : 'تنتهي: '}
                                  {formatExpiryMonth(p.nearest_expiry)}
                                </div>
                              )}
                            </Link>
                            {p.barcode && (
                              <span className="text-[10px] text-gray-400 font-mono -mt-0.5">
                                {p.barcode}
                              </span>
                            )}
                            <div className="text-xs sm:hidden">{renderCategoryButton(p)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-4 text-gray-500 dark:text-gray-300 hidden sm:table-cell">
                        {renderCategoryButton(p)}
                      </td>
                      {showFinancials && (
                        <td
                          className={cn(
                            'py-2 px-4 align-middle',
                            editPriceId != null ? 'table-cell' : 'hidden md:table-cell'
                          )}
                        >
                          {editPriceId === p.id ? (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={editPurchasePriceVal}
                              onChange={(e) => setEditPurchasePriceVal(e.target.value)}
                              autoFocus
                              placeholder="شراء"
                              inputMode="decimal"
                              className="h-9 w-full min-w-[4.5rem] max-w-[6.5rem] rounded-md border border-gray-300 bg-white px-2 text-sm box-border dark:border-gray-600 dark:bg-gray-800 focus:ring-2 focus:ring-primary-500"
                            />
                          ) : (hasBatchPP && (ppMin! > 0 || ppMax! > 0)) ? (
                            ppIsSingle
                              ? <span className="text-gray-900 dark:text-gray-100">{formatCurrency(ppMin!)}</span>
                              : <span className="text-gray-900 dark:text-gray-100">{formatCurrency(ppMin!)} — {formatCurrency(ppMax!)}</span>
                          ) : p.purchase_price > 0 ? (
                            <span className="text-gray-900 dark:text-gray-100">{formatCurrency(p.purchase_price)}</span>
                          ) : (
                            <span className="text-gray-400 dark:text-gray-500">---</span>
                          )}
                        </td>
                      )}
                      <td className="py-2 px-4 align-middle">
                        {editPriceId === p.id ? (
                          <form
                            className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1.5"
                            onSubmit={(e) => {
                              e.preventDefault()
                              const purchase = parseFloat(editPurchasePriceVal)
                              const selling = parseFloat(editSellingPriceVal)
                              if (!isNaN(purchase) && purchase >= 0 && !isNaN(selling) && selling >= 0) {
                                const main = document.querySelector('main')
                                if (main instanceof HTMLElement) {
                                  restoreInventoryScrollY.current = main.scrollTop
                                }
                                priceMutation.mutate({
                                  id: p.id,
                                  purchase_price: purchase,
                                  selling_price: selling,
                                })
                              }
                            }}
                          >
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={editSellingPriceVal}
                              onChange={(e) => setEditSellingPriceVal(e.target.value)}
                              placeholder="بيع"
                              inputMode="decimal"
                              className="h-9 min-w-[4.5rem] max-w-[6.5rem] flex-1 rounded-md border border-gray-300 bg-white px-2 text-sm box-border dark:border-gray-600 dark:bg-gray-800 focus:ring-2 focus:ring-primary-500 sm:w-20 sm:flex-none sm:max-w-none"
                            />
                            <button
                              type="submit"
                              disabled={priceMutation.isPending}
                              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 disabled:pointer-events-none disabled:opacity-60 dark:bg-primary-500 dark:hover:bg-primary-400"
                            >
                              {priceMutation.isPending ? '…' : 'حفظ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPriceId(null)}
                              disabled={priceMutation.isPending}
                              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700/80"
                            >
                              إلغاء
                            </button>
                          </form>
                        ) : !showFinancials ? (
                          <span className="text-gray-900 dark:text-gray-100">{sellingPriceCellContent}</span>
                        ) : batchRangePreventsInline ? (
                          <span className="text-gray-900 dark:text-gray-100">{sellingPriceCellContent}</span>
                        ) : (
                          <button
                            type="button"
                            title={
                              hasBatchSP || hasBatchPP
                                ? 'يُحفَظ في قاعدة البيانات كسعر افتراضي للمنتج. لتعديل سعر كل دفعة استخدم صفحة التفاصيل.'
                                : undefined
                            }
                            onClick={() => {
                              setEditPriceId(p.id)
                              setEditPurchasePriceVal(String(p.purchase_price ?? ''))
                              setEditSellingPriceVal(String(p.selling_price ?? ''))
                            }}
                            className="hover:underline text-gray-900 dark:text-gray-100"
                          >
                            {sellingPriceCellContent}
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-4">
                        {warehouseId != null ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="inline-flex items-center gap-1 flex-wrap justify-end font-semibold text-gray-900 dark:text-gray-100">
                              {p.unit_type === 'bulk' ? (
                                <>
                                  {formatNumber(displayQty, 2)} كيلو
                                  {p.bulk_bag_count != null && p.bulk_bag_count > 0 && (
                                    <span className="text-gray-500 dark:text-gray-400 text-xs">
                                      ({p.bulk_bag_count} شكارة)
                                    </span>
                                  )}
                                  {p.bulk_open_bag_low && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
                                      الشكارة المفتوحة على وشك الانتهاء
                                    </span>
                                  )}
                                </>
                              ) : (
                                formatNumber(displayQty, 0)
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const wh = warehouses.find((w) => w.id === warehouseId)
                                setStockEdit({
                                  product: p,
                                  warehouseId,
                                  warehouseName: wh?.name_ar ?? '',
                                  currentQuantity: displayQty,
                                })
                              }}
                              className="text-primary-600 dark:text-primary-400 hover:underline text-sm font-medium"
                            >
                              تعديل
                            </button>
                          </div>
                        ) : (
                          <span className="font-semibold text-gray-900 dark:text-gray-100">
                            {p.unit_type === 'bulk'
                              ? `${formatNumber(displayQty, 2)} كجم`
                              : formatNumber(displayQty, 0)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-4">
                        <Link
                          to={`/inventory/products/${p.id}`}
                          className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          <Package className="w-4 h-4" />
                          تفاصيل
                          <ArrowLeft className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          </div>
        )}
        {!isLoading && products.length > 0 && totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 py-3 border-t border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              <ChevronRight className="w-4 h-4" />
              السابق
            </button>
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              صفحة {page} من {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              التالي
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
        <ContextMenu
          open={!!contextMenu}
          x={contextMenu?.x ?? 0}
          y={contextMenu?.y ?? 0}
          onClose={() => setContextMenu(null)}
          items={
            contextMenu
              ? [
                {
                  label: 'تعديل السعر',
                  icon: <FileText className="w-4 h-4" />,
                  onClick: () => {
                    setEditPriceId(contextMenu.product.id)
                    setEditPurchasePriceVal(String(contextMenu.product.purchase_price))
                    setEditSellingPriceVal(String(contextMenu.product.selling_price))
                    setContextMenu(null)
                  }
                },
                {
                  label: 'تعديل',
                  icon: <Pencil className="w-4 h-4" />,
                  onClick: () => setEditProduct(contextMenu.product),
                },
                {
                  label: contextMenu.product.is_active ? 'أرشفة' : 'استعادة',
                  icon: <FileText className="w-4 h-4" />,
                  onClick: () => {
                    if (contextMenu.product.is_active) {
                      archiveMutation.mutate(contextMenu.product.id)
                    } else {
                      updateMutation.mutate({ id: contextMenu.product.id, body: { is_active: true } })
                    }
                    setContextMenu(null)
                  }
                },
                {
                  label: 'حذف',
                  icon: <Trash2 className="w-4 h-4" />,
                  danger: true,
                  onClick: () => {
                    const prod = contextMenu.product
                    if (window.confirm('هل أنت متأكد من حذف هذا المنتج؟')) {
                      deleteMutation.mutate({ id: prod.id })
                    }
                    setContextMenu(null)
                  },
                },
              ]
              : []
          }
        />
        {editProduct && (
          <EditProductModal
            open={!!editProduct}
            onClose={() => setEditProduct(null)}
            product={editProduct}
            categoryOptions={categoryOptions}
            warehouseOptions={warehouses.map((w) => ({ id: w.id, name_ar: w.name_ar }))}
            canManageBatches={canEditBatches}
            isSuperAdmin={isSuperAdmin}
            onProductSaved={() => {
              queryClient.invalidateQueries({ queryKey: ['products'] })
              queryClient.invalidateQueries({ queryKey: ['warehouse-stock'] })
              queryClient.invalidateQueries({ queryKey: ['dashboard'] })
              setEditProduct(null)
              setInventoryCelebrate({ title: 'تم حفظ بيانات المنتج بنجاح' })
            }}
          />
        )}
        {stockEdit && (
          <SetProductStockModal
            open={!!stockEdit}
            onClose={() => setStockEdit(null)}
            productId={stockEdit.product.id}
            productName={stockEdit.product.name}
            warehouseId={stockEdit.warehouseId}
            warehouseName={stockEdit.warehouseName}
            currentQuantity={stockEdit.currentQuantity}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: ['warehouse-stock', stockEdit.warehouseId] })
              queryClient.invalidateQueries({ queryKey: ['products'] })
              queryClient.invalidateQueries({ queryKey: ['product', String(stockEdit.product.id), 'stock'] })
              queryClient.invalidateQueries({ queryKey: ['product', String(stockEdit.product.id), 'batches'] })
              queryClient.invalidateQueries({ queryKey: ['dashboard'] })
              setInventoryCelebrate({ title: 'تم تحديث الكمية بنجاح' })
            }}
          />
        )}
        {archiveConfirmProduct && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-md w-full p-6 animate-in zoom-in-95 duration-200" dir="rtl">
              <div className="flex items-center gap-3 text-amber-600 mb-4">
                <div className="p-2 bg-amber-50 dark:bg-amber-900/30 rounded-lg">
                  <FileText className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold">تعذر الحذف</h3>
              </div>
              <p className="text-gray-600 dark:text-gray-400 mb-6 text-sm leading-relaxed">
                لا يمكن حذف المنتج "{archiveConfirmProduct.name}" لوجود سجلات مرتبطة به.
              </p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => archiveMutation.mutate(archiveConfirmProduct.id)}
                  disabled={archiveMutation.isPending || deleteMutation.isPending}
                  className="w-full px-4 py-2.5 bg-primary-600 text-white rounded-lg font-bold hover:bg-primary-700 disabled:opacity-50"
                >
                  {archiveMutation.isPending ? 'جاري الأرشفة...' : 'نعم، قم بالأرشفة (خيار آمن)'}
                </button>

                {isSuperAdmin && (
                  <button
                    onClick={() => {
                      if (window.confirm(`تنبيه: سيتم مسح كافة الفواتير والسجلات المرتبطة بالمنتج "${archiveConfirmProduct.name}". هذا الإجراء غير قابل للتراجع. هل أنت متأكد؟`)) {
                        deleteMutation.mutate({ id: archiveConfirmProduct.id, force: true })
                      }
                    }}
                    disabled={deleteMutation.isPending || archiveMutation.isPending}
                    className="w-full px-4 py-2.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-lg font-bold hover:bg-red-100 dark:hover:bg-red-900/30 disabled:opacity-50"
                  >
                    {deleteMutation.isPending ? 'جاري الحذف القسري...' : 'حذف قسري (مسح التاريخ)'}
                  </button>
                )}

                <button
                  onClick={() => setArchiveConfirmProduct(null)}
                  className="w-full px-4 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg font-bold hover:bg-gray-200 dark:hover:bg-gray-600"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

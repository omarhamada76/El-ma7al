import { useState, useRef, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, Menu, Moon, Sun, Settings, Search, Plus, RotateCcw, FileText, Package, Users, Loader2, Calculator as CalculatorIcon, Target, Store, ChevronDown, Check, Trash2, X } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { cn, formatCurrency } from '@/lib/utils'
import { canViewFinancials } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth'
import { LogoTextWhite } from '@/components/Logo'
import { getProducts } from '@/api/products'
import { getClients } from '@/api/clients'
import { getInvoices } from '@/api/invoices'
import { getDashboardStats } from '@/api/dashboard'
import { createWarehouse, deleteWarehouse, getWarehouses } from '@/api/warehouses'
import { useWarehouseStore } from '@/stores/warehouseStore'
import Calculator from '@/components/Calculator'

interface HeaderProps {
  onMenuClick?: () => void
}

export default function Header({ onMenuClick }: HeaderProps) {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const queryClient = useQueryClient()
  const canManageWarehouses = user?.role === 'super_admin' || user?.role === 'admin'
  
  // Dropdown States
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)
  
  const [quickOpen, setQuickOpen] = useState(false)
  const quickActionsRef = useRef<HTMLDivElement>(null)

  // Search States
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<{ products: any[]; clients: any[]; invoices: any[] }>({
    products: [],
    clients: [],
    invoices: [],
  })
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  
  const searchRef = useRef<HTMLDivElement>(null)
  const mobileSearchRef = useRef<HTMLDivElement>(null)

  const [dark, setDark] = useState(() => {
    if (typeof document === 'undefined') return false
    return document.documentElement.classList.contains('dark')
  })

  // Calculator Toggler
  const [calcOpen, setCalcOpen] = useState(false)

  // Warehouse Switcher State
  const activeWarehouseId = useWarehouseStore((s) => s.activeWarehouseId)
  const setActiveWarehouseId = useWarehouseStore((s) => s.setActiveWarehouseId)
  const [warehouseMenuOpen, setWarehouseMenuOpen] = useState(false)
  const [warehouseAddOpen, setWarehouseAddOpen] = useState(false)
  const [warehouseName, setWarehouseName] = useState('')
  const [warehouseSaving, setWarehouseSaving] = useState(false)
  const [warehouseDeletingId, setWarehouseDeletingId] = useState<number | null>(null)
  const [warehousePendingDeleteId, setWarehousePendingDeleteId] = useState<number | null>(null)
  const [warehouseError, setWarehouseError] = useState('')
  const warehouseMenuRef = useRef<HTMLDivElement>(null)

  const { data: warehouses = [] } = useQuery({
    queryKey: ['warehouses'],
    queryFn: getWarehouses,
    enabled: !!user,
  })

  useEffect(() => {
    if (!warehouses.length) return
    const currentExists = warehouses.some(
      (warehouse) => String(warehouse.id) === String(activeWarehouseId)
    )
    if (!currentExists) setActiveWarehouseId(String(warehouses[0].id))
  }, [warehouses, activeWarehouseId, setActiveWarehouseId])

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = warehouseName.trim()
    if (!name) {
      setWarehouseError('اكتب اسم المخزن أولاً')
      return
    }
    setWarehouseSaving(true)
    setWarehouseError('')
    try {
      const created = await createWarehouse({ name_ar: name })
      await queryClient.invalidateQueries({ queryKey: ['warehouses'] })
      setActiveWarehouseId(String(created.id))
      setWarehouseName('')
      setWarehouseAddOpen(false)
    } catch (err) {
      setWarehouseError(err instanceof Error ? err.message : 'تعذر إضافة المخزن')
    } finally {
      setWarehouseSaving(false)
    }
  }

  const handleDeleteWarehouse = async (warehouseId: number) => {
    setWarehouseDeletingId(warehouseId)
    setWarehouseError('')
    try {
      const result = await deleteWarehouse(warehouseId)
      if (String(activeWarehouseId) === String(warehouseId)) {
        setActiveWarehouseId(String(result.replacement_id))
      }
      await queryClient.invalidateQueries({ queryKey: ['warehouses'] })
      setWarehousePendingDeleteId(null)
    } catch (err) {
      setWarehouseError(err instanceof Error ? err.message : 'تعذر حذف المخزن')
    } finally {
      setWarehouseDeletingId(null)
    }
  }

  // Daily Target State
  const [dailyTarget, setDailyTarget] = useState(() => {
    const saved = localStorage.getItem('business-dashboard-daily-target-goal')
    return saved ? Number(saved) : 10000
  })
  const [targetInputOpen, setTargetInputOpen] = useState(false)
  const [targetInputValue, setTargetInputValue] = useState(String(dailyTarget))
  const targetRef = useRef<HTMLDivElement>(null)

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], [])
  const { data: todayStats } = useQuery({
    queryKey: ['today-stats', todayStr],
    queryFn: () => getDashboardStats({ from: todayStr, to: todayStr }),
    refetchInterval: 30000, // refresh every 30 seconds
    enabled: !!user,
  })

  const todaySales = todayStats?.total_sales ?? 0
  const targetPercent = Math.min(100, Math.round((todaySales / dailyTarget) * 100))

  const handleUpdateTarget = (e: React.FormEvent) => {
    e.preventDefault()
    const val = Number(targetInputValue)
    if (val > 0) {
      setDailyTarget(val)
      localStorage.setItem('business-dashboard-daily-target-goal', String(val))
      setTargetInputOpen(false)
    }
  }

  // Debounced Search Lookup
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults({ products: [], clients: [], invoices: [] })
      return
    }
    setSearchLoading(true)
    const delayDebounce = setTimeout(async () => {
      try {
        const query = searchQuery.trim()
        const [prodRes, clientRes, invRes] = await Promise.all([
          getProducts({ search: query, limit: 5 }),
          getClients({ search: query, limit: 5 }),
          getInvoices({ search: query, limit: 5 }),
        ])
        
        setSearchResults({
          products: prodRes?.data || [],
          clients: clientRes?.data || [],
          invoices: invRes?.data || [],
        })
      } catch (e) {
        console.error('Failed to search:', e)
      } finally {
        setSearchLoading(false)
      }
    }, 300)
    
    return () => clearTimeout(delayDebounce)
  }, [searchQuery])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false)
      if (quickActionsRef.current && !quickActionsRef.current.contains(e.target as Node)) setQuickOpen(false)
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false)
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(e.target as Node) && !(e.target as Element).closest('[aria-label="بحث"]')) setMobileSearchOpen(false)
      if (warehouseMenuRef.current && !warehouseMenuRef.current.contains(e.target as Node)) setWarehouseMenuOpen(false)
      if (targetRef.current && !targetRef.current.contains(e.target as Node)) setTargetInputOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const toggleDark = () => {
    const newDark = !dark
    document.documentElement.classList.toggle('dark', newDark)
    setDark(newDark)
    localStorage.setItem('theme', newDark ? 'dark' : 'light')
  }

  const renderSearchResults = () => {
    return (
      <>
        {/* Products section */}
        {searchResults.products.length > 0 && (
          <div>
            <div className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase px-2 mb-1">المنتجات</div>
            <div className="space-y-0.5">
              {searchResults.products.map((prod: any) => (
                <Link
                  key={prod.id}
                  to={`/inventory?search=${encodeURIComponent(prod.name)}`}
                  className="flex items-center justify-between px-2 py-1.5 hover:bg-gray-150 dark:hover:bg-gray-700/40 rounded-lg text-xs"
                  onClick={() => { setSearchOpen(false); setMobileSearchOpen(false); }}
                >
                  <div className="flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                    <span className="font-semibold truncate max-w-[180px]">{prod.name}</span>
                  </div>
                  <span className="text-[10px] bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded text-gray-500 dark:text-gray-400 font-bold">
                    {prod.stock} {prod.unit || 'وحدة'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Clients section */}
        {searchResults.clients.length > 0 && (
          <div>
            <div className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase px-2 mb-1">العملاء</div>
            <div className="space-y-0.5">
              {searchResults.clients.map((client: any) => (
                <Link
                  key={client.id}
                  to={`/clients/${client.id}`}
                  className="flex items-center justify-between px-2 py-1.5 hover:bg-gray-150 dark:hover:bg-gray-700/40 rounded-lg text-xs"
                  onClick={() => { setSearchOpen(false); setMobileSearchOpen(false); }}
                >
                  <div className="flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
                    <span className="font-semibold truncate max-w-[180px]">{client.name}</span>
                  </div>
                  <span className="text-[10px] text-gray-400">
                    {client.phone || 'بدون هاتف'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Invoices section */}
        {searchResults.invoices.length > 0 && (
          <div>
            <div className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase px-2 mb-1">الفواتير</div>
            <div className="space-y-0.5">
              {searchResults.invoices.map((inv: any) => (
                <Link
                  key={inv.id}
                  to={`/invoices/${inv.id}`}
                  className="flex items-center justify-between px-2 py-1.5 hover:bg-gray-150 dark:hover:bg-gray-700/40 rounded-lg text-xs"
                  onClick={() => { setSearchOpen(false); setMobileSearchOpen(false); }}
                >
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                    <span className="font-semibold truncate max-w-[180px]">فاتورة #{inv.id}</span>
                  </div>
                  <span className="text-[10px] text-gray-400">
                    {inv.client_name || 'عميل نقدي'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </>
    )
  }

  return (
    <>
    <header className="relative z-40 flex h-16 flex-shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/90 px-3 text-slate-700 shadow-sm backdrop-blur-xl dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-200 sm:px-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="touch-manipulation rounded-xl p-2.5 text-slate-600 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800 md:hidden"
          onClick={onMenuClick}
          aria-label="فتح القائمة"
        >
          <Menu className="w-6 h-6" />
        </button>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 dark:bg-zinc-900 md:hidden">
          <LogoTextWhite className="h-9 w-9 object-contain" />
        </div>

        {/* Quick Actions Dropdown */}
        <div className="relative" ref={quickActionsRef}>
          <button
            type="button"
            onClick={() => setQuickOpen((o) => !o)}
            className="relative flex h-10 items-center gap-2 rounded-xl bg-primary-600 px-3 text-sm font-semibold text-white shadow-sm shadow-primary-600/20 transition hover:bg-primary-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/20"
            aria-label="إجراء سريع"
          >
            <Plus className="w-5 h-5" />
            <span className="hidden lg:inline">إجراء جديد</span>
          </button>
          
          {quickOpen && (
            <div className="absolute top-full right-0 mt-3 py-1.5 w-52 glass-modal rounded-2xl shadow-2xl z-50 text-gray-800 dark:text-gray-100" dir="rtl">
              <div className="px-3.5 py-1.5 border-b border-gray-100/50 dark:border-gray-700/50 mb-1">
                <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">إجراءات سريعة</p>
              </div>
              <Link
                to="/invoices/new"
                className="flex items-center gap-3 px-3.5 py-2.5 text-xs font-semibold hover:bg-gray-50/70 dark:hover:bg-gray-700/50 transition-colors rounded-xl mx-1"
                onClick={() => setQuickOpen(false)}
              >
                <FileText className="w-4 h-4 text-primary-500 flex-shrink-0" />
                <span>فاتورة بيع جديدة</span>
              </Link>
              <Link
                to="/receipt/new"
                className="flex items-center gap-3 px-3.5 py-2.5 text-xs font-semibold hover:bg-gray-50/70 dark:hover:bg-gray-700/50 transition-colors rounded-xl mx-1"
                onClick={() => setQuickOpen(false)}
              >
                <Package className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <span>استلام بضاعة جديدة</span>
              </Link>
              <Link
                to="/returns/new"
                className="flex items-center gap-3 px-3.5 py-2.5 text-xs font-semibold hover:bg-gray-50/70 dark:hover:bg-gray-700/50 transition-colors rounded-xl mx-1"
                onClick={() => setQuickOpen(false)}
              >
                <RotateCcw className="w-4 h-4 text-amber-500 flex-shrink-0" />
                <span>مرتجع مبيعات</span>
              </Link>
              <Link
                to="/clients?add=true"
                className="flex items-center gap-3 px-3.5 py-2.5 text-xs font-semibold hover:bg-gray-50/70 dark:hover:bg-gray-700/50 transition-colors rounded-xl mx-1"
                onClick={() => setQuickOpen(false)}
              >
                <Users className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                <span>إضافة عميل جديد</span>
              </Link>
            </div>
          )}
        </div>

        {/* Warehouse Switcher */}
        <div className="relative hidden md:block" ref={warehouseMenuRef}>
          <button
            type="button"
            onClick={() => {
              setWarehouseMenuOpen((open) => !open)
              setWarehouseError('')
              setWarehousePendingDeleteId(null)
            }}
            className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:border-primary-200 hover:bg-primary-50 hover:text-primary-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-primary-800 dark:hover:bg-primary-950/30"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-primary-600 shadow-sm dark:bg-zinc-800 dark:text-primary-400">
              <Store className="h-3.5 w-3.5" />
            </span>
            <span className="max-w-28 truncate">
              {warehouses.find((w) => String(w.id) === String(activeWarehouseId))?.name_ar || 'اختر المخزن'}
            </span>
            <ChevronDown
              className={cn('h-3.5 w-3.5 text-slate-400 transition-transform', warehouseMenuOpen && 'rotate-180')}
            />
          </button>
          
          {warehouseMenuOpen && (
            <div className="glass-modal absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200/80 text-gray-800 shadow-2xl dark:border-zinc-700 dark:text-gray-100" dir="rtl">
              <div className="flex items-center justify-between border-b border-gray-100/80 px-4 py-3 dark:border-gray-700/60">
                <div>
                  <p className="text-sm font-bold text-slate-800 dark:text-zinc-100">المخازن</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">تبديل أو إدارة المخزن النشط</p>
                </div>
                {canManageWarehouses && (
                  <button
                    type="button"
                    onClick={() => {
                      setWarehouseAddOpen((open) => !open)
                      setWarehouseError('')
                    }}
                    className="flex h-8 items-center gap-1.5 rounded-lg bg-primary-50 px-2.5 text-[11px] font-bold text-primary-700 transition hover:bg-primary-100 dark:bg-primary-950/40 dark:text-primary-300"
                  >
                    {warehouseAddOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {warehouseAddOpen ? 'إلغاء' : 'إضافة مخزن'}
                  </button>
                )}
              </div>

              {warehouseAddOpen && (
                <form onSubmit={handleCreateWarehouse} className="border-b border-slate-100 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
                  <label htmlFor="warehouse-name" className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                    اسم المخزن الجديد
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="warehouse-name"
                      value={warehouseName}
                      onChange={(e) => setWarehouseName(e.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-zinc-700 dark:bg-zinc-950"
                      placeholder="مثال: مخزن القاهرة"
                      maxLength={80}
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={warehouseSaving}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-primary-600 px-3 text-xs font-bold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {warehouseSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      حفظ
                    </button>
                  </div>
                </form>
              )}

              <div className="max-h-64 space-y-1 overflow-y-auto p-2">
                {warehouses.map((warehouse) => {
                  const isActive = String(warehouse.id) === String(activeWarehouseId)
                  const isConfirmingDelete = warehousePendingDeleteId === warehouse.id
                  return (
                    <div
                      key={warehouse.id}
                      className={cn(
                        'rounded-xl border transition',
                        isActive
                          ? 'border-primary-100 bg-primary-50/80 dark:border-primary-900/60 dark:bg-primary-950/30'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-zinc-800/60'
                      )}
                    >
                      <div className="flex items-center gap-1 p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveWarehouseId(String(warehouse.id))
                            setWarehouseMenuOpen(false)
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-2 text-right"
                        >
                          <span className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                            isActive
                              ? 'bg-primary-600 text-white'
                              : 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400'
                          )}>
                            <Store className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{warehouse.name_ar}</span>
                          {isActive && <Check className="h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400" />}
                        </button>
                        {canManageWarehouses && warehouses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setWarehousePendingDeleteId(isConfirmingDelete ? null : warehouse.id)
                              setWarehouseError('')
                            }}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                            aria-label={`حذف مخزن ${warehouse.name_ar}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {isConfirmingDelete && (
                        <div className="mx-2 mb-2 flex items-center justify-between gap-2 rounded-lg bg-red-50 px-2.5 py-2 dark:bg-red-950/30">
                          <span className="text-[10px] font-medium text-red-700 dark:text-red-300">حذف المخزن من القوائم؟</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setWarehousePendingDeleteId(null)}
                              className="rounded-md px-2 py-1 text-[10px] font-bold text-slate-500 hover:bg-white/70 dark:hover:bg-zinc-800"
                            >
                              إلغاء
                            </button>
                            <button
                              type="button"
                              disabled={warehouseDeletingId === warehouse.id}
                              onClick={() => void handleDeleteWarehouse(warehouse.id)}
                              className="flex items-center gap-1 rounded-md bg-red-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              {warehouseDeletingId === warehouse.id && <Loader2 className="h-3 w-3 animate-spin" />}
                              تأكيد
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {warehouseError && (
                <p className="border-t border-red-100 bg-red-50 px-3 py-2.5 text-[11px] font-medium leading-5 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {warehouseError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Daily Target Progress Ring */}
        <div className="relative hidden md:flex items-center gap-2 group" ref={targetRef}>
          <button
            type="button"
            onDoubleClick={() => {
              setTargetInputValue(String(dailyTarget));
              setTargetInputOpen(true);
            }}
            className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 transition-colors hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            title="هدف المبيعات اليومي (انقر مرتين للتعديل)"
          >
            <svg className="w-6 h-6 transform -rotate-90">
              <circle
                cx="12"
                cy="12"
                r="9"
                className="text-slate-200 dark:text-zinc-700"
                strokeWidth="2.5"
                stroke="currentColor"
                fill="transparent"
              />
              <circle
                cx="12"
                cy="12"
                r="9"
                className="text-emerald-300 transition-all duration-500"
                strokeWidth="2.5"
                strokeDasharray={2 * Math.PI * 9}
                strokeDashoffset={2 * Math.PI * 9 * (1 - targetPercent / 100)}
                strokeLinecap="round"
                stroke="currentColor"
                fill="transparent"
              />
            </svg>
            <span className="absolute text-[8px] font-bold text-slate-600 dark:text-zinc-300">{targetPercent}%</span>
          </button>
          
          <div className="absolute top-full right-0 mt-2 p-2.5 w-60 glass-modal rounded-xl shadow-xl z-50 text-[11px] leading-relaxed hidden group-hover:block pointer-events-none text-gray-800 dark:text-gray-100" dir="rtl">
            <div className="font-bold flex items-center gap-1.5 text-primary-500 mb-1">
              <Target className="w-3.5 h-3.5" />
              <span>هدف المبيعات اليومي</span>
            </div>
            <div>مبيعات اليوم: <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(todaySales)}</span></div>
            <div>الهدف الحالي: <span className="font-bold text-gray-600 dark:text-gray-300">{formatCurrency(dailyTarget)}</span></div>
            <div className="text-[9px] text-gray-400 mt-1">انقر مرتين على الدائرة لتحديث الهدف</div>
          </div>

          {targetInputOpen && (
            <div className="absolute top-full right-0 mt-2 p-3 w-56 glass-modal rounded-xl shadow-2xl z-50 text-gray-800 dark:text-gray-100" dir="rtl">
              <form onSubmit={handleUpdateTarget} className="space-y-2">
                <label className="block text-[10px] font-bold text-gray-400">تحديث الهدف اليومي (ج.م)</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    className="flex-1 px-2.5 py-1 text-xs bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none"
                    value={targetInputValue}
                    onChange={(e) => setTargetInputValue(e.target.value)}
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="px-3 py-1 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-xs font-bold"
                  >
                    حفظ
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Global Search Bar (Desktop) */}
      <div className="relative mx-4 hidden max-w-xl flex-1 md:block xl:mx-8" ref={searchRef}>
        <div className="relative">
          <input
            type="text"
            placeholder="البحث السريع (منتج، عميل، فاتورة)..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-10 text-xs text-slate-800 outline-none transition-all placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-400 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-600 dark:focus:border-primary-600 dark:focus:bg-zinc-950"
          />
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          {searchLoading ? (
            <Loader2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary-500" />
          ) : (
            <span className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-400 dark:border-zinc-700 dark:bg-zinc-800 xl:inline">
              بحث
            </span>
          )}
        </div>
        {/* Search Results Dropdown */}
        {searchOpen && searchQuery.trim() && (
          <div className="absolute top-full right-0 left-0 mt-2 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700/50 z-50 max-h-[380px] overflow-y-auto p-2 space-y-3" dir="rtl">
            {searchLoading && (
              <div className="flex items-center justify-center py-6 gap-2 text-xs text-gray-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري البحث...</span>
              </div>
            )}
            {!searchLoading && searchResults.products.length === 0 && searchResults.clients.length === 0 && searchResults.invoices.length === 0 && (
              <div className="text-center py-6 text-xs text-gray-400">لا توجد نتائج مطابقة</div>
            )}
            {!searchLoading && renderSearchResults()}
          </div>
        )}
      </div>

      <div className="flex-1 md:hidden" />

      <div className="flex items-center gap-1 sm:gap-2">

        {/* Scanner Active Badge */}
        <div
          className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300 sm:flex"
          title="قارئ الباركود نشط"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse-glow flex-shrink-0" />
          <span className="text-xs font-medium whitespace-nowrap">الماسح نشط</span>
        </div>

        {/* Mobile Search Button */}
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          className="touch-manipulation rounded-xl p-2.5 text-slate-600 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800 md:hidden"
          aria-label="بحث"
        >
          <Search className="w-5 h-5" />
        </button>

        {/* Calculator Button */}
        <button
          type="button"
          onClick={() => setCalcOpen((o) => !o)}
          className={cn(
            "touch-manipulation rounded-xl p-2.5 text-slate-600 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
            calcOpen && "bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300"
          )}
          aria-label="الحاسبة السريعة"
        >
          <CalculatorIcon className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={toggleDark}
          className="touch-manipulation rounded-xl p-2.5 text-slate-600 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          aria-label={dark ? 'وضع فاتح' : 'وضع داكن'}
        >
          {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((o) => !o)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl p-1 text-slate-700 transition-colors hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-primary-500 to-indigo-600 text-xs font-bold text-white ring-2 ring-primary-100 dark:ring-zinc-800">
              {((user?.display_name || user?.email || 'U').trim().substring(0, 1).toUpperCase())}
            </div>
            <span className="hidden sm:inline text-sm truncate max-w-[120px] md:max-w-[180px] font-semibold">
              {user?.display_name || user?.email}
            </span>
          </button>
          <div
            className={cn(
              'absolute top-full left-0 mt-3 py-1.5 w-56 max-w-[calc(100vw-2rem)] glass-modal rounded-2xl shadow-2xl z-50',
              'transition-all origin-top-left',
              userMenuOpen ? 'scale-100 opacity-100' : 'scale-95 opacity-0 pointer-events-none'
            )}
          >
            <div className="px-3 py-2 border-b border-gray-100/50 dark:border-gray-700/50 mb-1 sm:hidden">
              <p className="text-xs font-bold text-gray-500 uppercase">المستخدم</p>
              <p className="text-sm font-semibold truncate">{user?.display_name || user?.email}</p>
            </div>
            {canViewFinancials(user?.role) && (
              <Link
                to="/settings"
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-gray-50/70 dark:hover:bg-gray-700/50 transition-colors rounded-xl mx-1"
                onClick={() => setUserMenuOpen(false)}
              >
                <Settings className="w-4 h-4 text-gray-400" />
                <span>الإعدادات</span>
              </Link>
            )}
            <button
              type="button"
              className="flex items-center gap-3 w-full px-4 py-3 text-sm font-medium hover:bg-red-50/70 dark:hover:bg-red-900/20 text-red-600 dark:text-red-400 transition-colors text-right rounded-xl mx-1"
              onClick={() => {
                logout()
                setUserMenuOpen(false)
              }}
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </div>
    </header>

    {/* Mobile Search Modal */}
    {mobileSearchOpen && (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm md:hidden flex justify-center pt-16 px-4">
        <div className="bg-white dark:bg-gray-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]" ref={mobileSearchRef}>
          <div className="flex items-center border-b border-gray-100 dark:border-gray-700/50 p-3 gap-2">
            <Search className="w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="البحث عن منتج، عميل، فاتورة..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 bg-transparent text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none text-sm"
              autoFocus
              dir="rtl"
            />
            {searchLoading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
            <button 
              type="button" 
              onClick={() => { setMobileSearchOpen(false); setSearchQuery(''); }}
              className="text-xs text-red-500 hover:text-red-700 dark:hover:text-red-400 font-bold px-2"
            >
              إغلاق
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-3 text-gray-800 dark:text-gray-100">
            {searchLoading && (
              <div className="flex items-center justify-center py-8 gap-2 text-sm text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>جاري البحث...</span>
              </div>
            )}
            {!searchLoading && searchQuery.trim() && searchResults.products.length === 0 && searchResults.clients.length === 0 && searchResults.invoices.length === 0 && (
              <div className="text-center py-8 text-xs text-gray-400">لا توجد نتائج مطابقة</div>
            )}
            {!searchLoading && renderSearchResults()}
          </div>
        </div>
      </div>
    )}

    {calcOpen && <Calculator onClose={() => setCalcOpen(false)} />}
    </>
  )
}

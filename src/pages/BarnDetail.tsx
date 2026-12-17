import { useParams, Link, useNavigate } from 'react-router-dom'
import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, ArrowLeft, FileSpreadsheet, Pencil, Trash2, RotateCcw } from 'lucide-react'
import { getBarn, updateBarn, deleteBarn, getBarnBalance } from '@/api/barns'
import { getBarnBillingCycles, startBarnBillingCycle, endBarnBillingCycle, closeAndStartBarnBillingCycle } from '@/api/barnBillingCycles'
import AddBarnModal from '@/components/AddBarnModal'
import BarnDebtReallocationModal from '@/components/BarnDebtReallocationModal'
import { getPayments } from '@/api/payments'
import { formatCurrency, localISODate, formatDate } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { canViewFinancials } from '@/lib/roles'

export default function BarnDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const showFinancials = canViewFinancials(useAuthStore((s) => s.user?.role))
  const [cycleStartDate, setCycleStartDate] = useState(() => localISODate())
  const [cycleEndDate, setCycleEndDate] = useState(() => localISODate())
  const [cycleNotice, setCycleNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [reallocationOpen, setReallocationOpen] = useState(false)
  const [reallocationNotice, setReallocationNotice] = useState('')
  const [cyclesHistoryOpen, setCyclesHistoryOpen] = useState(false)

  // Period / Cycle Filter States
  const [filterMode, setFilterMode] = useState<'all' | 'custom' | 'cycle'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [selectedCycleId, setSelectedCycleId] = useState('')

  const { data: barn, isLoading } = useQuery({
    queryKey: ['barn', id],
    queryFn: () => getBarn(id!),
    enabled: !!id,
  })

  // Fetch Barn Balance Stats (optionally filtered by dates or billing cycle)
  const { data: balanceData } = useQuery({
    queryKey: ['barn', id, 'balance', filterMode, fromDate, toDate, selectedCycleId],
    queryFn: () =>
      getBarnBalance(id!, {
        from: filterMode === 'custom' ? fromDate : undefined,
        to: filterMode === 'custom' ? toDate : undefined,
        cycle_id: filterMode === 'cycle' && selectedCycleId ? Number(selectedCycleId) : undefined,
      }),
    enabled: !!id && showFinancials,
  })

  const updateBarnMutation = useMutation({
    mutationFn: (body: { name: string; initial_debt: number }) => updateBarn(id!, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['barn', id] })
      if (barn?.client_id) {
        queryClient.invalidateQueries({ queryKey: ['client', barn.client_id, 'barns'] })
      }
      setEditOpen(false)
    },
  })

  const deleteBarnMutation = useMutation({
    mutationFn: () => deleteBarn(id!),
    onSuccess: () => {
      if (barn?.client_id) {
        queryClient.invalidateQueries({ queryKey: ['client', barn.client_id, 'barns'] })
        navigate(`/clients/${barn.client_id}`)
      } else {
        navigate('/')
      }
    },
  })

  const handleDeleteBarn = () => {
    if (window.confirm('هل أنت متأكد من حذف هذا العنبر؟')) {
      deleteBarnMutation.mutate()
    }
  }



  const {
    data: cyclesPayload,
    isError: cyclesQueryError,
    error: cyclesQueryErr,
  } = useQuery({
    queryKey: ['barn', id, 'billing-cycles'],
    queryFn: () => getBarnBillingCycles(id!),
    enabled: !!id && showFinancials,
    retry: 1,
  })
  const billingCycles = cyclesPayload?.data ?? []
  const openCycleId = cyclesPayload?.open_cycle_id ?? null
  const openCycle = openCycleId != null ? billingCycles.find((c) => c.id === openCycleId) : undefined

  const startCycleMutation = useMutation({
    mutationFn: () => startBarnBillingCycle(id!, { started_at: cycleStartDate }),
    onSuccess: () => {
      setCycleNotice({ type: 'success', text: 'تم بدء الدورة بنجاح.' })
      queryClient.invalidateQueries({ queryKey: ['barn', id, 'billing-cycles'] })
      queryClient.invalidateQueries({ queryKey: ['barn', id] })
    },
    onError: (e: Error) => {
      setCycleNotice({ type: 'error', text: e.message || 'تعذر بدء الدورة' })
    },
  })
  const endCycleMutation = useMutation({
    mutationFn: () => endBarnBillingCycle(id!, { ended_at: cycleEndDate }),
    onSuccess: () => {
      setCycleNotice({ type: 'success', text: 'تم إغلاق الدورة وحفظ الرصيد الختامي.' })
      queryClient.invalidateQueries({ queryKey: ['barn', id, 'billing-cycles'] })
      queryClient.invalidateQueries({ queryKey: ['barn', id] })
    },
    onError: (e: Error) => {
      setCycleNotice({ type: 'error', text: e.message || 'تعذر إغلاق الدورة' })
    },
  })

  const closeAndStartMutation = useMutation({
    mutationFn: () => closeAndStartBarnBillingCycle(id!, { ended_at: cycleEndDate, new_started_at: cycleEndDate }),
    onSuccess: () => {
      setCycleNotice({ type: 'success', text: 'تم إغلاق الدورة وبدء دورة جديدة بنجاح.' })
      queryClient.invalidateQueries({ queryKey: ['barn', id, 'billing-cycles'] })
      queryClient.invalidateQueries({ queryKey: ['barn', id] })
    },
    onError: (e: Error) => {
      setCycleNotice({ type: 'error', text: e.message || 'تعذر إغلاق وبدء الدورة' })
    },
  })

  // Calculate cycle age for long-cycle warning
  const cycleAgeDays = useMemo(() => {
    if (!openCycle) return 0
    const start = new Date(openCycle.started_at)
    const now = new Date()
    return Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  }, [openCycle])

  const { data: discountsData, isLoading: isDiscountsLoading } = useQuery({
    queryKey: ['barn', id, 'discounts'],
    queryFn: () => getPayments({ barn_id: Number(id), payment_method: 'discount', limit: 20 }),
    enabled: !!id && showFinancials,
  })
  const barnDiscounts = discountsData?.data ?? []

  if (!id) return null
  if (isLoading || !barn)
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-48 bg-gray-200 dark:bg-gray-700 rounded" />
        <div className="h-24 bg-gray-200 dark:bg-gray-700 rounded" />
      </div>
    )

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <Link to={`/clients/${barn.client_id}`} className="hover:underline">
          العميل
        </Link>
        <ArrowRight className="w-4 h-4" />
        <span className="text-gray-900 dark:text-gray-100 font-medium">
          {barn.name}
        </span>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-bold">{barn.name}</h1>
        <div className="flex flex-wrap gap-2">
          {showFinancials && (
            <>
              <Link
                to={`/barns/${id}/account-statement`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 font-medium text-sm"
              >
                <FileSpreadsheet className="w-4 h-4" />
                كشف حساب العنبر
              </Link>
              <button type="button" onClick={() => setReallocationOpen(true)} className="px-4 py-2 rounded-lg bg-primary-600 text-white font-medium text-sm">
                إحلال العنبر
              </button>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 font-medium text-sm"
              >
                <Pencil className="w-4 h-4" />
                تعديل
              </button>
              <button
                type="button"
                onClick={handleDeleteBarn}
                disabled={deleteBarnMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 font-medium text-sm disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                حذف
              </button>
            </>
          )}
        </div>
      </div>
      
      {reallocationNotice && <p role="status" className="p-3 rounded-lg bg-emerald-50 text-emerald-700">{reallocationNotice}</p>}
      {showFinancials && reallocationOpen && <BarnDebtReallocationModal barn={barn} onClose={() => setReallocationOpen(false)} onSaved={operationId => {
        setReallocationOpen(false)
        setReallocationNotice(`تم إحلال مديونية العنبر بنجاح — عملية #${operationId}.`)
      }} />}
      <AddBarnModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        hideInitialDebt={!showFinancials}
        initialValues={{
          name: barn.name,
          initial_debt: barn.initial_debt || 0,
        }}
        onSubmit={async (data) => {
          await updateBarnMutation.mutateAsync({
            name: data.name,
            ...(showFinancials ? { initial_debt: data.initial_debt } : {}),
          } as any)
        }}
      />

      {showFinancials && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {/* Period & Profit Filter Card */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-gray-800 dark:text-gray-200">تصفية فترة الربح</h3>
              <select
                value={filterMode}
                onChange={(e) => {
                  const mode = e.target.value as 'all' | 'custom' | 'cycle'
                  setFilterMode(mode)
                  if (mode === 'all') {
                    setSelectedCycleId('')
                    setFromDate('')
                    setToDate('')
                  } else if (mode === 'cycle') {
                    setFromDate('')
                    setToDate('')
                    if (openCycleId) setSelectedCycleId(String(openCycleId))
                    else if (billingCycles.length > 0) setSelectedCycleId(String(billingCycles[0].id))
                  } else {
                    setSelectedCycleId('')
                    setFromDate(localISODate())
                    setToDate(localISODate())
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium focus:ring-2 focus:ring-primary-500 outline-none"
              >
                <option value="all">كل الأوقات</option>
                <option value="cycle">الدورة المحاسبية</option>
                <option value="custom">فترة مخصصة</option>
              </select>
            </div>

            {filterMode === 'cycle' && (
              <div className="space-y-2">
                <label className="block text-xs text-gray-500">اختر الدورة</label>
                <select
                  value={selectedCycleId}
                  onChange={(e) => {
                    setSelectedCycleId(e.target.value)
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="">— اختر الدورة —</option>
                  {billingCycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      دورة #{c.id} ({c.ended_at ? 'مغلقة' : 'مفتوحة'})
                    </option>
                  ))}
                </select>
                {selectedCycleId && (() => {
                  const selectedCycle = billingCycles.find((c) => String(c.id) === selectedCycleId)
                  if (!selectedCycle) return null
                  return (
                    <div className="text-xs text-gray-500">
                      الفترة: {formatDate(selectedCycle.started_at)}
                      {selectedCycle.ended_at ? ` إلى ${formatDate(selectedCycle.ended_at)}` : ' (مستمرة حتى اليوم)'}
                    </div>
                  )
                })()}
              </div>
            )}

            {filterMode === 'custom' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">من تاريخ</label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:ring-2 focus:ring-primary-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">إلى تاريخ</label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:ring-2 focus:ring-primary-500 outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Billing Cycle Management Card */}
          <div className="p-4 rounded-xl border border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-950/20 space-y-3">
            <h2 className="text-lg font-semibold mb-2">الدورة المحاسبية</h2>
            {cyclesQueryError && (
              <div className="mb-3 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200 text-sm">
                {cyclesQueryErr instanceof Error
                  ? cyclesQueryErr.message
                  : 'تعذر تحميل بيانات الدورات. تأكد من تشغيل الخادم وأنك مسجّل الدخول.'}
              </div>
            )}
            {cycleNotice && (
              <div
                className={
                  cycleNotice.type === 'success'
                    ? 'mb-3 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-900 dark:text-emerald-100 text-sm'
                    : 'mb-3 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200 text-sm'
                }
                role="status"
              >
                {cycleNotice.text}
              </div>
            )}
            {openCycle ? (
              <div className="space-y-3">
                <div className="text-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      دورة مفتوحة
                    </span>
                    <span className="text-gray-500 text-xs">من {openCycle.started_at.slice(0, 10)}</span>
                    <span className="text-gray-400 text-xs">({cycleAgeDays} يوم)</span>
                  </div>
                </div>

                {/* Financial Summary */}
                {balanceData && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[10px] text-gray-500 mb-0.5">رصيد افتتاحي</div>
                      <div className="text-sm font-bold text-gray-800 dark:text-gray-200">{formatCurrency(openCycle.carry_in)}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[10px] text-gray-500 mb-0.5">إجمالي الفواتير</div>
                      <div className="text-sm font-bold text-red-600 dark:text-red-400">{formatCurrency(balanceData.total_account ?? 0)}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[10px] text-gray-500 mb-0.5">إجمالي المدفوعات</div>
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(balanceData.total_paid ?? 0)}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[10px] text-gray-500 mb-0.5">الرصيد الحالي</div>
                      <div className={`text-sm font-bold ${(balanceData.balance ?? 0) > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {formatCurrency(balanceData.balance ?? 0)}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 items-end">
                  <div className="flex-1 min-w-[120px]">
                    <label className="block text-xs text-gray-500 mb-1">تاريخ إغلاق الدورة</label>
                    <input
                      type="date"
                      value={cycleEndDate}
                      onChange={(e) => setCycleEndDate(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={endCycleMutation.isPending}
                    onClick={() => {
                      setCycleNotice(null)
                      endCycleMutation.mutate()
                    }}
                    className="px-3 py-2 rounded-lg border border-amber-600 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-900/30 text-xs font-semibold disabled:opacity-50"
                  >
                    {endCycleMutation.isPending ? 'جاري…' : 'إنهاء الدورة'}
                  </button>
                  <button
                    type="button"
                    disabled={closeAndStartMutation.isPending}
                    onClick={() => {
                      setCycleNotice(null)
                      if (window.confirm('سيتم إغلاق الدورة الحالية وبدء دورة جديدة بالرصيد الختامي. متابعة؟')) {
                        closeAndStartMutation.mutate()
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-semibold disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {closeAndStartMutation.isPending ? 'جاري…' : 'إغلاق وبدء جديدة'}
                  </button>
                  <Link
                    to={`/barns/${id}/account-statement?cycleId=${openCycle.id}`}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-primary-600 text-white hover:bg-primary-700 text-xs font-semibold"
                  >
                    كشف الدورة
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 items-end">
                <div className="flex-1 min-w-[120px]">
                  <label className="block text-xs text-gray-500 mb-1">تاريخ بدء الدورة</label>
                  <input
                    type="date"
                    value={cycleStartDate}
                    onChange={(e) => setCycleStartDate(e.target.value)}
                    className="px-2 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={startCycleMutation.isPending}
                  onClick={() => {
                    setCycleNotice(null)
                    startCycleMutation.mutate()
                  }}
                  className="px-3 py-2 rounded-lg bg-primary-600 text-white hover:bg-primary-700 text-xs font-semibold disabled:opacity-50"
                >
                  {startCycleMutation.isPending ? 'جاري الحفظ…' : 'بدء دورة'}
                </button>
              </div>
            )}
            {billingCycles.length > 0 && (
              <details
                className="mt-3 text-sm"
                onToggle={(e) => setCyclesHistoryOpen((e.target as HTMLDetailsElement).open)}
              >
                <summary className="cursor-pointer text-primary-600 dark:text-primary-400 font-medium list-none [&::-webkit-details-marker]:hidden flex items-center gap-1.5 select-none w-fit">
                  <span>سجل الدورات السابقة ({billingCycles.length})</span>
                  <span className="text-[10px] transition-transform duration-200">
                    {cyclesHistoryOpen ? '▼' : '◀'}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 text-gray-600 dark:text-gray-400 max-h-24 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
                  {billingCycles.map((c) => (
                    <li key={c.id} className="py-1 flex items-center justify-between flex-wrap gap-1">
                      <span>
                        دورة #{c.id}: {c.started_at.slice(0, 10)} —{' '}
                        {c.ended_at ? c.ended_at.slice(0, 10) : 'مفتوحة'}
                        {c.carryover_out != null && (
                          <span className="mr-2"> — ختامي: {formatCurrency(c.carryover_out)}</span>
                        )}
                      </span>
                      <div className="flex gap-2">
                        <Link
                          to={`/barns/${id}/account-statement?cycleId=${c.id}`}
                          className="text-primary-600 dark:text-primary-400 hover:underline font-bold"
                        >
                          كشف
                        </Link>
                        {c.ended_at && (
                          <Link
                            to={`/barns/${id}/account-statement?afterCycleId=${c.id}`}
                            className="text-primary-600 dark:text-primary-400 hover:underline font-bold"
                          >
                            بعد الدورة
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">إجمالي الفواتير</p>
          <p className="text-xl font-bold mt-1">{barn.total_invoices}</p>
        </div>
        {showFinancials && (
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex flex-col justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
                {filterMode !== 'all' ? 'الربح للفترة المحددة' : 'إجمالي الربح'}
              </p>
              <p className="text-xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                {formatCurrency(filterMode !== 'all' ? (balanceData?.profit ?? 0) : (balanceData?.profit ?? barn.total_profit ?? 0))}
              </p>
            </div>
            {filterMode !== 'all' && (
              <span className="text-[10px] text-gray-400 mt-2">
                {filterMode === 'cycle'
                  ? `للدورة #${selectedCycleId}`
                  : `من ${fromDate || '—'} إلى ${toDate || '—'}`}
              </span>
            )}
          </div>
        )}
        {showFinancials && (
          <>
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              <p className="text-sm text-gray-500 dark:text-gray-400">الحساب (قبل الإحلال)</p>
              <p className="text-xl font-bold mt-1 text-gray-900 dark:text-white">
                {formatCurrency(balanceData?.total_account ?? barn.total_account ?? 0)}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              <p className="text-sm text-gray-500 dark:text-gray-400">السداد</p>
              <p className="text-xl font-bold mt-1 text-blue-600 dark:text-blue-400">
                {formatCurrency(balanceData?.total_paid ?? barn.total_paid ?? 0)}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              <p className="text-sm text-gray-500 dark:text-gray-400">المديونية</p>
              <p className="text-xl font-bold mt-1 text-red-600 dark:text-red-400">
                {formatCurrency(balanceData?.balance ?? barn.balance ?? 0, 4)}
              </p>
            </div>
          </>
        )}
      </div>
      {showFinancials && (
        <>
          <p className="text-gray-500 dark:text-gray-400">
            قائمة الفواتير والسداد لهذا العنبر يمكن عرضها من كشف الحساب أو سجل الفواتير.
          </p>

          <div className="mt-8 space-y-4">
            <div className="flex items-center justify-between mb-2 bg-gray-50/50 dark:bg-gray-800/30 p-3 rounded-xl border border-gray-100 dark:border-gray-700/50">
              <h2 className="text-lg font-bold text-gray-800 dark:text-gray-200">الخصومات المسجلة لهذا العنبر</h2>
            </div>
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden shadow-sm">
              {isDiscountsLoading ? (
                <div className="p-4 space-y-2">
                  {[1, 2].map((i) => (
                    <div key={i} className="h-10 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                  ))}
                </div>
              ) : barnDiscounts.length === 0 ? (
                <p className="p-6 text-center text-gray-500 dark:text-gray-400">
                  لا توجد خصومات مسجّلة لهذا العنبر.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50 text-gray-700 dark:text-gray-300">
                        <th className="text-right py-3 px-4 font-semibold">التاريخ</th>
                        <th className="text-right py-3 px-4 font-semibold">قيمة الخصم</th>
                        <th className="text-right py-3 px-4 font-semibold">ملاحظات / السبب</th>
                        <th className="text-right py-3 px-4 w-24"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {barnDiscounts.map((p) => (
                        <tr
                          key={p.id}
                          className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors"
                        >
                          <td className="py-2.5 px-4 text-gray-600 dark:text-gray-400">{formatDate(p.payment_date)}</td>
                          <td className="py-2.5 px-4 font-bold text-red-600 dark:text-red-400">
                            {formatCurrency(p.amount)}
                          </td>
                          <td className="py-2.5 px-4 text-gray-700 dark:text-gray-300 max-w-xs truncate" title={p.notes || ''}>
                            {p.notes || <span className="text-gray-400">—</span>}
                          </td>
                          <td className="py-2.5 px-4">
                            <Link
                              to={`/payments/${p.id}`}
                              className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline font-medium text-sm"
                            >
                              عرض
                              <ArrowLeft className="w-4 h-4" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

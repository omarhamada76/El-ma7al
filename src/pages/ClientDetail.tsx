import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, Phone, MessageCircle, Plus, ArrowRight, ArrowLeft, Pencil, Trash2, Search, Archive, ArchiveRestore } from 'lucide-react'
import { getClient, getClientBarns, getClientBalance, updateClient, deleteClient } from '@/api/clients'
import { createBarn, updateBarn } from '@/api/barns'
import { getPayments } from '@/api/payments'
import { formatCurrency, formatDate, localISODate } from '@/lib/utils'
import { cn } from '@/lib/utils'
import AddBarnModal from '@/components/AddBarnModal'
import AddClientModal from '@/components/AddClientModal'
import { useAuthStore } from '@/stores/auth'
import { canViewFinancials } from '@/lib/roles'

export default function ClientDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const role = useAuthStore((s) => s.user?.role)
  const showFinancials = canViewFinancials(role)
  const [editOpen, setEditOpen] = useState(false)
  const createBarnMutation = useMutation({
    mutationFn: ({ name, initial_debt }: { name: string; initial_debt: number }) =>
      createBarn(id!, { name, initial_debt }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['client', id, 'barns'] })
    },
  })
  const [addBarnOpen, setAddBarnOpen] = useState(false)
  const [editBarn, setEditBarn] = useState<{ id: number; name: string; initial_debt: number } | null>(null)
  const [barnSearch, setBarnSearch] = useState('')
  const [showArchivedBarns, setShowArchivedBarns] = useState(false)
  const archiveBarnMutation = useMutation({
    mutationFn: ({ barnId, archived }: { barnId: number; archived: boolean }) =>
      updateBarn(String(barnId), { archived }),
    onSuccess: async (barn) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['client', id, 'barns'] }),
        queryClient.invalidateQueries({ queryKey: ['barn', String(barn.id)] }),
        queryClient.invalidateQueries({ queryKey: ['barns'] }),
      ])
    },
  })
  
  const { data: discountsData, isLoading: isDiscountsLoading } = useQuery({
    queryKey: ['client', id, 'discounts'],
    queryFn: () => getPayments({ client_id: Number(id), payment_method: 'discount', limit: 20 }),
    enabled: !!id && showFinancials,
  })
  const clientDiscounts = discountsData?.data ?? []
  
  const updateBarnMutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: { name: string; initial_debt: number } }) =>
      updateBarn(String(id), body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['client', id, 'barns'] })
      queryClient.invalidateQueries({ queryKey: ['client', id, 'balance'] }) // Aggregation might change
    },
  })
  const updateClientMutation = useMutation({
    mutationFn: (body: Parameters<typeof updateClient>[1]) => updateClient(id!, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['client', id] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
      setEditOpen(false)
    },
  })
  const deleteClientMutation = useMutation({
    mutationFn: () => deleteClient(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] })
      navigate('/clients')
    },
  })
  const handleDeleteClient = () => {
    if (window.confirm('هل أنت متأكد من حذف هذا العميل؟')) deleteClientMutation.mutate()
  }
  const { data: client, isLoading } = useQuery({
    queryKey: ['client', id],
    queryFn: () => getClient(id!),
    enabled: !!id,
  })
  const { data: barns = [] } = useQuery({
    queryKey: ['client', id, 'barns'],
    queryFn: () => getClientBarns(id!),
    enabled: !!id,
  })
  // Period Filter States
  const [filterMode, setFilterMode] = useState<'all' | 'custom'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  // Fetch Balanced Stats
  const { data: balanceData } = useQuery({
    queryKey: ['client', id, 'balance', filterMode, fromDate, toDate],
    queryFn: () =>
      getClientBalance(id!, {
        from: filterMode === 'custom' ? fromDate : undefined,
        to: filterMode === 'custom' ? toDate : undefined,
      }),
    enabled: !!id && showFinancials,
  })
  
  const archivedBarnCount = barns.filter((barn) => barn.archived_at).length
  const visibleBarns = barns.filter((barn) => Boolean(barn.archived_at) === showArchivedBarns)
  const filteredBarns = visibleBarns.filter((barn) =>
    barn.name.toLowerCase().includes(barnSearch.toLowerCase())
  )

  const stats = balanceData ?? {
    total_account: client?.initial_debt ?? 0,
    total_paid: 0,
    balance: client?.initial_debt ?? 0,
  }

  if (!id) return null
  if (isLoading || !client)
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-48 bg-gray-200 dark:bg-gray-700 rounded" />
        <div className="h-32 bg-gray-200 dark:bg-gray-700 rounded" />
      </div>
    )

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold truncate">{client.name}</h1>
          {client.phone && (
            <p className="text-gray-500 dark:text-gray-400 flex items-center gap-2 mt-1">
              <Phone className="w-4 h-4 shrink-0" />
              <a href={`tel:${client.phone}`} className="hover:underline">
                {client.phone}
              </a>
              <a
                href={`sms:${client.phone}`}
                className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700"
                aria-label="رسالة"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {showFinancials && (
            <Link
              to={`/clients/${id}/account-statement`}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 font-medium"
            >
              <FileSpreadsheet className="w-4 h-4" />
              كشف الحساب
            </Link>
          )}
          {showFinancials && (
            <>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 font-medium"
              >
                <Pencil className="w-4 h-4" />
                تعديل
              </button>
              <button
                type="button"
                onClick={handleDeleteClient}
                disabled={deleteClientMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 font-medium disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                حذف
              </button>
            </>
          )}
        </div>
      </div>
      <AddClientModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        hideInitialDebt={!showFinancials}
        initialValues={{
          name: client.name,
          phone: client.phone ?? '',
          location: client.location ?? '',
          initial_debt: client.initial_debt,
        }}
        onSubmit={async (data) => {
          await updateClientMutation.mutateAsync({
            name: data.name,
            phone: data.phone || null,
            location: data.location || null,
            ...(showFinancials ? { initial_debt: data.initial_debt } : {}),
          })
        }}
      />

      {showFinancials && (
        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 space-y-4 max-w-md mb-6">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-800 dark:text-gray-200">تصفية فترة الربح</h3>
            <select
              value={filterMode}
              onChange={(e) => {
                const mode = e.target.value as 'all' | 'custom'
                setFilterMode(mode)
                if (mode === 'all') {
                  setFromDate('')
                  setToDate('')
                } else {
                  setFromDate(localISODate())
                  setToDate(localISODate())
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium focus:ring-2 focus:ring-primary-500 outline-none"
            >
              <option value="all">كل الأوقات</option>
              <option value="custom">فترة مخصصة</option>
            </select>
          </div>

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
      )}

      {showFinancials && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <p className="text-sm text-gray-500 dark:text-gray-400">حساب العميل (إجمالي المسحوبات)</p>
            <p className="text-2xl font-bold mt-1">{formatCurrency(stats.total_account)}</p>
          </div>
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <p className="text-sm text-gray-500 dark:text-gray-400">إجمالي السداد</p>
            <p className="text-2xl font-bold mt-1 text-blue-600 dark:text-blue-400">{formatCurrency(stats.total_paid)}</p>
          </div>
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 relative group">
            <p className="text-sm text-gray-500 dark:text-gray-400">المديونية (المبلغ المتبقي)</p>
            <p className="text-2xl font-bold mt-1 text-red-600 dark:text-red-400">{formatCurrency(stats.balance)}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
              <Link
                to={`/payments/new?client_id=${encodeURIComponent(id ?? '')}`}
                className="inline-flex items-center gap-1 text-sm text-primary-600 dark:text-primary-400 hover:underline"
              >
                <Plus className="w-4 h-4" /> تسجيل سداد
              </Link>
              <Link
                to={`/payments/new?client_id=${encodeURIComponent(id ?? '')}&method=discount`}
                className="inline-flex items-center gap-1 text-sm text-amber-600 dark:text-amber-500 hover:underline"
              >
                <Plus className="w-4 h-4" /> تسجيل خصم
              </Link>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex flex-col justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
                {filterMode !== 'all' ? 'الربح للفترة المحددة' : 'إجمالي الربح من العميل'}
              </p>
              <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                {formatCurrency(balanceData?.profit ?? client.total_profit ?? 0)}
              </p>
            </div>
            {filterMode !== 'all' && (
              <span className="text-[10px] text-gray-400 mt-2 font-medium">
                من {fromDate || '—'} إلى {toDate || '—'}
              </span>
            )}
          </div>
        </div>
      )}


      <div>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-3 bg-gray-50/50 dark:bg-gray-800/30 p-3 rounded-xl border border-gray-100 dark:border-gray-700/50">
          <div className="flex items-center gap-4 w-full sm:w-auto">
            <h2 className="text-lg font-bold text-gray-800 dark:text-gray-200 shrink-0">العنابر</h2>
            <div className="relative flex-1 sm:w-64 group">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-primary-500 transition-colors" />
              <input
                type="text"
                value={barnSearch}
                onChange={(e) => setBarnSearch(e.target.value)}
                placeholder="بحث باسم العنبر..."
                className="w-full pl-3 pr-9 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all outline-none"
              />
            </div>
          </div>
          {showFinancials && (
            <button
              type="button"
              onClick={() => setAddBarnOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white hover:bg-primary-700 font-bold shadow-sm transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              إضافة عنبر جديد
            </button>
          )}
        </div>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="عرض العنابر">
          {[
            { archived: false, label: 'العنابر النشطة', count: barns.length - archivedBarnCount },
            { archived: true, label: 'العنابر المؤرشفة', count: archivedBarnCount },
          ].map(({ archived, label, count }) => (
            <button
              key={label}
              type="button"
              aria-pressed={showArchivedBarns === archived}
              onClick={() => {
                setShowArchivedBarns(archived)
                setBarnSearch('')
                if (!archiveBarnMutation.isPending) archiveBarnMutation.reset()
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                showArchivedBarns === archived
                  ? 'border-primary-200 bg-primary-50 text-primary-700 dark:border-primary-800 dark:bg-primary-950 dark:text-primary-300'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'
              )}
            >
              {archived && <Archive className="h-4 w-4" aria-hidden="true" />}
              {label}
              <span className="tabular-nums">({count})</span>
            </button>
          ))}
        </div>
        {archiveBarnMutation.isError && (
          <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
            {archiveBarnMutation.error.message}
          </p>
        )}
        <AddBarnModal
          open={addBarnOpen || !!editBarn}
          onClose={() => {
            setAddBarnOpen(false)
            setEditBarn(null)
          }}
          initialValues={editBarn}
          hideInitialDebt={!showFinancials}
          onSubmit={async (d) => {
            if (editBarn) {
              await updateBarnMutation.mutateAsync({ id: editBarn.id, body: d })
              setEditBarn(null)
            } else {
              await createBarnMutation.mutateAsync({ name: d.name, initial_debt: d.initial_debt })
              setAddBarnOpen(false)
            }
          }}
        />
        {visibleBarns.length === 0 ? (
          <p className="text-gray-500 dark:text-gray-400 p-8 text-center rounded-xl border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50/30 dark:bg-gray-800/20">
            {showArchivedBarns ? 'لا توجد عنابر مؤرشفة لهذا العميل.' : 'لا توجد عنابر نشطة لهذا العميل.'}
          </p>
        ) : filteredBarns.length === 0 ? (
          <div className="text-center p-12 bg-gray-50 dark:bg-gray-800/40 rounded-2xl border-2 border-dashed border-gray-200 dark:border-gray-700">
            <Search className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 dark:text-gray-400 font-medium">لا توجد نتائج تطابق "{barnSearch}"</p>
            <button 
              onClick={() => setBarnSearch('')}
              className="mt-3 text-sm text-primary-600 hover:underline font-bold"
            >
              مسح البحث
            </button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredBarns.map((barn) => (
              <li key={barn.id} className="flex h-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white transition-colors hover:border-primary-500 dark:border-gray-700 dark:bg-gray-800">
                <Link
                  to={`/barns/${barn.id}`}
                  className="block flex-1 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{barn.name}</span>
                    <ArrowRight className="w-4 h-4 text-gray-400" />
                  </div>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    إجمالي الفواتير: {barn.total_invoices}
                    {showFinancials && (
                      <>
                        <span className="block mt-1 text-emerald-600 dark:text-emerald-400 text-xs text-left">
                          الربح: {formatCurrency(barn.total_profit)}
                        </span>
                        <span className="block mt-0.5 space-x-2 space-x-reverse text-[10px] leading-tight opacity-80 text-left">
                          <span className="text-gray-600 dark:text-gray-300">الحساب: {formatCurrency(barn.total_account)}</span>
                          <span>•</span>
                          <span className="text-blue-600 dark:text-blue-400">السداد: {formatCurrency(barn.total_paid)}</span>
                          <span>•</span>
                          <span className="text-red-600 dark:text-red-400">المديونية: {formatCurrency(barn.balance, 4)}</span>
                          {!!(barn.reallocated_in || barn.reallocated_out) && <span className="block text-violet-600 dark:text-violet-400">إحلال وارد: {formatCurrency(barn.reallocated_in ?? 0, 4)} — صادر: {formatCurrency(barn.reallocated_out ?? 0, 4)}</span>}
                        </span>
                      </>
                    )}
                  </p>
                </Link>
                {showFinancials && (
                  <div className="flex flex-wrap gap-2 border-t border-gray-100 px-4 py-2 dark:border-gray-700">
                    <button
                      type="button"
                      onClick={() => setEditBarn({
                        id: barn.id,
                        name: barn.name,
                        initial_debt: barn.initial_debt ?? 0,
                      })}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      تعديل العنبر
                    </button>
                    <button
                      type="button"
                      disabled={archiveBarnMutation.isPending}
                      onClick={() => archiveBarnMutation.mutate({ barnId: barn.id, archived: !barn.archived_at })}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-primary-700 hover:bg-primary-50 disabled:opacity-50 dark:text-primary-300 dark:hover:bg-primary-950"
                    >
                      {barn.archived_at
                        ? <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                        : <Archive className="h-4 w-4" aria-hidden="true" />}
                      {barn.archived_at ? 'إلغاء الأرشفة' : 'أرشفة العنبر'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {showFinancials && (
        <div className="mt-8">
          <div className="flex items-center justify-between mb-4 bg-gray-50/50 dark:bg-gray-800/30 p-3 rounded-xl border border-gray-100 dark:border-gray-700/50">
            <h2 className="text-lg font-bold text-gray-800 dark:text-gray-200">الخصومات المسجلة للعميل</h2>
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden shadow-sm">
            {isDiscountsLoading ? (
              <div className="p-4 space-y-2">
                {[1, 2].map((i) => (
                  <div key={i} className="h-10 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                ))}
              </div>
            ) : clientDiscounts.length === 0 ? (
              <p className="p-6 text-center text-gray-500 dark:text-gray-400">
                لا توجد خصومات مسجّلة لهذا العميل.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50 text-gray-700 dark:text-gray-300">
                      <th className="text-right py-3 px-4 font-semibold">التاريخ</th>
                      <th className="text-right py-3 px-4 font-semibold">العنبر</th>
                      <th className="text-right py-3 px-4 font-semibold">قيمة الخصم</th>
                      <th className="text-right py-3 px-4 font-semibold">ملاحظات / السبب</th>
                      <th className="text-right py-3 px-4 w-24"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientDiscounts.map((p) => (
                      <tr
                        key={p.id}
                        className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors"
                      >
                        <td className="py-2.5 px-4 text-gray-600 dark:text-gray-400">{formatDate(p.payment_date)}</td>
                        <td className="py-2.5 px-4">
                          {p.barn_id != null ? (
                            <Link
                              to={`/barns/${p.barn_id}`}
                              className="text-primary-600 dark:text-primary-400 hover:underline font-medium"
                            >
                              {p.barn_name ?? `#${p.barn_id}`}
                            </Link>
                          ) : (
                            <span className="text-gray-500 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded text-xs">عام / بدون تحديد عنبر</span>
                          )}
                        </td>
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
      )}
    </div>
  )
}

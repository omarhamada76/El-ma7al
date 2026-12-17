import { useQuery } from '@tanstack/react-query'
import { Plus, ArrowLeft, Search, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getPayments } from '@/api/payments'
import { formatCurrency, formatDate } from '@/lib/utils'
import PaymentMethodBadge from '@/components/PaymentMethodBadge'
import HistoryFilters from '@/components/HistoryFilters'
import HistoryPagination from '@/components/HistoryPagination'
import { useHistoryParams } from '@/hooks/useHistoryParams'

const PAGE_SIZE = 50

export default function Payments() {
  const { params, page, from, to, invalidRange, updateFilters, changePage } = useHistoryParams()
  const search = params.get('search') || ''
  const filters = { search: search.trim(), from, to, page, limit: PAGE_SIZE }
  const { data, isLoading, isError } = useQuery({
    queryKey: ['payments', filters],
    queryFn: () => getPayments(filters),
    enabled: !invalidRange,
  })
  const payments = data?.data ?? []
  const hasFilters = Boolean(search || from || to)
  const clearFilters = () => updateFilters({ search: '', from: '', to: '' })

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">سجل السداد</h1>
          {!invalidRange && data && (
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              عدد عمليات السداد: {data.total}
            </p>
          )}
        </div>
        <Link
          to="/payments/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary-600 to-primary-500 text-white hover:from-primary-700 hover:to-primary-600 shadow-sm shadow-primary-500/10 hover:shadow-primary-500/20 active:scale-[0.98] transition-all font-medium"
        >
          <Plus className="w-4 h-4" />
          تسجيل سداد
        </Link>
      </div>

      {/* Search + filter bar */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-full sm:flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={search}
            aria-label="بحث في سجل السداد"
            onChange={(e) => updateFilters({ search: e.target.value })}
            placeholder="بحث برقم السداد أو اسم العميل أو العنبر"
            className="w-full py-2.5 pr-10 pl-4 rounded-xl border border-gray-300 dark:border-gray-700/50 bg-white dark:bg-gray-800/50 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 text-sm transition-all"
          />
        </div>
        <HistoryFilters from={from} to={to} onChange={(key, value) => updateFilters({ [key]: value })} />
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700/50 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/70 transition-colors"
          >
            <X className="w-4 h-4" />
            مسح الفلاتر
          </button>
        )}
      </div>

      <div className="responsive-table-container">
        {invalidRange ? null : isError && !data ? (
          <p role="alert" className="p-8 text-center">تعذر تحميل سجل السداد.</p>
        ) : isLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-14 bg-gray-200 dark:bg-gray-700/40 rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : payments.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-gray-500 dark:text-gray-400 mb-2">
              {hasFilters ? 'لا توجد نتائج للبحث الحالي' : 'لا يوجد سداد مسجّل.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-sm text-primary-600 dark:text-primary-400 hover:underline"
              >
                مسح الفلاتر
              </button>
            )}
          </div>
        ) : (
          <table className="responsive-table">
            <thead>
              <tr>
                <th className="text-right">التاريخ</th>
                <th className="text-right">العميل</th>
                <th className="text-right">العنبر</th>
                <th className="text-right">المبلغ</th>
                <th className="text-right">طريقة السداد</th>
                <th className="w-24"></th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.payment_date)}</td>
                  <td className="font-medium">
                    {p.client_id ? (
                      <Link
                        to={`/clients/${p.client_id}`}
                        className="text-primary-600 dark:text-primary-400 hover:underline"
                      >
                        {p.client_name ?? `#${p.client_id}`}
                      </Link>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td>
                    {p.barn_id != null ? (
                      <Link
                        to={`/barns/${p.barn_id}`}
                        className="text-primary-600 dark:text-primary-400 hover:underline"
                      >
                        {p.barn_name ?? `#${p.barn_id}`}
                      </Link>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="font-bold text-gray-900 dark:text-gray-100">
                    {formatCurrency(p.amount)}
                  </td>
                  <td>
                    <PaymentMethodBadge method={p.payment_method} />
                  </td>
                  <td className="text-left">
                    <Link
                      to={`/payments/${p.id}`}
                      className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline font-medium"
                    >
                      عرض
                      <ArrowLeft className="w-4 h-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!invalidRange && data && (
          <HistoryPagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={changePage} />
        )}
      </div>
    </div>
  )
}

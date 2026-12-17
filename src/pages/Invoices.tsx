import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus, ArrowLeft } from 'lucide-react'
import { getInvoices } from '@/api/invoices'
import { getWarehouses } from '@/api/warehouses'
import { formatCurrency, formatDate } from '@/lib/utils'
import PaymentMethodBadge from '@/components/PaymentMethodBadge'
import HistoryFilters from '@/components/HistoryFilters'
import HistoryPagination from '@/components/HistoryPagination'
import { useHistoryParams } from '@/hooks/useHistoryParams'

const PAGE_SIZE = 50

export default function Invoices() {
  const { params, page, from, to, invalidRange, updateFilters, changePage } = useHistoryParams()
  const paymentMethodFilter = params.get('payment_method') || ''
  const warehouseId = Number(params.get('warehouse_id')) || undefined
  const search = params.get('search') || ''
  const unpaidOnly = params.get('unpaid') === '1'

  const { data: warehouses = [] } = useQuery({
    queryKey: ['warehouses'],
    queryFn: getWarehouses,
  })
  const filters = {
    payment_method: paymentMethodFilter,
    warehouse_id: warehouseId,
    search: search.trim(),
    from,
    to,
    unpaid: unpaidOnly,
    page,
    limit: PAGE_SIZE,
  }
  const { data, isLoading, isError } = useQuery({
    queryKey: ['invoices', filters],
    queryFn: () => getInvoices(filters),
    enabled: !invalidRange,
  })

  const invoices = data?.data ?? []

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-bold">سجل الفواتير</h1>
        <Link
          to="/invoices/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary-600 to-primary-500 text-white hover:from-primary-700 hover:to-primary-600 shadow-sm shadow-primary-500/10 hover:shadow-primary-500/20 active:scale-[0.98] transition-all font-medium"
        >
          <Plus className="w-4 h-4" />
          فاتورة جديدة
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <select
          value={paymentMethodFilter}
          onChange={(e) => updateFilters({ payment_method: e.target.value })}
          className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
        >
          <option value="">جميع الحالات</option>
          <option value="آجل">آجل</option>
          <option value="cash">كاش</option>
        </select>
        <select
          value={warehouseId ?? ''}
          onChange={(e) => updateFilters({ warehouse_id: e.target.value })}
          className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
        >
          <option value="">جميع المخازن</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name_ar}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="بحث في سجل الفواتير"
          value={search}
          onChange={(e) => updateFilters({ search: e.target.value })}
          placeholder="بحث برقم الفاتورة أو اسم العميل أو العنبر"
          className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 w-full sm:w-64 placeholder:text-gray-400 text-sm font-medium"
        />
        <HistoryFilters from={from} to={to} onChange={(key, value) => updateFilters({ [key]: value })} />
        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 cursor-pointer text-sm">
          <input
            type="checkbox"
            checked={unpaidOnly}
            onChange={(e) => updateFilters({ unpaid: e.target.checked ? '1' : '' })}
            className="rounded border-gray-400"
          />
          غير مسددة فقط
        </label>
        {(from || to || unpaidOnly) && (
          <button
            type="button"
            onClick={() => updateFilters({ from: '', to: '', unpaid: '' })}
            className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm"
          >
            مسح التاريخ والمتبقي
          </button>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
        {invalidRange ? null : isError && !data ? (
          <p role="alert" className="p-8 text-center">تعذر تحميل سجل الفواتير.</p>
        ) : isLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-14 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"
              />
            ))}
          </div>
        ) : invoices.length === 0 ? (
          <p className="p-8 text-center text-gray-500 dark:text-gray-400">
            {search || from || to || unpaidOnly || paymentMethodFilter || warehouseId ? 'لا توجد فواتير مطابقة للفلاتر.' : 'لا توجد فواتير في هذه الصفحة.'}
          </p>
        ) : (
          <div>
            {/* Mobile View: Card List */}
            <div className="grid grid-cols-1 gap-3 p-3 sm:hidden">
              {invoices.map((inv) => (
                <Link
                  key={inv.id}
                  to={`/invoices/${inv.id}`}
                  className="mobile-card"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-bold text-gray-900 dark:text-gray-100 text-base">#{inv.id}</p>
                      <p className="text-gray-500 dark:text-gray-400 text-xs">{formatDate(inv.created_at)}</p>
                    </div>
                    <PaymentMethodBadge method={inv.payment_method} className="rounded-full text-[10px]" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="min-w-0">
                      <p className="mobile-card-label">العميل</p>
                      <p className="mobile-card-value truncate">{inv.customer_name}</p>
                    </div>
                    <div>
                      <p className="mobile-card-label">العنبر</p>
                      <p className="mobile-card-value truncate text-gray-700 dark:text-gray-300">
                        {inv.barn_id ? (inv.barn_name ?? `#${inv.barn_id}`) : <span className="text-gray-400 dark:text-gray-600">—</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-between gap-4 pt-1">
                    <div>
                      <p className="mobile-card-label">المجموع</p>
                      <p className="mobile-card-value text-primary-600 dark:text-primary-400">{formatCurrency(inv.total_amount)}</p>
                    </div>
                    <div className="text-left">
                      <p className="mobile-card-label">المدفوع</p>
                      <p className="mobile-card-value">{formatCurrency(inv.paid_amount)}</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            {/* Desktop View: Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50">
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">#</th>
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">التاريخ</th>
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">العميل</th>
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">العنبر</th>
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">المجموع</th>
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">المدفوع</th>
                    <th className="text-right py-3.5 px-4 font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">النوع</th>
                    <th className="text-right py-3.5 px-4"></th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr
                      key={inv.id}
                      className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium">{inv.id}</td>
                      <td className="py-3 px-4 text-gray-500 dark:text-gray-400">{formatDate(inv.created_at)}</td>
                      <td className="py-3 px-4 font-medium">
                        {inv.client_id ? (
                          <Link
                            to={`/clients/${inv.client_id}`}
                            className="text-primary-600 dark:text-primary-400 hover:underline"
                          >
                            {inv.customer_name}
                          </Link>
                        ) : (
                          inv.customer_name
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {inv.barn_id ? (
                          <Link
                            to={`/barns/${inv.barn_id}`}
                            className="text-primary-600 dark:text-primary-400 hover:underline"
                          >
                            {inv.barn_name ?? `#${inv.barn_id}`}
                          </Link>
                        ) : (
                          <span className="text-gray-400 dark:text-gray-600">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-primary-600 dark:text-primary-400 font-bold">{formatCurrency(inv.total_amount)}</td>
                      <td className="py-3 px-4">{formatCurrency(inv.paid_amount)}</td>
                      <td className="py-3 px-4">
                        <PaymentMethodBadge method={inv.payment_method} className="rounded-full" />
                      </td>
                      <td className="py-3 px-4 text-left">
                        <Link
                          to={`/invoices/${inv.id}`}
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
            </div>
          </div>
        )}
        {!invalidRange && data && (
          <HistoryPagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={changePage} />
        )}
      </div>
    </div>
  )
}

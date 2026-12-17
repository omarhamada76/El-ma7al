import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { getDashboardStats } from '@/api/dashboard'
import DashboardCharts from '@/components/dashboard/DashboardCharts'
import DashboardKpiGrid from '@/components/dashboard/DashboardKpiGrid'
import { useAuthStore } from '@/stores/auth'
import { canViewFinancials } from '@/lib/roles'
import { localISODate } from '@/lib/utils'

export default function Reports() {
  const role = useAuthStore((s) => s.user?.role)
  const showFinancials = canViewFinancials(role)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['dashboard', 'stats', from, to],
    queryFn: () => getDashboardStats({ from, to }),
  })

  const setPreset = (preset: 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'prevMonth') => {
    const today = new Date()
    switch (preset) {
      case 'today': {
        const dStr = localISODate(today)
        setFrom(dStr)
        setTo(dStr)
        break
      }
      case 'yesterday': {
        const yesterday = new Date(Date.now() - 86400000)
        const dStr = localISODate(yesterday)
        setFrom(dStr)
        setTo(dStr)
        break
      }
      case 'last7': {
        const sevenDaysAgo = new Date(Date.now() - 6 * 86400000)
        setFrom(localISODate(sevenDaysAgo))
        setTo(localISODate(today))
        break
      }
      case 'thisMonth': {
        const firstDay = new Date(today.getFullYear(), today.getMonth(), 1)
        setFrom(localISODate(firstDay))
        setTo(localISODate(today))
        break
      }
      case 'prevMonth': {
        const firstDayPrev = new Date(today.getFullYear(), today.getMonth() - 1, 1)
        const lastDayPrev = new Date(today.getFullYear(), today.getMonth(), 0)
        setFrom(localISODate(firstDayPrev))
        setTo(localISODate(lastDayPrev))
        break
      }
    }
  }

  const handlePrint = () => {
    document.body.classList.add('printing-report')
    window.print()
    setTimeout(() => {
      document.body.classList.remove('printing-report')
    }, 500)
  }

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">التقارير</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 no-print">
            نظرة عامة على الأداء والمؤشرات والتحليلات التفصيلية
          </p>
        </div>
        
        {showFinancials && (
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary-600 to-primary-500 text-white hover:from-primary-700 hover:to-primary-600 shadow-sm shadow-primary-500/10 hover:shadow-primary-500/20 active:scale-[0.98] transition-all font-medium no-print"
          >
            <Printer className="w-4 h-4" />
            طباعة التقرير / تصدير PDF
          </button>
        )}
      </div>

      {/* Date preset & filter bar */}
      <div className="responsive-table-container p-4 flex flex-col xl:flex-row xl:items-end justify-between gap-4 no-print">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1 text-gray-500 dark:text-gray-400">من تاريخ</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700/50 bg-white dark:bg-gray-800/50 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none w-full sm:w-40 transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-gray-500 dark:text-gray-400">إلى تاريخ</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700/50 bg-white dark:bg-gray-800/50 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none w-full sm:w-40 transition-all"
            />
          </div>
          {(from || to) && (
            <button
              onClick={() => {
                setFrom('')
                setTo('')
              }}
              className="px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-300 dark:border-gray-700/50 rounded-xl transition-all"
            >
              عرض الكل
            </button>
          )}
        </div>

        {/* Date presets */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreset('today')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-primary-50 dark:hover:bg-primary-950/30 hover:text-primary-600 dark:hover:text-primary-400 transition-all border border-transparent hover:border-primary-200 dark:hover:border-primary-900/50"
          >
            اليوم
          </button>
          <button
            type="button"
            onClick={() => setPreset('yesterday')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-primary-50 dark:hover:bg-primary-950/30 hover:text-primary-600 dark:hover:text-primary-400 transition-all border border-transparent hover:border-primary-200 dark:hover:border-primary-900/50"
          >
            أمس
          </button>
          <button
            type="button"
            onClick={() => setPreset('last7')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-primary-50 dark:hover:bg-primary-950/30 hover:text-primary-600 dark:hover:text-primary-400 transition-all border border-transparent hover:border-primary-200 dark:hover:border-primary-900/50"
          >
            آخر 7 أيام
          </button>
          <button
            type="button"
            onClick={() => setPreset('thisMonth')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-primary-50 dark:hover:bg-primary-950/30 hover:text-primary-600 dark:hover:text-primary-400 transition-all border border-transparent hover:border-primary-200 dark:hover:border-primary-900/50"
          >
            هذا الشهر
          </button>
          <button
            type="button"
            onClick={() => setPreset('prevMonth')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-primary-50 dark:hover:bg-primary-950/30 hover:text-primary-600 dark:hover:text-primary-400 transition-all border border-transparent hover:border-primary-200 dark:hover:border-primary-900/50"
          >
            الشهر السابق
          </button>
        </div>
      </div>

      <div className="printable-report space-y-6">
        {/* Printable report header */}
        <div className="print-only border-b-2 border-gray-300 pb-4 mb-6">
          <h1 className="text-2xl font-bold text-center text-black">تقرير الأداء والتحليل المالي للمحل</h1>
          <p className="text-center text-xs text-gray-600 mt-1">
            الفترة المحددة: {from || 'البداية'} إلى {to || 'اليوم'}
          </p>
        </div>

        <DashboardKpiGrid
          stats={stats}
          isLoading={statsLoading}
          showFinancials={showFinancials}
          periodFrom={from}
          periodTo={to}
        />

        <DashboardCharts from={from} to={to} />

        <p className="text-sm text-gray-500 dark:text-gray-400 no-print">
          الرسوم البيانية وبطاقتا المبيعات والأرباح تتبعان الفترة المحددة. باقي بطاقات المؤشرات (مديونيات، خزنة، مخزون، فواتير
          غير مسددة، إلخ) تعكس الوضع الحالي أو التراكمي في النظام وليست مقيدة بالفترة فقط. اضغط بطاقة لعرض تحليل مختصر وروابط
          مفلترة.
        </p>
      </div>
    </div>
  )
}

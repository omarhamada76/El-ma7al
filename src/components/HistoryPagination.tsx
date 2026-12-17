import { ChevronLeft, ChevronRight } from 'lucide-react'

const buttonClass = 'inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700'

export default function HistoryPagination({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number
  total: number
  pageSize: number
  onChange: (page: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (totalPages === 1 && page === 1) return null

  return (
    <nav aria-label="صفحات السجل" className="flex items-center justify-center gap-3 py-3 border-t border-gray-200 dark:border-gray-700">
      <button type="button" className={buttonClass} disabled={page <= 1}
        onClick={() => onChange(Math.min(page - 1, totalPages))}>
        <ChevronRight className="w-4 h-4" />
        السابق
      </button>
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
        صفحة {page} من {totalPages}
      </span>
      <button type="button" className={buttonClass} disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}>
        التالي
        <ChevronLeft className="w-4 h-4" />
      </button>
    </nav>
  )
}

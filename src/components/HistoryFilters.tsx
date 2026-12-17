const dateClass = 'w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm'

export default function HistoryFilters({
  from,
  to,
  onChange,
}: {
  from: string
  to: string
  onChange: (key: 'from' | 'to', value: string) => void
}) {
  return (
    <div className="grid w-full grid-cols-2 gap-3 sm:w-auto">
      <label className="space-y-1 text-sm">
        <span>بداية المدة</span>
        <input type="date" className={dateClass} value={from} max={to || undefined}
          onChange={(e) => onChange('from', e.target.value)} />
      </label>
      <label className="space-y-1 text-sm">
        <span>نهاية المدة</span>
        <input type="date" className={dateClass} value={to} min={from || undefined}
          onChange={(e) => onChange('to', e.target.value)} />
      </label>
      {from && to && from > to && (
        <p className="col-span-2 text-sm text-red-600 dark:text-red-400" role="alert">
          نهاية المدة لازم تكون في نفس يوم البداية أو بعده.
        </p>
      )}
    </div>
  )
}

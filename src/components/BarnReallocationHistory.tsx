import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getBarnReallocations } from '@/api/barnDebtReallocations'
import { formatDateTime, formatNumber } from '@/lib/utils'

export default function BarnReallocationHistory({ barnId }: { barnId: string }) {
  const history = useQuery({ queryKey: ['barn-reallocations', barnId], queryFn: () => getBarnReallocations(barnId) })
  return <section className="p-4 border rounded-xl bg-white dark:bg-gray-800 space-y-3">
    <h2 className="font-bold">سجل إحلال العنبر</h2>
    {history.isPending && <p>جاري تحميل السجل…</p>}
    {history.isError && <p role="alert" className="text-red-600">تعذر تحميل سجل الإحلال <button className="underline" onClick={() => history.refetch()}>إعادة المحاولة</button></p>}
    {history.data?.length === 0 && <p className="text-sm text-gray-500">لا توجد عمليات إحلال لهذا العنبر.</p>}
    {history.data?.map(operation => <details key={operation.id} className="p-3 border rounded-lg">
      <summary className="cursor-pointer">إحلال #{operation.id} — {Number(operation.source_barn_id) === Number(barnId) ? 'صادر' : 'وارد'} — {formatDateTime(operation.created_at)}</summary>
      <p className="mt-3">من <Link className="text-primary-600 underline" to={`/barns/${operation.source_barn_id}`}>{operation.source_name}</Link> — الإجمالي {formatNumber(operation.total_amount, 4)} ج.م</p>
      <ul className="space-y-1 my-2">{operation.targets.map(target => <li key={target.barn_id}><Link className="text-primary-600 underline" to={`/barns/${target.barn_id}`}>{target.name}</Link>: {formatNumber(target.amount, 4)} ج.م (الرصيد عند العملية: {formatNumber(target.balance_before, 4)} ← {formatNumber(target.balance_after, 4)})</li>)}</ul>
      {operation.notes && <p className="text-sm">{operation.notes}</p>}
      <p className="text-xs text-gray-500">معرف منفذ العملية: {operation.created_by}</p>
    </details>)}
  </section>
}

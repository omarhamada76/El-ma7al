import { useParams, Link, useNavigate } from 'react-router-dom'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Share2, ArrowRight } from 'lucide-react'
import {
  getClientAccountStatement,
  getBarnAccountStatement,
  getBarnBillingCycleAccountStatement,
  getBarnStatementAfterCycle,
} from '@/api/accountStatement'
import { getClient, getClients, getClientBarns } from '@/api/clients'
import { getBarnBillingCycles } from '@/api/barnBillingCycles'
import AccountStatementTable from '@/components/AccountStatementTable'
import { cn, formatCurrency, localISODate } from '@/lib/utils'
import type { AccountStatement } from '@/types/api'
import {
  createStatementPdfBlob,
  downloadStatementPdf,
  shareStatementToWhatsApp,
} from '@/lib/accountStatementPdf'

type BarnScope = 'all' | number

function pdfPeriod(
  statement: AccountStatement | undefined,
  from: string,
  to: string
): { from: string; to: string } {
  if (!statement) return { from, to }
  if (statement.cycle) {
    const f = statement.cycle.started_at.slice(0, 10)
    const t = statement.cycle.ended_at ? statement.cycle.ended_at.slice(0, 10) : 'مفتوحة'
    return { from: f, to: t }
  }
  if (statement.after_cycle) {
    return { from: statement.after_cycle.from, to: statement.after_cycle.to }
  }
  return { from, to }
}

function SelectionArea({ children }: { children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/40',
        'p-3 sm:p-4 space-y-4 text-right'
      )}
    >
      {children}
    </div>
  )
}

function SummaryCards({
  opening,
  closing,
}: {
  opening: number
  closing: number
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-right">
      <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-amber-50 dark:bg-amber-900/20">
        <p className="text-sm text-gray-600 dark:text-gray-400">الحساب السابق</p>
        <p className="text-xl font-bold">{formatCurrency(opening)}</p>
      </div>
      <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-emerald-50 dark:bg-emerald-900/20">
        <p className="text-sm text-gray-600 dark:text-gray-400">الرصيد الحالي</p>
        <p className="text-xl font-bold">{formatCurrency(closing)}</p>
      </div>
    </div>
  )
}

export default function ClientAccountStatement() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [from, setFrom] = useState(() => {
    const d = new Date()
    d.setMonth(d.getMonth() - 1)
    return localISODate(d)
  })
  const [to, setTo] = useState(() => localISODate())
  const [pdfBusy, setPdfBusy] = useState(false)

  const [selectedClientId, setSelectedClientId] = useState('')
  const [barnScope, setBarnScope] = useState<BarnScope>('all')

  const [stmtMode, setStmtMode] = useState<'custom' | 'cycle' | 'after'>('custom')
  const [selectedCycleId, setSelectedCycleId] = useState<number | ''>('')
  const [selectedAfterCycleId, setSelectedAfterCycleId] = useState<number | ''>('')

  const { data: clientsPayload } = useQuery({
    queryKey: ['clients', 'account-statement'],
    queryFn: () => getClients({ limit: 500 }),
  })
  const clients = clientsPayload?.data ?? []

  useEffect(() => {
    if (id && /^\d+$/.test(id.trim())) {
      setSelectedClientId(id.trim())
    }
  }, [id])

  const idValid = !!id && /^\d+$/.test(id.trim())

  const { data: client } = useQuery({
    queryKey: ['client', selectedClientId],
    queryFn: () => getClient(selectedClientId),
    enabled: !!selectedClientId && /^\d+$/.test(selectedClientId),
  })

  const { data: barns = [] } = useQuery({
    queryKey: ['client-barns', selectedClientId],
    queryFn: () => getClientBarns(selectedClientId),
    enabled: !!selectedClientId && /^\d+$/.test(selectedClientId),
  })

  useEffect(() => {
    if (barns.length === 0) setBarnScope('all')
  }, [barns.length, selectedClientId])

  useEffect(() => {
    setStmtMode('custom')
    setSelectedCycleId('')
    setSelectedAfterCycleId('')
  }, [barnScope])

  const { data: cyclesPayload } = useQuery({
    queryKey: ['barn', barnScope, 'billing-cycles'],
    queryFn: () => getBarnBillingCycles(String(barnScope)),
    enabled: typeof barnScope === 'number',
  })
  const billingCycles = cyclesPayload?.data ?? []
  const closedCycles = useMemo(() => billingCycles.filter((c) => c.ended_at != null), [billingCycles])

  const stmtEnabled =
    !!selectedClientId &&
    /^\d+$/.test(selectedClientId) &&
    (barnScope === 'all' ||
      stmtMode === 'custom' ||
      (stmtMode === 'cycle' && selectedCycleId !== '') ||
      (stmtMode === 'after' && selectedAfterCycleId !== ''))

  const { data: statement, isLoading, isError, error } = useQuery({
    queryKey: [
      'account-statement',
      'client',
      selectedClientId,
      barnScope,
      stmtMode,
      from,
      to,
      selectedCycleId,
      selectedAfterCycleId,
    ],
    queryFn: async () => {
      if (barnScope === 'all') {
        return getClientAccountStatement(selectedClientId, { from, to })
      }
      if (stmtMode === 'cycle' && selectedCycleId !== '') {
        return getBarnBillingCycleAccountStatement(Number(selectedCycleId))
      }
      if (stmtMode === 'after' && selectedAfterCycleId !== '') {
        return getBarnStatementAfterCycle(String(barnScope), Number(selectedAfterCycleId))
      }
      return getBarnAccountStatement(String(barnScope), { from, to })
    },
    enabled: stmtEnabled,
    staleTime: 0,
  })

  const pageTitle = useMemo(() => {
    if (!client) return 'كشف حساب'
    if (barns.length === 0 || barnScope === 'all') {
      return `كشف حساب — ${client.name}`
    }
    const b = barns.find((x) => String(x.id) === String(barnScope))
    return `كشف حساب — ${client.name} — ${b?.name ?? ''}`
  }, [client, barns, barnScope])

  const period = pdfPeriod(statement, from, to)

  const pdfFileLabel = useMemo(() => {
    if (!client) return 'عميل'
    if (barns.length === 0 || barnScope === 'all') return client.name
    const b = barns.find((x) => String(x.id) === String(barnScope))
    return b ? `${client.name}-${b.name}` : client.name
  }, [client, barns, barnScope])

  async function handleDownloadPdf() {
    if (!statement || pdfBusy) return
    setPdfBusy(true)
    try {
      const blob = await createStatementPdfBlob(pageTitle, period.from, period.to, statement)
      await downloadStatementPdf(blob, pdfFileLabel)
    } finally {
      setPdfBusy(false)
    }
  }

  async function handleShareWhatsApp() {
    if (!statement || pdfBusy) return
    setPdfBusy(true)
    try {
      const blob = await createStatementPdfBlob(pageTitle, period.from, period.to, statement)
      await shareStatementToWhatsApp(blob, pdfFileLabel, {
        phone: client?.phone,
        from: period.from,
        to: period.to,
      })
    } finally {
      setPdfBusy(false)
    }
  }

  function onClientChange(nextId: string) {
    setSelectedClientId(nextId)
    setBarnScope('all')
    if (/^\d+$/.test(nextId)) {
      navigate(`/clients/${nextId}/account-statement`, { replace: true })
    }
  }

  if (id && !idValid) {
    return (
      <div
        className="p-4 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200 text-sm text-right"
        dir="rtl"
      >
        رابط كشف الحساب غير صالح (معرف العميل يجب أن يكون رقماً). افتح كشف الحساب من صفحة العميل أو قائمة
        العملاء.
      </div>
    )
  }

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full text-right" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold break-words">{pageTitle}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-w-2xl">
            اختر العميل والعنبر (إن وُجد) والفترة لعرض الحركات والأرصدة.
          </p>
          {selectedClientId && /^\d+$/.test(selectedClientId) && (
            <Link
              to={`/clients/${selectedClientId}`}
              className="inline-flex items-center gap-1 mt-2 text-sm text-primary-600 dark:text-primary-400 hover:underline"
            >
              <ArrowRight className="w-4 h-4 rotate-180" />
              العودة لملف العميل
            </Link>
          )}
        </div>
      </div>

      {isError && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm">
          {error instanceof Error ? error.message : 'تعذر تحميل كشف الحساب'}
        </div>
      )}

      <SelectionArea>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">العميل</label>
            <select
              value={selectedClientId}
              onChange={(e) => onClientChange(e.target.value)}
              className="w-full max-w-full px-3 py-2.5 sm:py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">— اختر عميلاً —</option>
              {clients.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {!!selectedClientId && barns.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">العنبر</label>
              <select
                value={barnScope === 'all' ? 'all' : String(barnScope)}
                onChange={(e) => {
                  const v = e.target.value
                  setBarnScope(v === 'all' ? 'all' : Number(v))
                }}
                className="w-full max-w-full px-3 py-2.5 sm:py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="all">إجمالي العميل (كل العنابر)</option>
                {barns.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {barnScope !== 'all' && (
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">نوع التقرير</label>
              <select
                value={stmtMode}
                onChange={(e) => setStmtMode(e.target.value as 'custom' | 'cycle' | 'after')}
                className="w-full max-w-full px-3 py-2.5 sm:py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="custom">فترة حرّة (من — إلى)</option>
                <option value="cycle">دورة محاسبية للعنبر</option>
                <option value="after">بعد إغلاق دورة</option>
              </select>
            </div>
          )}
        </div>

        {(barnScope === 'all' || stmtMode === 'custom') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">من تاريخ</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">إلى تاريخ</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>
        )}

        {barnScope !== 'all' && stmtMode === 'cycle' && (
          <div className="pt-1">
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">الدورة المحاسبية للعنبر</label>
            {billingCycles.length === 0 ? (
              <div className="p-3 text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/40 rounded-lg border border-dashed border-gray-300 dark:border-gray-700">
                لا يوجد دورات محاسبية مسجلة لهذا العنبر حالياً.
              </div>
            ) : (
              <select
                value={selectedCycleId === '' ? '' : String(selectedCycleId)}
                onChange={(e) => setSelectedCycleId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">— اختر دورة —</option>
                {billingCycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    دورة #{c.id} من {c.started_at.slice(0, 10)}
                    {c.ended_at ? ` — ${c.ended_at.slice(0, 10)}` : ' (مفتوحة)'}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {barnScope !== 'all' && stmtMode === 'after' && (
          <div className="pt-1">
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">بعد إغلاق الدورة</label>
            {closedCycles.length === 0 ? (
              <div className="p-3 text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/40 rounded-lg border border-dashed border-gray-300 dark:border-gray-700">
                لا يوجد دورات مغلقة لهذا العنبر.
              </div>
            ) : (
              <select
                value={selectedAfterCycleId === '' ? '' : String(selectedAfterCycleId)}
                onChange={(e) => setSelectedAfterCycleId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-right text-base outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">— اختر دورة مغلقة —</option>
                {closedCycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    انتهت في {c.ended_at?.slice(0, 10)} (دورة #{c.id})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </SelectionArea>

      {statement && (
        <>
          <SummaryCards opening={statement.opening_balance} closing={statement.closing_balance} />
          <div className="flex flex-col sm:flex-row flex-wrap justify-stretch sm:justify-end gap-2">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleDownloadPdf}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2.5 sm:min-h-0 sm:py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 w-full sm:w-auto"
            >
              <Download className="h-4 w-4 shrink-0" />
              تحميل PDF
            </button>
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleShareWhatsApp}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2.5 sm:min-h-0 sm:py-2 text-sm font-medium rounded-lg text-white bg-green-600 hover:bg-green-700 disabled:opacity-50 w-full sm:w-auto"
            >
              <Share2 className="h-4 w-4 shrink-0" />
              واتساب
            </button>
          </div>
        </>
      )}

      {!stmtEnabled ? (
        <div className="p-8 text-center bg-gray-50 dark:bg-gray-800/40 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            {barnScope !== 'all' && stmtMode === 'cycle'
              ? 'الرجاء اختيار الدورة المحاسبية من القائمة أعلاه لعرض كشف الحساب.'
              : barnScope !== 'all' && stmtMode === 'after'
              ? 'الرجاء اختيار الدورة المغلقة لعرض الحركات التالية لها.'
              : 'الرجاء اختيار العميل لعرض كشف الحساب.'}
          </p>
        </div>
      ) : (
        <div
          className={cn(
            // Grows with table width so row/bg + hint stretch across full horizontal scroll (not viewport-only)
            'block w-max min-w-full max-w-6xl mx-auto rounded-xl',
            'border border-gray-200 dark:border-gray-700',
            'bg-white dark:bg-gray-800',
            'px-0 py-3 sm:px-4 sm:py-4 md:px-5 md:py-5',
            'shadow-sm sm:ring-1 sm:ring-gray-950/[0.06] dark:sm:ring-white/10'
          )}
        >
          <AccountStatementTable rows={statement?.rows ?? []} isLoading={isLoading} />
        </div>
      )}
    </div>
  )
}

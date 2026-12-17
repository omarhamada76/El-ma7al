import { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getClients, getClientBarns, getClientBalance } from '@/api/clients'
import { createPayment, updatePayment, getPayment } from '@/api/payments'
import { cn, formatCurrency } from '@/lib/utils'
import FeedbackBanner from '@/components/FeedbackBanner'
import SuccessOverlay from '@/components/SuccessOverlay'
import ClientSearchCombobox from '@/components/ClientSearchCombobox'
import { Wallet, Building2, Loader2 } from 'lucide-react'
import { useAuthStore } from '@/stores/auth'
import { canViewFinancials } from '@/lib/roles'

export default function PaymentNew() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { id: editId } = useParams<{ id?: string }>()
  const isEditMode = !!editId
  const queryClient = useQueryClient()
  const role = useAuthStore((s) => s.user?.role)
  const showFinancials = canViewFinancials(role)
  const presetFromUrlAppliedRef = useRef(false)
  const editPrefillAppliedRef = useRef(false)
  const lastSelectedClientId = useRef('')
  const [clientId, setClientId] = useState('')
  const [barnId, setBarnId] = useState('')
  const [amount, setAmount] = useState<number>(0)
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'discount'>('cash')
  const [payment_date, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  )
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [paymentSuccess, setPaymentSuccess] = useState(false)

  // ── Fetch existing payment when in edit mode ──
  const { data: existingPayment, isLoading: loadingExisting, isError: existingError } = useQuery({
    queryKey: ['payment', editId],
    queryFn: () => getPayment(editId!),
    enabled: isEditMode && !!editId,
  })

  const { data: clientsData } = useQuery({
    queryKey: ['clients', 'list'],
    queryFn: () => getClients({ limit: 300 }),
  })
  const clients = clientsData?.data ?? []

  // Pre-fill form from existing payment
  useEffect(() => {
    if (!isEditMode || !existingPayment || editPrefillAppliedRef.current) return
    if (clientsData === undefined) return // wait for clients to load

    editPrefillAppliedRef.current = true
    const method = existingPayment.payment_method
    setClientId(String(existingPayment.client_id))
    lastSelectedClientId.current = String(existingPayment.client_id)
    setBarnId(existingPayment.barn_id != null ? String(existingPayment.barn_id) : '')
    setAmount(Number(existingPayment.amount) || 0)
    setPaymentMethod(method === 'discount' ? 'discount' : 'cash')
    setPaymentDate(existingPayment.payment_date?.slice(0, 10) ?? new Date().toISOString().slice(0, 10))
    setNotes(existingPayment.notes ?? '')
  }, [isEditMode, existingPayment, clientsData])

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (amount > 0 || clientId) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [amount, clientId])

  // Only apply URL presets in "new" mode
  useEffect(() => {
    if (isEditMode) return
    if (presetFromUrlAppliedRef.current) return
    const cid = searchParams.get('client_id')?.trim() ?? ''
    const method = searchParams.get('method')?.trim()

    if (method === 'discount') {
      setPaymentMethod('discount')
    }

    if (!cid || !/^\d+$/.test(cid)) return
    if (clientsData === undefined) return
    if (!clients.some((c) => String(c.id) === cid)) return

    presetFromUrlAppliedRef.current = true
    setClientId(cid)
    lastSelectedClientId.current = cid
    setBarnId('')
    setSearchParams({}, { replace: true })
  }, [isEditMode, searchParams, clients, clientsData, setSearchParams])

  const { data: barns = [] } = useQuery({
    queryKey: ['client', clientId, 'barns'],
    queryFn: () => getClientBarns(clientId),
    enabled: !!clientId,
  })

  const { data: liveBalance, isLoading: balanceLoading } = useQuery({
    queryKey: ['client', clientId, 'balance'],
    queryFn: () => getClientBalance(clientId),
    enabled: !!clientId,
  })

  const createMutation = useMutation({
    mutationFn: createPayment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
      if (clientId) {
        queryClient.invalidateQueries({ queryKey: ['client', clientId] })
      }
      queryClient.invalidateQueries({ queryKey: ['safe'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['reports'] })
      setClientId('')
      setBarnId('')
      setAmount(0)
      setNotes('')
      setError('')
      setPaymentSuccess(true)
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل السداد')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (body: Parameters<typeof updatePayment>[1]) => updatePayment(editId!, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] })
      queryClient.invalidateQueries({ queryKey: ['payment', editId] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
      if (clientId) {
        queryClient.invalidateQueries({ queryKey: ['client', clientId] })
      }
      if (existingPayment?.client_id && String(existingPayment.client_id) !== clientId) {
        queryClient.invalidateQueries({ queryKey: ['client', String(existingPayment.client_id)] })
      }
      queryClient.invalidateQueries({ queryKey: ['safe'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['reports'] })
      setError('')
      setPaymentSuccess(true)
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'تعذر تعديل السداد')
    },
  })

  const isMutating = createMutation.isPending || updateMutation.isPending

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!clientId) {
      setError('اختر العميل')
      return
    }
    if (amount <= 0) {
      setError('المبلغ يجب أن يكون أكبر من صفر')
      return
    }

    const payload = {
      client_id: Number(clientId),
      barn_id: barnId ? Number(barnId) : null,
      amount: Math.round(amount),
      payment_method: paymentMethod,
      payment_date: payment_date,
      notes: notes.trim() || undefined,
    }

    if (isEditMode) {
      updateMutation.mutate(payload)
    } else {
      createMutation.mutate({
        ...payload,
        payment_date: new Date(payment_date).toISOString(),
      })
    }
  }

  const handleClientChange = (id: string) => {
    setClientId(id)
    lastSelectedClientId.current = id
    setBarnId('')
  }

  // ── Loading/error states for edit mode ──
  if (isEditMode && loadingExisting) {
    return (
      <div className="mx-auto w-full max-w-3xl py-16 flex justify-center" dir="rtl">
        <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    )
  }

  if (isEditMode && (existingError || (!loadingExisting && !existingPayment))) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4" dir="rtl">
        <p className="text-red-600 dark:text-red-400">تعذر تحميل بيانات السداد</p>
        <button
          type="button"
          onClick={() => navigate('/payments')}
          className="text-primary-600 dark:text-primary-400 hover:underline"
        >
          العودة إلى سجل السداد
        </button>
      </div>
    )
  }

  // Block editing invoice-linked payments
  if (isEditMode && existingPayment?.invoice_id != null) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4" dir="rtl">
        <FeedbackBanner
          type="info"
          message="هذا السداد مرتبط بفاتورة مباشرة. لتعديله، يرجى الانتقال إلى الفاتورة المرتبطة وتعديلها."
        />
        <button
          type="button"
          onClick={() => navigate(`/payments/${editId}`)}
          className="text-primary-600 dark:text-primary-400 hover:underline"
        >
          العودة إلى تفاصيل السداد
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6" dir="rtl">
      <SuccessOverlay
        open={paymentSuccess}
        title={
          isEditMode
            ? 'تم تعديل السداد بنجاح'
            : paymentMethod === 'discount'
              ? 'تم تسجيل الخصم بنجاح'
              : 'تم تسجيل السداد بنجاح'
        }
        subtitle="جاري التوجيه…"
        durationMs={1700}
        onComplete={() => {
          setPaymentSuccess(false)
          if (isEditMode) {
            navigate(`/payments/${editId}`)
          } else if (canViewFinancials(role)) {
            navigate(paymentMethod === 'discount' ? '/discounts' : '/payments')
          } else {
            navigate(lastSelectedClientId.current ? `/clients/${lastSelectedClientId.current}` : '/dashboard')
          }
        }}
      />
      <h1 className="text-2xl font-bold">
        {isEditMode
          ? existingPayment?.payment_method === 'discount'
            ? 'تعديل الخصم'
            : 'تعديل السداد'
          : paymentMethod === 'discount'
            ? 'تسجيل خصم مديونية'
            : 'تسجيل سداد عميل'}
      </h1>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {isEditMode
          ? 'عدّل بيانات السداد ثم احفظ التغييرات.'
          : paymentMethod === 'discount'
            ? 'اختر العميل والعنبر وأدخل المبلغ والتاريخ. يُسجَّل هنا الخصم المباشر من المديونية؛ يقلل المبلغ المتبقي والأرباح المسجلة، ولا يؤثر على الخزنة.'
            : 'اختر العميل والعنبر وأدخل المبلغ والتاريخ. يُسجَّل هنا الدفع النقدي (كاش) فقط؛ يُوزَّع المبلغ على الفواتير غير المسددة (الأقدم أولاً) ويُضاف إلى الخزنة.'}
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <FeedbackBanner type="error" message={error} />
        )}

        {/* Payment type selector — locked in edit mode to avoid routing mismatches */}
        <div>
          <label className="block text-sm font-medium mb-2">نوع الحركة *</label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isEditMode}
              onClick={() => setPaymentMethod('cash')}
              className={cn(
                'flex items-center justify-center gap-2 py-3 px-4 rounded-xl border-2 transition-all duration-200',
                paymentMethod === 'cash'
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 ring-2 ring-primary-500/20'
                  : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-700',
                isEditMode && 'opacity-60 cursor-not-allowed'
              )}
            >
              <div className={cn(
                'w-4 h-4 rounded-full border-2 flex items-center justify-center',
                paymentMethod === 'cash' ? 'border-primary-500' : 'border-gray-300'
              )}>
                {paymentMethod === 'cash' && <div className="w-2 h-2 rounded-full bg-primary-500" />}
              </div>
              <span className="font-semibold text-sm">سداد نقدي (كاش)</span>
            </button>
            <button
              type="button"
              disabled={isEditMode}
              onClick={() => setPaymentMethod('discount')}
              className={cn(
                'flex items-center justify-center gap-2 py-3 px-4 rounded-xl border-2 transition-all duration-200',
                paymentMethod === 'discount'
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 ring-2 ring-amber-500/20'
                  : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-700',
                isEditMode && 'opacity-60 cursor-not-allowed'
              )}
            >
              <div className={cn(
                'w-4 h-4 rounded-full border-2 flex items-center justify-center',
                paymentMethod === 'discount' ? 'border-amber-500' : 'border-gray-300'
              )}>
                {paymentMethod === 'discount' && <div className="w-2 h-2 rounded-full bg-amber-500" />}
              </div>
              <span className="font-semibold text-sm">خصم مديونية</span>
            </button>
          </div>
          {isEditMode && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
              * لا يمكن تغيير نوع الحركة عند التعديل.
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">العميل *</label>
          <ClientSearchCombobox
            clients={clients}
            value={clientId}
            onChange={handleClientChange}
            showBalance={showFinancials}
          />
        </div>

        {/* Live balance card — appears after selecting a client */}
        {clientId && (
          <div className="rounded-2xl border border-gray-200/60 dark:border-gray-700/60 bg-white/70 dark:bg-gray-800/70 backdrop-blur-sm overflow-hidden animate-modal-in">
            {showFinancials && (
              balanceLoading ? (
                <div className="p-4 flex gap-3">
                  <div className="h-10 w-10 rounded-xl bg-gray-100 dark:bg-gray-700 animate-pulse" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-24 bg-gray-100 dark:bg-gray-700 rounded animate-pulse" />
                    <div className="h-5 w-32 bg-gray-100 dark:bg-gray-700 rounded animate-pulse" />
                  </div>
                </div>
              ) : liveBalance ? (
                <div className="grid grid-cols-3 divide-x divide-x-reverse divide-gray-100 dark:divide-gray-700">
                  <div className="p-3 text-center">
                    <p className="text-[10px] text-gray-400 uppercase font-bold mb-1 flex items-center justify-center gap-1">
                      <Wallet className="w-3 h-3" /> الرصيد
                    </p>
                    <p className={cn(
                      'text-sm font-black tabular-nums',
                      liveBalance.balance <= 0 ? 'text-emerald-600 dark:text-emerald-400' :
                      liveBalance.balance >= 5000 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                    )}>
                      {formatCurrency(liveBalance.balance)}
                    </p>
                  </div>
                  <div className="p-3 text-center">
                    <p className="text-[10px] text-gray-400 uppercase font-bold mb-1 flex items-center justify-center gap-1">
                      إجمالي الحساب
                    </p>
                    <p className="text-sm font-bold tabular-nums text-gray-700 dark:text-gray-300">
                      {formatCurrency(liveBalance.total_account)}
                    </p>
                  </div>
                  <div className="p-3 text-center">
                    <p className="text-[10px] text-gray-400 uppercase font-bold mb-1 flex items-center justify-center gap-1">
                      إجمالي السداد
                    </p>
                    <p className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(liveBalance.total_paid)}
                    </p>
                  </div>
                </div>
              ) : null
            )}
            {/* Barn quick-picker */}
            {barns.length > 0 && (
              <div className={cn("p-3", showFinancials && "border-t border-gray-100 dark:border-gray-700")}>
                <p className="text-[10px] font-bold text-gray-400 uppercase mb-2 flex items-center gap-1">
                  <Building2 className="w-3 h-3" /> اختر العنبر (اختياري)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBarnId('')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-medium transition-all',
                      !barnId
                        ? 'bg-primary-600 text-white'
                        : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                    )}
                  >
                    عام
                  </button>
                  {barns.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBarnId(String(b.id))}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-medium transition-all',
                        barnId === String(b.id)
                          ? 'bg-primary-600 text-white'
                          : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                      )}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {clientId && barns.length === 0 && (
              <div className={cn("px-4 py-2", showFinancials && "border-t border-gray-100 dark:border-gray-700")}>
                <p className="text-xs text-gray-400">
                  لا توجد عنابر مسجلة لهذا العميل — سيتم تسجيل الحركة على الحساب العام.
                </p>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-1">
            {paymentMethod === 'discount' ? 'قيمة الخصم (ج.م) *' : 'المبلغ (ج.م) *'}
          </label>
          <input
            type="number"
            min={1}
            step={1}
            value={amount || ''}
            onChange={(e) => setAmount(Number(e.target.value) || 0)}
            className={cn(
              'w-full px-3 py-2 rounded-lg border bg-white dark:bg-gray-800',
              'border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-primary-500 focus:border-transparent'
            )}
            placeholder="0"
            required
          />
        </div>

        {paymentMethod === 'cash' ? (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 px-3 py-2 text-sm text-emerald-900 dark:text-emerald-100">
            طريقة الدفع: <span className="font-semibold">كاش</span> — يُضاف المبلغ إلى رصيد الخزنة.
          </div>
        ) : (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
            طريقة الحركة: <span className="font-semibold">خصم مديونية</span> — يُخصم المبلغ من مديونية العميل وأرباح النظام.
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-1">
            {paymentMethod === 'discount' ? 'تاريخ الخصم *' : 'تاريخ الدفع *'}
          </label>
          <input
            type="date"
            value={payment_date}
            onChange={(e) => setPaymentDate(e.target.value)}
            className={cn(
              'w-full px-3 py-2 rounded-lg border bg-white dark:bg-gray-800',
              'border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-primary-500 focus:border-transparent'
            )}
            required
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">ملاحظات</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={cn(
              'w-full px-3 py-2 rounded-lg border bg-white dark:bg-gray-800',
              'border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-primary-500 focus:border-transparent'
            )}
            rows={2}
            placeholder="اختياري"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate(isEditMode ? `/payments/${editId}` : -1 as never)}
            className="flex-1 py-2.5 rounded-lg border border-gray-300 dark:border-gray-600 font-medium hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={isMutating}
            className={cn(
              'flex-1 py-2.5 rounded-lg font-medium text-white',
              paymentMethod === 'discount'
                ? 'bg-amber-600 hover:bg-amber-700 focus:ring-amber-500'
                : 'bg-primary-600 hover:bg-primary-700 focus:ring-primary-500',
              'focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed'
            )}
          >
            {isMutating
              ? 'جاري الحفظ...'
              : isEditMode
                ? 'حفظ التعديلات'
                : paymentMethod === 'discount'
                  ? 'تأكيد تسجيل الخصم'
                  : 'تأكيد تسجيل السداد'}
          </button>
        </div>
      </form>
    </div>
  )
}

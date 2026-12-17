import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Modal from './Modal'
import { getBarnBalance, getBarns } from '@/api/barns'
import { createBarnReallocation, type ReallocationRequest } from '@/api/barnDebtReallocations'
import { ApiError } from '@/api/client'
import { amountUnits, unitsAmount } from '@/lib/debtAllocation'
import { normalizeSearchText } from '@/lib/utils'
import type { Barn } from '@/types/api'

/** crypto.randomUUID() requires a secure context (HTTPS or localhost).
 *  On plain HTTP hosts it throws — use this safe fallback everywhere. */
function safeUUID(): string {
  try { return crypto.randomUUID() } catch {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
    })
  }
}

type Allocation = { key: string; barnId: string; name: string; amount: string }
const makeRow = (): Allocation => ({ key: safeUUID(), barnId: '', name: '', amount: '' })
const money = (units: number) => `${new Intl.NumberFormat('ar-EG', { numberingSystem: 'latn', maximumFractionDigits: 4 }).format(units / 10000)} ج.م`

function formatBarnLabel(b: Barn) {
  const clientSuffix = b.client_name ? ` (${b.client_name})` : ''
  return `${b.name}${clientSuffix} — رصيده ${money(Math.round(Number(b.balance) * 10000))}`
}

function DestinationBarnPicker({ index, options, value, selected, onChange }: {
  index: number
  options: Barn[]
  value: string
  selected: string[]
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const pickerRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const chosen = options.find(barn => String(barn.id) === value)
  const normalized = normalizeSearchText(query)
  const matches = options.filter(barn =>
    (!normalized ||
      normalizeSearchText(barn.name).includes(normalized) ||
      normalizeSearchText(barn.client_name || '').includes(normalized)
    ) &&
    (!selected.includes(String(barn.id)) || String(barn.id) === value)
  )

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0)
    const close = (event: MouseEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', close)
    }
  }, [open])

  const choose = (next: string) => {
    onChange(next)
    setQuery('')
    setOpen(false)
  }

  return <label className="block">العنبر
    <div ref={pickerRef} className="relative mt-1">
      <button
        type="button"
        aria-label={`العنبر المستلم ${index}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(wasOpen => !wasOpen)}
        className="w-full p-2 border rounded-lg border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-right flex items-center justify-between gap-2"
      >
        <span className={chosen ? '' : 'text-gray-400'}>{chosen ? formatBarnLabel(chosen) : value === 'new' ? '+ إضافة عنبر جديد' : 'اختر عنبراً'}</span>
        <span className="text-gray-400" aria-hidden>⌄</span>
      </button>
      {open && <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl">
        <div className="p-2 border-b border-gray-100 dark:border-gray-700">
          <input
            ref={searchRef}
            aria-label={`بحث في العنابر المستلمة ${index}`}
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="ابحث باسم العنبر أو العميل..."
            className="w-full p-2 border rounded-lg border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900"
            autoComplete="off"
          />
        </div>
        <div role="listbox" className="max-h-56 overflow-y-auto py-1">
          <button type="button" role="option" className="w-full px-3 py-2 text-right font-medium hover:bg-gray-50 dark:hover:bg-gray-800" onClick={() => choose('new')}>+ إضافة عنبر جديد</button>
          {matches.length === 0 ? <p className="px-3 py-4 text-center text-sm text-gray-500">لا توجد عنابر مطابقة</p> : matches.map(option => <button
            key={option.id}
            type="button"
            role="option"
            aria-selected={String(option.id) === value}
            className="w-full px-3 py-2 text-right hover:bg-gray-50 dark:hover:bg-gray-800"
            onClick={() => choose(String(option.id))}
          >{formatBarnLabel(option)}</button>)}
        </div>
      </div>}
    </div>
  </label>
}

export default function BarnDebtReallocationModal({ barn, onClose, onSaved }: { barn: Barn; onClose: () => void; onSaved: (id: number) => void }) {
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<Allocation[]>([makeRow()])
  const [notes, setNotes] = useState('')
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Keep an uncertain request unchanged so retry cannot duplicate a committed transfer.
  const [pending, setPending] = useState<ReallocationRequest | null>(null)
  const busyRef = useRef(false)
  const storageKey = `barn-reallocation-pending-${barn.id}`
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(storageKey)
      if (stored) {
        setPending(JSON.parse(stored))
        setReview(true)
        setError('توجد محاولة سابقة لم يتم تأكيد نتيجتها. اضغط تأكيد لاسترجاع نتيجتها بأمان.')
      }
    } catch { /* Storage may be unavailable. In-memory idempotency still applies. */ }
  }, [storageKey])
  const balance = useQuery({ queryKey: ['barn', String(barn.id), 'reallocation-balance'], queryFn: () => getBarnBalance(String(barn.id)), staleTime: 0, refetchOnWindowFocus: false })
  const barns = useQuery({ queryKey: ['barns'], queryFn: getBarns })
  const options = (barns.data ?? []).filter(b => Number(b.id) !== Number(barn.id))
  const sourceUnits = Math.round(Number(balance.data?.balance ?? 0) * 10000)
  const total = rows.reduce((sum, row) => sum + (amountUnits(row.amount) ?? 0), 0)
  const remaining = sourceUnits - total
  const selected = rows.filter(r => r.barnId && r.barnId !== 'new').map(r => r.barnId)
  const names = rows.filter(r => r.barnId === 'new').map(r => r.name.trim().toLowerCase())
  const valid = sourceUnits > 0 && remaining >= 0 && total > 0 && rows.every(r =>
    (amountUnits(r.amount) ?? 0) > 0 && (r.barnId === 'new' ? r.name.trim().length > 0 : options.some(b => String(b.id) === r.barnId))
  ) && new Set(selected).size === selected.length && new Set(names).size === names.length &&
    !names.some(name => (barns.data ?? []).some(b => Number(b.client_id) === Number(barn.client_id) && b.name.trim().toLowerCase() === name))
  const update = (key: string, fields: Partial<Allocation>) => {
    setRows(previous => previous.map(row => row.key === key ? { ...row, ...fields } : row))
    setError('')
  }
  const buildRequest = (): ReallocationRequest => ({
    request_id: safeUUID(), expected_balance: unitsAmount(sourceUnits), notes: notes.trim(),
    targets: rows.map(row => row.barnId === 'new'
      ? { new_barn: { name: row.name.trim() }, amount: unitsAmount(amountUnits(row.amount)!) }
      : { barn_id: Number(row.barnId), amount: unitsAmount(amountUnits(row.amount)!) }),
  })
  const submit = async () => {
    if (busyRef.current || (!pending && !valid)) return
    busyRef.current = true
    setBusy(true)
    const request = pending ?? buildRequest()
    setPending(request)
    try { sessionStorage.setItem(storageKey, JSON.stringify(request)) } catch { /* optional recovery */ }
    setError('')
    try {
      const result = await createBarnReallocation(String(barn.id), request)
      try { sessionStorage.removeItem(storageKey) } catch { /* optional recovery */ }
      await queryClient.invalidateQueries({ predicate: query => ['barn', 'barns', 'client', 'clients', 'account-statement', 'barn-reallocations'].includes(String(query.queryKey[0])) })
      onSaved(result.id)
    } catch (e) {
      if (e instanceof ApiError && [400, 403, 409].includes(e.status)) {
        setPending(null)
        try { sessionStorage.removeItem(storageKey) } catch { /* optional recovery */ }
        setReview(false)
        await Promise.all([balance.refetch(), barns.refetch()])
      }
      setError(e instanceof Error ? e.message : 'تعذر تأكيد نتيجة العملية؛ أعد المحاولة بنفس الطلب')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  const preview = pending?.targets ?? (valid ? buildRequest().targets : [])
  const inputClass = 'w-full p-2 border rounded-lg border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900'
  return <Modal open onClose={() => { if (!busy) onClose() }} title="إحلال العنبر" className="sm:max-w-2xl">
    <div className="space-y-4">
      <p className="font-bold">العنبر الأصلي: {barn.name}</p>
      <p>المديونية المتاحة للتوزيع: <strong>{balance.isPending ? 'جاري التحميل…' : money(sourceUnits)}</strong></p>
      <p className="text-sm text-gray-500">نقل مديونية العنبر إلى عنابر أخرى (لنفس العميل أو لعملاء آخرين). فواتير وسداد العنبر السابق لا تتغير.</p>
      {(error || balance.isError || barns.isError) && <p role="alert" className="p-3 rounded-lg bg-red-50 text-red-700">{error || 'تعذر تحميل الأرصدة والعنابر. أغلق النافذة وأعد المحاولة.'}</p>}
      {review ? <div className="space-y-3">
        <p className="font-bold">راجع التوزيع قبل التأكيد</p>
        <p>{barn.name}: {money(pending ? Number(pending.expected_balance) * 10000 : sourceUnits)} ← {money(pending ? Number(pending.expected_balance) * 10000 - (pending.targets.reduce((s, t) => s + (amountUnits(t.amount) ?? 0), 0)) : remaining)} ج.م</p>
        <ul className="space-y-2">{preview.map((target, index) => {
          const existing = 'barn_id' in target ? options.find(b => Number(b.id) === target.barn_id) : undefined
          const before = Math.round(Number(existing?.balance ?? 0) * 10000)
          const amount = amountUnits(target.amount) ?? 0
          const targetTitle = 'new_barn' in target
            ? `${target.new_barn.name} (جديد)`
            : existing
              ? `${existing.name}${existing.client_name ? ` (${existing.client_name})` : ''}`
              : `عنبر #${'barn_id' in target ? target.barn_id : ''}`
          return <li key={index} className="p-3 border rounded-lg">{targetTitle}{!pending && <>: {money(before)} ← {money(before + amount)}</>} <span className="block text-sm">المبلغ المنقول: {money(amount)}</span></li>
        })}</ul>
        {(pending?.notes || notes) && <p>ملاحظات: {pending?.notes || notes}</p>}
        <p className="text-sm">{remaining === 0 && !pending ? 'سيصبح رصيد العنبر الأصلي صفراً عند الحفظ.' : `سيبقى ${money(pending ? Number(pending.expected_balance) * 10000 - (pending.targets.reduce((s, t) => s + (amountUnits(t.amount) ?? 0), 0)) : remaining)} على العنبر الأصلي.`} تبقى حركاته السابقة محفوظة. أي فاتورة أو سداد لاحق يغير الرصيد بصورة طبيعية.</p>
        {pending && <p className="text-sm">قد تكون المحاولة محفوظة بالفعل. التأكيد يسترجع نفس العملية دون نقل المبلغ مرة أخرى؛ راجع الأرصدة النهائية بعد تأكيد النتيجة.</p>}
        <div className="flex gap-2">
          {!pending && <button className="px-4 py-2 border rounded-lg" onClick={() => setReview(false)}>تعديل التوزيع</button>}
          <button disabled={busy} className="px-4 py-2 bg-primary-600 text-white rounded-lg disabled:opacity-50" onClick={submit}>{busy ? 'جاري الحفظ…' : pending ? 'تأكيد / استرجاع نتيجة المحاولة' : 'تأكيد إحلال العنبر'}</button>
        </div>
      </div> : <form onSubmit={e => { e.preventDefault(); if (valid) setReview(true) }} className="space-y-4">
        {rows.map((row, index) => <fieldset key={row.key} className="border rounded-xl p-3 space-y-3">
          <legend className="px-1">العنبر المستلم {index + 1}</legend>
          <DestinationBarnPicker index={index + 1} options={options} value={row.barnId} selected={selected} onChange={barnId => update(row.key, { barnId })} />
          {row.barnId === 'new' && <label className="block">اسم العنبر الجديد<input aria-label={`اسم العنبر الجديد ${index + 1}`} required maxLength={200} className={inputClass} value={row.name} onChange={e => update(row.key, { name: e.target.value })} /></label>}
          <label className="block">المبلغ المنقول (ج.م)<input aria-label={`المبلغ المنقول ${index + 1}`} inputMode="decimal" required className={inputClass} value={row.amount} onChange={e => update(row.key, { amount: e.target.value })} /></label>
          <div className="flex gap-4 text-sm">
            <button type="button" className="text-primary-600" disabled={remaining + (amountUnits(row.amount) ?? 0) <= 0} onClick={() => update(row.key, { amount: unitsAmount(remaining + (amountUnits(row.amount) ?? 0)) })}>ضع المتبقي</button>
            {rows.length > 1 && <button type="button" className="text-red-600" onClick={() => setRows(rows.filter(r => r.key !== row.key))}>إزالة العنبر</button>}
          </div>
        </fieldset>)}
        <button type="button" className="text-primary-600" disabled={rows.length >= 100} onClick={() => setRows([...rows, makeRow()])}>+ إضافة عنبر آخر</button>
        <p aria-live="polite" className={remaining >= 0 ? 'text-emerald-600' : 'text-amber-600'}>الموزع: {money(total)} — المتبقي: {money(remaining)}</p>
        <label className="block">ملاحظات (اختياري)<textarea className={inputClass} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
        <p className="text-xs text-gray-500">يمكن توزيع كامل المديونية أو جزء منها. المتبقي يظل على العنبر الأصلي.</p>
        <button type="submit" disabled={!valid || balance.isFetching || barns.isFetching || balance.isError || barns.isError} className="px-4 py-2 bg-primary-600 text-white rounded-lg disabled:opacity-50">مراجعة الإحلال</button>
      </form>}
    </div>
  </Modal>
}

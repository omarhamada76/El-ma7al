import { cn } from '@/lib/utils'
import { paymentMethodLabel } from '@/lib/invoicePdf'

interface PaymentMethodBadgeProps {
  method: string | null | undefined
  className?: string
}

export default function PaymentMethodBadge({ method, className }: PaymentMethodBadgeProps) {
  const label = paymentMethodLabel(method)
  const m = String(method || '').trim().toLowerCase()

  let colorClasses = 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-zinc-800/40 dark:text-zinc-300 dark:border-zinc-700/50'

  if (m === 'cash') {
    // Emerald green for cash payments
    colorClasses = 'bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
  } else if (m === 'discount') {
    // Amber orange for client balance deductions/adjustments
    colorClasses = 'bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20'
  } else if (m === 'vodafone_cash' || m === 'vodafone') {
    // Rose/red for mobile money/wallet payments
    colorClasses = 'bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
  } else if (m === 'instapay') {
    // Indigo/purple for real-time bank transfers
    colorClasses = 'bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20'
  } else if (m === 'آجل' || m === 'credit' || m === 'deferred') {
    // Sky blue for credit/deferred payments
    colorClasses = 'bg-sky-50 text-sky-700 border-sky-100 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20'
  }

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-semibold border transition-all duration-200',
        colorClasses,
        className
      )}
    >
      {label}
    </span>
  )
}

import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  Users,
  Package,
  PackageCheck,
  Truck,
  Wallet,
  FileText,
  Receipt,
  CreditCard,
  BarChart3,
  Settings,
  UserCog,
  ArrowRightLeft,
  ClipboardList,
  RotateCcw,
  Tag,
  LogOut,
  Pin,
} from 'lucide-react'
import { useAuthStore } from '@/stores/auth'
import { canViewFinancials } from '@/lib/roles'
import { LogoTextWhite } from '@/components/Logo'

const navItemsAll = [
  { to: '/dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, group: 'الرئيسية' },
  { to: '/clients', label: 'العملاء', icon: Users, group: 'الرئيسية' },
  { to: '/inventory', label: 'المخزون', icon: Package, group: 'الرئيسية' },
  { to: '/invoices/new', label: 'فاتورة بيع جديدة', icon: FileText, group: 'المبيعات' },
  { to: '/returns/new', label: 'مرتجع مبيعات', icon: RotateCcw, group: 'المبيعات' },
  { to: '/invoices', label: 'سجل الفواتير', icon: Receipt, group: 'المبيعات' },
  { to: '/payments', label: 'سجل السداد', icon: CreditCard, group: 'المبيعات' },
  { to: '/discounts', label: 'سجل الخصومات', icon: Tag, group: 'المبيعات' },
  { to: '/suppliers', label: 'الموردون', icon: Truck, group: 'المخزون والموردون' },
  { to: '/receipt/new', label: 'استلام البضاعة', icon: PackageCheck, group: 'المخزون والموردون' },
  { to: '/transfer-to-shobra', label: 'تحويل بضاعة', icon: ArrowRightLeft, group: 'المخزون والموردون' },
  { to: '/transfer-history', label: 'سجل التحويلات', icon: ClipboardList, group: 'المخزون والموردون' },
  { to: '/safe', label: 'الخزنة', icon: Wallet, group: 'الإدارة والتقارير' },
  { to: '/reports', label: 'التقارير', icon: BarChart3, group: 'الإدارة والتقارير' },
  { to: '/settings', label: 'الإعدادات', icon: Settings, group: 'الإدارة والتقارير' },
]

const groupOrder = ['الرئيسية', 'المبيعات', 'المخزون والموردون', 'الإدارة والتقارير']

/** موظف: عمليات يومية فقط (بدون تقارير أرباح، خزنة، موردين كاملة، إعدادات نسبة الربح) */
const staffNavTos = new Set([
  '/dashboard',
  '/clients',
  '/inventory',
  '/invoices/new',
  '/receipt/new',
  '/transfer-to-shobra',
  '/transfer-history',
  '/invoices',
  '/returns/new',
])

interface SidebarProps {
  open?: boolean
  onClose?: () => void
}

function SidebarNavigation({ onClose }: Pick<SidebarProps, 'onClose'>) {
  const user = useAuthStore((s) => s.user)
  const storageKey = `vet-pharmacy-sidebar-pins:${user?.id ?? 'guest'}`
  const [pinnedPaths, setPinnedPaths] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
      return Array.isArray(saved) ? [...new Set(saved.filter((path): path is string => typeof path === 'string'))] : []
    } catch {
      return []
    }
  })

  function togglePin(path: string) {
    const next = pinnedPaths.includes(path)
      ? pinnedPaths.filter((pinnedPath) => pinnedPath !== path)
      : [path, ...pinnedPaths]
    setPinnedPaths(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Keep pins usable for the current session if browser storage is unavailable.
    }
  }

  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin'
  const navItems = canViewFinancials(user?.role)
    ? navItemsAll
    : navItemsAll.filter((item) => staffNavTos.has(item.to))
  const visibleItems = isAdmin
    ? [
        ...navItems,
        { to: '/users', label: 'إدارة المستخدمين', icon: UserCog, group: 'الإدارة والتقارير' },
      ]
    : navItems
  const pinnedItems = pinnedPaths
    .map((path) => visibleItems.find((item) => item.to === path))
    .filter((item) => item !== undefined)
  const groupedItems = [
    { group: 'المثبّتة', items: pinnedItems },
    ...groupOrder.map((group) => ({
      group,
      items: visibleItems.filter((item) => item.group === group && !pinnedPaths.includes(item.to)),
    })),
  ].filter(({ items }) => items.length > 0)

  return (
    <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain border-l border-slate-200/60 px-2 pb-3 dark:border-zinc-800/60">
      {groupedItems.map(({ group, items }, groupIndex) => (
        <section
          key={group}
          className={cn('pt-3', groupIndex > 0 && 'mt-1 border-t border-slate-100 dark:border-zinc-800/70')}
          aria-labelledby={`sidebar-group-${groupIndex}`}
        >
          <h2
            id={`sidebar-group-${groupIndex}`}
            className="mb-1 px-3 text-[10px] font-bold tracking-wide text-slate-400 dark:text-zinc-500"
          >
            {group}
          </h2>
          <ul className="space-y-1">
            {items.map(({ to, label, icon: Icon }) => (
              <li key={to} className="relative">
                <NavLink
                  to={to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      'group flex min-h-[42px] items-center gap-2.5 rounded-xl py-2 ps-2.5 pe-12 text-[13px] font-medium outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-primary-500/50',
                      isActive
                        ? 'bg-primary-50 text-primary-700 shadow-sm ring-1 ring-inset ring-primary-100 dark:bg-primary-950/40 dark:text-primary-300 dark:ring-primary-900/60'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                          isActive
                            ? 'bg-primary-600 text-white shadow-sm shadow-primary-600/20'
                            : 'bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-primary-600 dark:bg-zinc-800 dark:text-zinc-500 dark:group-hover:bg-zinc-700'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="truncate">{label}</span>
                    </>
                  )}
                </NavLink>
                <button
                  type="button"
                  onClick={() => togglePin(to)}
                  aria-label={`تثبيت ${label}`}
                  aria-pressed={pinnedPaths.includes(to)}
                  title={pinnedPaths.includes(to) ? `إلغاء تثبيت ${label}` : `تثبيت ${label}`}
                  className={cn(
                    'absolute end-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg outline-none hover:bg-slate-200/60 focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:hover:bg-zinc-700/70',
                    pinnedPaths.includes(to)
                      ? 'text-primary-700 dark:text-primary-300'
                      : 'text-slate-500 dark:text-zinc-400'
                  )}
                >
                  <Pin className={cn('h-4 w-4', pinnedPaths.includes(to) && 'fill-current')} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}

export default function Sidebar({ open = false, onClose }: SidebarProps) {
  const user = useAuthStore((s) => s.user)
  const roleLabel =
    user?.role === 'super_admin' ? 'مدير النظام' : user?.role === 'admin' ? 'مسؤول' : 'موظف'

  return (
    <aside
      className={cn(
        'flex h-dvh max-h-dvh flex-col overflow-hidden glass-sidebar !border-l-0',
        'w-[var(--sidebar-width)] max-w-[85vw] flex-shrink-0',
        'fixed top-0 right-0 z-50 transition-transform duration-200 ease-out',
        'md:static md:z-auto md:max-h-dvh md:translate-x-0',
        open ? 'translate-x-0' : 'translate-x-full md:translate-x-0'
      )}
      dir="rtl"
    >
      {/* Same height + border as <Header /> so the horizontal rule is one continuous line across the top bar */}
      <div className="flex h-16 shrink-0 items-center border-b border-slate-200/80 bg-white/90 px-3 backdrop-blur-xl dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <NavLink
          to="/dashboard"
          onClick={onClose}
          className="flex min-w-0 items-center gap-2.5 rounded-xl outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-primary-500/50"
          aria-label="الانتقال إلى لوحة التحكم"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 shadow-sm ring-1 ring-primary-100 dark:bg-zinc-900 dark:ring-zinc-800">
            <LogoTextWhite className="h-10 w-10 object-contain" />
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">الصيدلية البيطرية</p>
            <p className="mt-0.5 text-[10px] font-medium text-slate-400 dark:text-zinc-500">
              نظام الإدارة
            </p>
          </div>
        </NavLink>
      </div>
      <SidebarNavigation key={user?.id} onClose={onClose} />
      <div className="mt-auto shrink-0 border-l border-t border-slate-200/60 p-2 dark:border-zinc-800/60">
        <div className="mb-1 flex items-center gap-2.5 rounded-xl bg-slate-50 p-2 dark:bg-zinc-900/70">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-primary-500 to-indigo-600 text-xs font-bold text-white">
            {(user?.display_name || user?.email || 'U').trim().substring(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-slate-800 dark:text-zinc-100">
              {user?.display_name || user?.email}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400 dark:text-zinc-500">{roleLabel}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            useAuthStore.getState().logout()
            window.location.href = '/login'
          }}
          className={cn(
            'flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-200',
            'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/20'
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </aside>
  )
}

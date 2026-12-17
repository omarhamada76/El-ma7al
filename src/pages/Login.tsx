import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  PackageCheck,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useAuthStore } from '@/stores/auth'
import { login, getAuthStatus, bootstrapAdmin } from '@/api/auth'
import { cn } from '@/lib/utils'
import { LogoFull } from '@/components/Logo'

export default function Login() {
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [remember, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [needsBootstrap, setNeedsBootstrap] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const s = await getAuthStatus()
        if (!cancelled) setNeedsBootstrap(s.needsBootstrap)
      } catch {
        if (!cancelled) setNeedsBootstrap(false)
      } finally {
        if (!cancelled) setChecking(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!email.trim() || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور')
      return
    }
    if (needsBootstrap) {
      if (password.length < 8) {
        setError('كلمة المرور 8 أحرف على الأقل لحساب المسؤول الأول')
        return
      }
    } else if (password.length < 6) {
      setError('كلمة المرور 6 أحرف على الأقل')
      return
    }
    setLoading(true)
    try {
      const res = needsBootstrap
        ? await bootstrapAdmin({
            email: email.trim(),
            password,
            display_name: displayName.trim() || undefined,
          })
        : await login({ email: email.trim(), password })
      setAuth(res.accessToken, res.refreshToken ?? null, res.user, remember)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل تسجيل الدخول')
    } finally {
      setLoading(false)
    }
  }

  if (checking) {
    return (
      <div
        className="flex w-full max-w-sm flex-col items-center rounded-3xl border border-white/80 bg-white/80 px-6 py-12 text-center shadow-xl shadow-slate-900/5 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/70"
        role="status"
        aria-live="polite"
      >
        <img
          src="/vet-pharmacy-icon.png"
          alt=""
          className="mb-5 h-20 w-20 object-contain"
        />
        <Loader2 className="h-6 w-6 animate-spin text-primary-600" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
          جاري تجهيز بوابة الدخول...
        </p>
      </div>
    )
  }

  return (
    <section
      className="grid w-full overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_32px_80px_-24px_rgba(15,23,42,0.3)] dark:border-white/10 dark:bg-slate-900 lg:min-h-[680px] lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
      aria-label="تسجيل الدخول إلى نظام الصيدلية البيطرية"
    >
      <div className="flex flex-col justify-center px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
        <LogoFull className="mb-7 h-auto w-64 max-w-full sm:w-72" />

        <div className="mb-8">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary-700 ring-1 ring-inset ring-primary-100 dark:bg-primary-950/50 dark:text-primary-300 dark:ring-primary-800/50">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            دخول آمن للنظام
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
            {needsBootstrap ? 'إعداد حساب المسؤول' : 'مرحباً بعودتك'}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-7 text-slate-500 dark:text-slate-400 sm:text-base">
            {needsBootstrap
              ? 'أنشئ حساب المسؤول الأول لبدء إدارة الصيدلية والمخزون والمبيعات.'
              : 'سجّل الدخول للوصول إلى لوحة التحكم ومتابعة أعمال الصيدلية.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {error && (
            <div
              className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              role="alert"
              aria-live="assertive"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {needsBootstrap && (
            <div>
              <label
                htmlFor="displayName"
                className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                الاسم المعروض
              </label>
              <div className="relative">
                <UserRound
                  className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="displayName"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-[3.25rem] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-4 pr-12 text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950/50 dark:text-white dark:hover:border-slate-600 dark:focus:border-primary-500 dark:focus:bg-slate-950"
                  placeholder="مدير النظام"
                  autoComplete="name"
                  dir="rtl"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              البريد الإلكتروني
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-[3.25rem] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-4 pr-12 text-left text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950/50 dark:text-white dark:hover:border-slate-600 dark:focus:border-primary-500 dark:focus:bg-slate-950"
                placeholder="admin@example.com"
                autoComplete="email"
                dir="ltr"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              كلمة المرور
            </label>
            <div className="relative">
              <LockKeyhole
                className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-[3.25rem] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-12 pr-12 text-left text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950/50 dark:text-white dark:hover:border-slate-600 dark:focus:border-primary-500 dark:focus:bg-slate-950"
                placeholder="••••••••"
                autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                dir="ltr"
                required
                aria-describedby={needsBootstrap ? 'password-hint' : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
            {needsBootstrap && (
              <p id="password-hint" className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                استخدم 8 أحرف على الأقل لحماية حساب المسؤول.
              </p>
            )}
          </div>

          {!needsBootstrap && (
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500 dark:border-slate-600 dark:bg-slate-900"
              />
              <span>تذكرني على هذا الجهاز</span>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className={cn(
              'group flex h-[3.25rem] w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3 font-semibold text-white shadow-lg shadow-primary-600/20 transition',
              'bg-primary-600 hover:-translate-y-0.5 hover:bg-primary-700 hover:shadow-xl hover:shadow-primary-600/25',
              'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
              'disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-lg'
            )}
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>{needsBootstrap ? 'جاري إنشاء الحساب...' : 'جاري تسجيل الدخول...'}</span>
              </>
            ) : (
              <>
                <span>{needsBootstrap ? 'إنشاء الحساب والمتابعة' : 'تسجيل الدخول'}</span>
                <ArrowLeft
                  className="h-5 w-5 transition-transform group-hover:-translate-x-1"
                  aria-hidden="true"
                />
              </>
            )}
          </button>
        </form>

        <p className="mt-7 flex items-center justify-center gap-2 text-center text-xs text-slate-400 dark:text-slate-500">
          <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
          بياناتك محمية ومشفرة
        </p>
      </div>

      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#075985] via-[#0369a1] to-[#0f766e] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute -left-24 -top-20 h-80 w-80 rounded-full bg-cyan-300/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -right-16 h-96 w-96 rounded-full bg-primary-300/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-10"
          aria-hidden="true"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, white 1px, transparent 0)',
            backgroundSize: '22px 22px',
          }}
        />

        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm font-medium backdrop-blur-sm">
            <CheckCircle2 className="h-4 w-4 text-cyan-200" aria-hidden="true" />
            نظام إدارة متكامل
          </span>
          <h2 className="mt-7 max-w-lg text-4xl font-bold leading-[1.35]">
            كل ما تحتاجه لإدارة الصيدلية في مكان واحد
          </h2>
          <p className="mt-4 max-w-lg text-base leading-8 text-cyan-50/80">
            رؤية أوضح للمخزون والمبيعات والحسابات، لتنجز عملك اليومي بثقة وسرعة.
          </p>
        </div>

        <div className="relative my-10 flex justify-center" aria-hidden="true">
          <div className="relative flex h-56 w-56 items-center justify-center rounded-[3rem] border border-white/20 bg-white/10 shadow-2xl shadow-slate-950/20 backdrop-blur-md">
            <div className="absolute inset-4 rounded-[2.4rem] border border-white/10" />
            <img
              src="/vet-pharmacy-icon.png"
              alt=""
              className="h-44 w-44 object-contain drop-shadow-2xl"
            />
          </div>
        </div>

        <div className="relative grid grid-cols-3 gap-3">
          {[
            { icon: PackageCheck, label: 'مخزون منظم' },
            { icon: BarChart3, label: 'تقارير دقيقة' },
            { icon: ShieldCheck, label: 'بيانات آمنة' },
          ].map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="rounded-2xl border border-white/15 bg-white/10 px-3 py-4 text-center backdrop-blur-sm"
            >
              <Icon className="mx-auto h-5 w-5 text-cyan-200" aria-hidden="true" />
              <p className="mt-2 text-xs font-medium text-white/90">{label}</p>
            </div>
          ))}
        </div>
      </aside>
    </section>
  )
}

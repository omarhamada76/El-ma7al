import { Outlet, Navigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth'

export default function AuthLayout() {
  const token = useAuthStore((s) => s.token)

  if (token) return <Navigate to="/dashboard" replace />

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f4f8fc] px-3 py-4 dark:bg-[#070b14] sm:px-6 sm:py-6 lg:px-8">
      <div
        className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-primary-300/30 blur-3xl dark:bg-primary-700/15"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-48 -left-36 h-[34rem] w-[34rem] rounded-full bg-cyan-200/35 blur-3xl dark:bg-cyan-800/10"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.035] dark:opacity-[0.025]"
        aria-hidden="true"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
          backgroundSize: '24px 24px',
        }}
      />

      <div className="relative mx-auto flex min-h-[calc(100vh-2rem)] w-full max-w-6xl items-center justify-center sm:min-h-[calc(100vh-3rem)]">
        <Outlet />
      </div>
    </main>
  )
}

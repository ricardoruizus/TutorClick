import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock,
  CreditCard,
  FileCheck2,
  FileText,
  Gavel,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquare,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { Button, StatusChip, Toast } from '../../components/ui/ds'
import { NotificationBell, ThemeToggle } from '../../components/ui/app-shell'
import type { ChipKey } from '../../components/ui/ds'
import { AuthFeedbackAlert, DemoCredentialsBlock } from '../alumno/auth'
import { ListState } from '../../components/ui/list-state'
import {
  INITIAL_REPORTED_PROFILES,
  INITIAL_REPORTED_REVIEWS,
  formatMoney,
} from '../../data/mock'
import type {
  AdminUserRecord as AdminUser,
  ClassSession,
  Pago,
} from '../../types'
import {
  createTutorCredentialUrl,
  listTutorCredentialReviews,
  reviewTutorCredentials,
  type TutorCredentialReviewRecord,
  type TutorCredentialReviewStatus,
} from '../../services/perfiles'
import {
  loginWithPassword,
  logout,
  updatePassword,
  useAuthSession,
  verifyAdminTwoFactor,
  type AuthRole,
  type LoginAttemptResult,
} from '../../services/auth'
import { listAdminUsers, setAdminUserSuspension } from '../../services/usuarios'
import { listAdminPayments } from '../../services/pagos'
import { resolveClassBookingDispute } from '../../services/agenda'
import { getSupabaseClient } from '../../services/supabase'

const cx = (...values: (string | false | undefined)[]) => values.filter(Boolean).join(' ')

type AdminSection =
  | 'home'
  | 'users'
  | 'verification'
  | 'moderation'
  | 'payments'
  | 'commissions'
  | 'metrics'
  | 'settings'

const SIDEBAR_ITEMS: [AdminSection, string, typeof LayoutDashboard][] = [
  ['home', 'Inicio', LayoutDashboard],
  ['users', 'Usuarios', Users],
  ['verification', 'Verificación', FileCheck2],
  ['moderation', 'Moderación', Gavel],
  ['payments', 'Pagos y disputas', CreditCard],
  ['commissions', 'Comisiones y planes', CircleDollarSign],
  ['metrics', 'Métricas', BarChart3],
  ['settings', 'Ajustes', Settings],
]

export function AdminLogin({
  initialEmail = '',
  initialPassword = '',
  onBack,
  onSwitchRole,
}: {
  initialEmail?: string
  initialPassword?: string
  onBack?: () => void
  onSwitchRole?: (role: 'alumno' | 'tutor', draft: { email: string; password: string }) => void
}) {
  const [step, setStep] = useState<'credentials' | 'code' | 'enroll'>('credentials')
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState(initialPassword)
  const [code, setCode] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [secret, setSecret] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [attemptError, setAttemptError] = useState<Exclude<LoginAttemptResult, { ok: true }> | null>(null)
  const [codeError, setCodeError] = useState<string | null>(null)

  return (
    <div className="grid min-h-dvh w-full place-items-center bg-g100 p-4 sm:p-6">
      <main className="w-full max-w-md rounded-card border border-g200 bg-white p-5 shadow-sm sm:p-8">
        {step === 'credentials' && onBack && (
          <button
            type="button"
            onClick={onBack}
            className="-ml-2 mb-4 inline-flex min-h-11 items-center gap-1 rounded-btn px-2 font-semibold text-ink hover:bg-g100"
          >
            <ChevronLeft size={18} aria-hidden /> Volver
          </button>
        )}
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-btn bg-ink text-white"><ShieldCheck size={24} aria-hidden /></span>
          <div>
            <p className="text-[12px] font-semibold text-g600">TutorClick</p>
            <h1 className="text-[24px] font-bold">Acceso administrativo</h1>
          </div>
        </div>

        {step === 'credentials' ? (
          <form
            noValidate
            className="mt-7 flex flex-col gap-4"
            onSubmit={async (event) => {
              event.preventDefault()
              setIsSubmitting(true)
              try {
                const result = await loginWithPassword('admin', email, password)
                if (!result.ok) {
                  setAttemptError(result)
                  return
                }
                setAttemptError(null)
                setCode('')
                setCodeError(null)
                if (result.requiresEnrollment) {
                  setQrCode(result.qrCode ?? '')
                  setSecret(result.secret ?? '')
                  setStep('enroll')
                } else {
                  setStep('code')
                }
              } finally {
                setIsSubmitting(false)
              }
            }}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-email" className="text-[12px] font-semibold text-g700">Correo corporativo</label>
              <input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setAttemptError(null)
                }}
                placeholder="correo@tutorclick.com"
                autoComplete="email"
                className="min-h-12 rounded-btn border border-g500 px-4 outline-none focus:border-ink"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-password" className="text-[12px] font-semibold text-g700">Contraseña</label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setAttemptError(null)
                }}
                autoComplete="current-password"
                className="min-h-12 w-full rounded-btn border border-g500 px-4 outline-none focus:border-ink"
              />
            </div>
            {attemptError && (
              <AuthFeedbackAlert
                result={attemptError}
                onSwitchRole={(targetRole: AuthRole) => {
                  setAttemptError(null)
                  if (targetRole === 'alumno' || targetRole === 'tutor') {
                    onSwitchRole?.(targetRole, { email, password })
                  }
                }}
              />
            )}
            <Button full icon={Lock} type="submit" loading={isSubmitting}>Continuar</Button>
            <DemoCredentialsBlock
              role="admin"
              onFill={(demoEmail, demoPass) => {
                setEmail(demoEmail)
                setPassword(demoPass)
                setAttemptError(null)
              }}
            />
          </form>
        ) : (
          <form
            noValidate
            className="mt-7 flex flex-col gap-4"
            onSubmit={async (event) => {
              event.preventDefault()
              setIsSubmitting(true)
              const verification = await verifyAdminTwoFactor(code)
              if (!verification.ok) {
                setCodeError(verification.message)
                setIsSubmitting(false)
                return
              }
              setCodeError(null)
              setIsSubmitting(false)
            }}
          >
            <button type="button" onClick={() => setStep('credentials')} className="inline-flex min-h-11 w-fit items-center gap-1 font-semibold underline underline-offset-4">
              <ChevronLeft size={17} aria-hidden /> Volver
            </button>
            <div>
              <h2 className="text-[20px] font-bold">
                {step === 'enroll' ? 'Configura la verificación en dos pasos' : 'Verificación en dos pasos'}
              </h2>
              <p className="mt-1 text-g600">
                {step === 'enroll'
                  ? 'Escanea el código QR con una aplicación autenticadora y escribe el código de 6 dígitos.'
                  : 'Ingresa el código de 6 dígitos de tu aplicación autenticadora.'}
              </p>
            </div>
            {step === 'enroll' && (
              <div className="flex flex-col items-center gap-3 rounded-card border border-g200 p-4">
                {qrCode && <img src={qrCode} alt="Código QR para configurar MFA" className="size-48" />}
                <p className="text-center text-[12px] text-g600">Si no puedes escanearlo, ingresa esta clave manualmente:</p>
                <code className="break-all rounded bg-g100 p-2 text-center font-mono text-[14px]">{secret}</code>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-code" className="text-[12px] font-semibold text-g700">Código de verificación</label>
              <input
                id="admin-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  setCodeError(null)
                }}
                className="min-h-14 rounded-btn border-2 border-g500 px-4 text-center text-[24px] font-bold tracking-[.35em] tabular-nums outline-none focus:border-ink"
              />
            </div>
            {codeError && (
              <p role="alert" className="flex items-center gap-2 rounded-btn border border-err bg-err-bg p-3 font-semibold text-err">
                <AlertTriangle size={17} aria-hidden />
                {codeError}
              </p>
            )}
            <Button full icon={ShieldCheck} type="submit" loading={isSubmitting}>Verificar y entrar</Button>
            <DemoCredentialsBlock
              role="admin"
              mode="twoFactor"
              onFillCode={(demoCode) => {
                setCode(demoCode)
                setCodeError(null)
              }}
            />
          </form>
        )}
      </main>
    </div>
  )
}

function KpiCard({ label, value, detail, icon: Icon, tone = 'neutral' }: { label: string; value: string; detail: string; icon: typeof Users; tone?: 'neutral' | 'warn' | 'err' }) {
  return (
    <article className={cx('rounded-card border bg-white p-4 shadow-sm', tone === 'err' ? 'border-err' : tone === 'warn' ? 'border-warn' : 'border-g200')}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-g600">{label}</p>
        <span className={cx('grid size-9 place-items-center rounded-full', tone === 'err' ? 'bg-err-bg text-err' : tone === 'warn' ? 'bg-warn-bg text-warn' : 'bg-g100 text-ink')}><Icon size={18} aria-hidden /></span>
      </div>
      <p className="mt-2 text-[26px] font-bold tabular-nums">{value}</p>
      <p className="mt-1 text-[12px] text-g600">{detail}</p>
    </article>
  )
}

const MERIDA_TIME_ZONE = 'America/Merida'

function meridaDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: MERIDA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function formatBookingDate(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: MERIDA_TIME_ZONE,
  }).format(new Date(iso))
}

const BOOKING_STATUS_LABELS: Record<string, string> = {
  pending_confirmation: 'Pendiente de confirmación',
  confirmed: 'Confirmada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
  reschedule_pending: 'Reprogramación pendiente',
  completed: 'Completada',
}

interface AdminOverview {
  users: AdminUser[]
  payments: Pago[]
  credentialReviews: TutorCredentialReviewRecord[]
  loading: boolean
  loadError: string | null
  refresh: () => void
}

/** Carga en paralelo los datos reales del panel: cuentas, pagos y expedientes. */
function useAdminOverview(): AdminOverview {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [payments, setPayments] = useState<Pago[]>([])
  const [credentialReviews, setCredentialReviews] = useState<TutorCredentialReviewRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    void Promise.all([listAdminUsers(), listAdminPayments(), listTutorCredentialReviews()])
      .then(([loadedUsers, loadedPayments, loadedReviews]) => {
        if (!active) return
        setUsers(loadedUsers)
        setPayments(loadedPayments)
        setCredentialReviews(loadedReviews)
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar los datos del panel.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshKey])

  return {
    users,
    payments,
    credentialReviews,
    loading,
    loadError,
    refresh: () => setRefreshKey((value) => value + 1),
  }
}

function AdminHome({ onNavigate }: { onNavigate: (section: AdminSection) => void }) {
  const today = new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'full',
    timeZone: 'America/Merida',
  }).format(new Date())
  const { users, payments, credentialReviews, loading, loadError, refresh } = useAdminOverview()
  const todayKey = meridaDayKey(new Date())
  const activeUsers = users.filter((user) => user.status !== 'Suspendido')
  const tutorCount = users.filter((user) => user.role === 'Tutor').length
  const studentCount = users.filter((user) => user.role === 'Alumno').length
  const classesToday = payments.filter(
    (payment) => payment.startsAt && meridaDayKey(new Date(payment.startsAt)) === todayKey,
  )
  const releasedPayments = payments.filter((payment) => payment.status === 'Liberado')
  const incomeMxn = releasedPayments.reduce((sum, payment) => sum + payment.amountMxn, 0)
  const commissionsMxn = releasedPayments.reduce((sum, payment) => sum + payment.tutorCommissionMxn, 0)
  const openDisputes = payments.filter((payment) => payment.status === 'En disputa').length
  const pendingCredentials = credentialReviews.filter(
    (item) => item.verificationStatus === 'pending' || item.verificationStatus === 'in_review',
  )
  const incomeLast30Days = Array.from({ length: 30 }, (_, index) => {
    const day = new Date(Date.now() - (29 - index) * 86_400_000)
    const key = meridaDayKey(day)
    return {
      key,
      label: new Intl.DateTimeFormat('es-MX', { day: 'numeric', timeZone: MERIDA_TIME_ZONE }).format(day),
      total: releasedPayments.reduce(
        (sum, payment) =>
          sum + (payment.startsAt && meridaDayKey(new Date(payment.startsAt)) === key ? payment.amountMxn : 0),
        0,
      ),
    }
  })
  const income30Total = incomeLast30Days.reduce((sum, day) => sum + day.total, 0)
  const income30Max = Math.max(...incomeLast30Days.map((day) => day.total), 0)
  const recentActivity: string[] = [
    ...payments.slice(0, 3).map(
      (payment) =>
        `Clase de ${payment.subject ?? 'sin materia'} · ${payment.tutorName} con ${payment.studentName} · ${formatMoney(payment.amountMxn)} · ${payment.status}`,
    ),
    ...pendingCredentials
      .slice(0, 2)
      .map((item) => `Expediente pendiente de verificación: ${item.tutorName}`),
  ]
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[28px] font-bold">Inicio</h1>
        <p className="text-g600">{today} · Mérida</p>
      </div>
      {loading && <p role="status" className="text-g600">Cargando datos del panel…</p>}
      {loadError && (
        <div className="rounded-card border border-err bg-err-bg p-4 text-err">
          <p role="alert" className="font-semibold">{loadError}</p>
          <Button className="mt-3" variant="secondary" onClick={refresh}>Reintentar</Button>
        </div>
      )}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Usuarios activos" value={loading ? '…' : String(activeUsers.length)} detail={users.length === 0 ? 'Sin cuentas registradas' : `${tutorCount} tutores · ${studentCount} alumnos`} icon={Users} />
        <KpiCard label="Clases hoy" value={loading ? '…' : String(classesToday.length)} detail={payments.length === 0 ? 'Sin reservas registradas' : 'Reservas para hoy'} icon={CalendarIcon} />
        <KpiCard label="Ingresos MXN" value={formatMoney(incomeMxn)} detail={releasedPayments.length === 0 ? 'Sin operaciones registradas' : `${releasedPayments.length} clases completadas cobradas`} icon={CircleDollarSign} />
        <KpiCard label="Comisiones" value={formatMoney(commissionsMxn)} detail={releasedPayments.length === 0 ? 'Sin operaciones registradas' : 'Comisión del 15 % sobre clases completadas'} icon={CreditCard} />
        <KpiCard label="Disputas abiertas" value={String(openDisputes)} detail="Sin disputas registradas" icon={AlertTriangle} />
      </section>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.7fr_1fr]">
        <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-[18px] font-bold">Ingresos de los últimos 30 días</h2><p className="text-[12px] text-g600">Clases completadas cobradas en MXN</p></div>
            <p className="text-[22px] font-bold">{formatMoney(income30Total)}</p>
          </div>
          {income30Max > 0 ? (
            <div className="mt-5 flex h-52 items-end gap-1" role="img" aria-label={`Ingresos diarios de los últimos 30 días, total ${formatMoney(income30Total)}`}>
              {incomeLast30Days.map((day) => (
                <div
                  key={day.key}
                  title={`${day.label}: ${formatMoney(day.total)}`}
                  className="flex-1 rounded-t bg-ink"
                  style={{ height: `${day.total > 0 ? Math.max(4, (day.total / income30Max) * 100) : 0}%` }}
                />
              ))}
            </div>
          ) : (
            <div className="mt-5 grid h-52 place-items-center border border-dashed border-g300 text-g600">
              Aún no hay datos para mostrar.
            </div>
          )}
        </section>
        <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between"><h2 className="text-[18px] font-bold">Pendientes</h2><span className="rounded-full bg-g100 px-3 py-1 font-bold text-g700">{pendingCredentials.length + INITIAL_REPORTED_PROFILES.length + openDisputes}</span></div>
          <div className="mt-3 flex flex-col gap-2">
            {[
              ['Credenciales', `${pendingCredentials.length} expedientes`, 'verification'],
              ['Reportes', `${INITIAL_REPORTED_PROFILES.length} reportes`, 'moderation'],
              ['Disputas', `${openDisputes} pagos en disputa`, 'payments'],
            ].map(([title, detail, section]) => (
              <button key={title as string} type="button" onClick={() => onNavigate(section as AdminSection)} className="flex min-h-16 items-center justify-between rounded-btn border border-g200 bg-g50 p-3 text-left">
                <span><span className="block font-bold">{title as string}</span><span className="text-[12px] text-g600">{detail as string}</span></span>
                <ChevronRight size={18} aria-hidden />
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
        <h2 className="text-[18px] font-bold">Actividad reciente</h2>
        {recentActivity.length > 0 ? (
          <ul className="mt-3 flex flex-col gap-2">
            {recentActivity.map((item) => (
              <li key={item} className="rounded-btn bg-g50 p-4">{item}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-btn bg-g50 p-4 text-g600">Aún no hay actividad registrada.</p>
        )}
      </section>
    </div>
  )
}

const CalendarIcon = Clock

function UserStatus({ status }: { status: AdminUser['status'] }) {
  if (status === 'Suspendido') return <StatusChip status="Suspendido" />
  if (status === 'En revisión') return <StatusChip status="En revisión" />
  return <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-ok-bg px-3 font-semibold text-ok"><CheckCircle2 size={15} aria-hidden />Activo</span>
}

function UsersSection({ sessions }: { sessions: ClassSession[] }) {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('Todos')
  const [statusFilter, setStatusFilter] = useState('Todos')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [suspendId, setSuspendId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    void listAdminUsers()
      .then((items) => {
        if (active) setUsers(items)
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshKey])

  async function updateSuspension(userId: string, suspended: boolean, suspensionReason?: string) {
    setBusyUserId(userId)
    setActionError(null)
    try {
      await setAdminUserSuspension(userId, suspended, suspensionReason)
      setRefreshKey((value) => value + 1)
      setSuspendId(null)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo actualizar el estado de la cuenta.')
    } finally {
      setBusyUserId(null)
    }
  }

  const selected = users.find((user) => user.id === selectedId)
  const filtered = users.filter((user) => {
    const matchesQuery = `${user.name} ${user.email} ${user.id}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (roleFilter === 'Todos' || user.role === roleFilter) && (statusFilter === 'Todos' || user.status === statusFilter)
  })
  const pageItems = filtered.slice((page - 1) * 4, page * 4)

  return (
    <div className="relative min-h-full">
      <div><h1 className="text-[28px] font-bold">Usuarios</h1><p className="text-g600">Gestiona cuentas de Alumnos y Tutores.</p></div>
      {actionError && <p role="alert" className="mt-3 rounded-btn border border-err bg-err-bg p-3 font-semibold text-err">{actionError}</p>}
      <section className="mt-5 rounded-card border border-g200 bg-white shadow-sm">
        <div className="grid grid-cols-1 gap-3 border-b border-g200 p-3 sm:grid-cols-[minmax(0,1fr)_180px_180px] sm:p-4">
          <div className="relative"><Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-g500" aria-hidden /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1) }} placeholder="Buscar nombre, correo o ID" className="min-h-11 w-full rounded-btn border border-g500 pl-10 pr-3 outline-none focus:border-ink" /></div>
          <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1) }} className="min-h-11 rounded-btn border border-g500 bg-white px-3"><option>Todos</option><option>Alumno</option><option>Tutor</option></select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }} className="min-h-11 rounded-btn border border-g500 bg-white px-3"><option>Todos</option><option>Activo</option><option>Suspendido</option></select>
        </div>
        {loading ? (
          <p role="status" className="p-6 text-center text-g600">Cargando usuarios…</p>
        ) : loadError ? (
          <div className="p-4">
            <p role="alert" className="rounded-btn border border-err bg-err-bg p-3 font-semibold text-err">{loadError}</p>
            <Button className="mt-3" variant="secondary" onClick={() => setRefreshKey((value) => value + 1)}>Reintentar</Button>
          </div>
        ) : <ListState
          count={pageItems.length}
          emptyTitle="No hay usuarios para mostrar"
          emptyDescription="Todavía no hay cuentas de Alumno o Tutor."
          loadingLabel="Cargando usuarios"
          className="p-4"
        >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-g100 text-[12px] text-g600"><tr><th className="p-3">Usuario</th><th className="p-3">Rol</th><th className="p-3">Estado</th><th className="p-3">Registro</th><th className="p-3">Clases</th><th className="p-3">Acciones</th></tr></thead>
            <tbody className="divide-y divide-g200">
              {pageItems.map((user) => (
                <tr key={user.id}>
                  <td className="p-3"><p className="font-semibold">{user.name}</p><p className="text-[12px] text-g600">{user.id} · {user.email}</p></td>
                  <td className="p-3">{user.role}</td><td className="p-3"><UserStatus status={user.status} /></td><td className="p-3">{user.joined}</td><td className="p-3">{user.classes}</td>
                  <td className="p-3"><div className="flex gap-2"><button onClick={() => setSelectedId(user.id)} className="min-h-11 rounded-btn border border-g300 px-3 font-semibold">Ver detalle</button>{user.status === 'Suspendido' ? <button disabled={busyUserId === user.id} onClick={() => void updateSuspension(user.id, false)} className="min-h-11 rounded-btn bg-ok-bg px-3 font-semibold text-ok disabled:opacity-50">Reactivar</button> : <button disabled={busyUserId === user.id} onClick={() => { setSuspendId(user.id); setReason(''); setReasonError(false) }} className="min-h-11 rounded-btn bg-err-bg px-3 font-semibold text-err disabled:opacity-50">Suspender</button>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </ListState>
        }
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-g200 p-3 sm:p-4"><p className="text-[12px] text-g600">Mostrando {pageItems.length} de {filtered.length} usuarios</p><div className="flex items-center gap-2"><button disabled={page === 1} onClick={() => setPage((value) => value - 1)} className="grid size-11 place-items-center rounded-btn border border-g300 disabled:text-g300"><ChevronLeft size={18} aria-hidden /></button><span className="font-semibold">Página {page}</span><button disabled={page * 4 >= filtered.length} onClick={() => setPage((value) => value + 1)} className="grid size-11 place-items-center rounded-btn border border-g300 disabled:text-g300"><ChevronRight size={18} aria-hidden /></button></div></div>
      </section>

      {selected && (
        <div className="fixed inset-0 z-30 w-full overflow-y-auto bg-white p-4 shadow-xl sm:p-5 md:absolute md:inset-y-0 md:right-0 md:inset-x-auto md:w-[440px] md:border-l md:border-g200">
          <div className="flex items-center justify-between"><h2 className="text-[20px] font-bold">Detalle del usuario</h2><button onClick={() => setSelectedId(null)} className="grid size-11 place-items-center rounded-full hover:bg-g100" aria-label="Cerrar detalle"><X size={20} /></button></div>
          <section className="mt-4 rounded-card bg-g100 p-4">
            <div className="flex items-center gap-3">
              {selected.photoUrl ? (
                <img
                  src={selected.photoUrl}
                  alt={`Foto de perfil de ${selected.name}`}
                  className="size-14 rounded-full object-cover"
                />
              ) : (
                <span className="grid size-14 place-items-center rounded-full bg-ink font-bold text-white">
                  {selected.name.split(' ').map((item) => item[0]).join('').slice(0, 2)}
                </span>
              )}
              <div><h3 className="text-[18px] font-bold">{selected.name}</h3><p className="text-g600">{selected.id} · {selected.role}</p></div>
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
              <div><dt className="text-g600">Correo</dt><dd className="font-semibold">{selected.email}</dd></div>
              <div><dt className="text-g600">Estado</dt><dd><UserStatus status={selected.status} /></dd></div>
              <div><dt className="text-g600">Registro</dt><dd className="font-semibold">{selected.joined}</dd></div>
              <div><dt className="text-g600">Clases</dt><dd className="font-semibold">{selected.classes}</dd></div>
              <div><dt className="text-g600">Reportes</dt><dd className="font-semibold">{selected.reports}</dd></div>
            </dl>
          </section>
          {selected.status === 'Suspendido' && (
            <section className="mt-4 rounded-card border border-err bg-err-bg p-4 text-[13px] text-err">
              <h3 className="font-bold">Datos de suspensión</h3>
              <p className="mt-1">
                <strong>Fecha:</strong>{' '}
                {selected.suspendedAt
                  ? new Intl.DateTimeFormat('es-MX', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'America/Merida',
                    }).format(new Date(selected.suspendedAt))
                  : 'Sin información'}
              </p>
              <p className="mt-1 whitespace-pre-wrap">
                <strong>Motivo:</strong> {selected.suspensionReason || 'Sin información'}
              </p>
            </section>
          )}
          <section className="mt-5">
            <h3 className="mb-2 text-[16px] font-bold">Perfil público</h3>
            {selected.role === 'Alumno' ? (
              <dl className="grid grid-cols-1 gap-3 rounded-card border border-g200 bg-white p-4 text-[13px] sm:grid-cols-2">
                <div><dt className="text-g600">Carrera</dt><dd className="font-semibold">{selected.career || 'Sin información'}</dd></div>
                <div><dt className="text-g600">Modalidad preferida</dt><dd className="font-semibold">{selected.preferredMode || 'Sin información'}</dd></div>
                <div className="col-span-2"><dt className="text-g600">Zona de servicio</dt><dd className="font-semibold">{selected.studentServiceZone || 'Sin información'}</dd></div>
              </dl>
            ) : (
              <dl className="grid grid-cols-1 gap-3 rounded-card border border-g200 bg-white p-4 text-[13px] sm:grid-cols-2">
                <div className="col-span-2"><dt className="text-g600">Biografía</dt><dd className="whitespace-pre-wrap font-semibold">{selected.biography || 'Sin información'}</dd></div>
                <div className="col-span-2"><dt className="text-g600">Materias</dt><dd className="font-semibold">{selected.subjects.length > 0 ? selected.subjects.join(', ') : 'Sin información'}</dd></div>
                <div><dt className="text-g600">Nivel educativo</dt><dd className="font-semibold">{selected.educationLevel || 'Sin información'}</dd></div>
                <div><dt className="text-g600">Tarifa por hora</dt><dd className="font-semibold">{selected.hourlyRateMxn === null ? 'Sin información' : formatMoney(selected.hourlyRateMxn)}</dd></div>
                <div><dt className="text-g600">Modalidades</dt><dd className="font-semibold">{selected.classModes.length > 0 ? selected.classModes.join(', ') : 'Sin información'}</dd></div>
                <div><dt className="text-g600">Zona de servicio</dt><dd className="font-semibold">{selected.tutorServiceZone || 'Sin información'}</dd></div>
                <div><dt className="text-g600">Radio de traslado</dt><dd className="font-semibold">{selected.travelRadiusKm === null ? 'Sin información' : `${selected.travelRadiusKm} km`}</dd></div>
                <div><dt className="text-g600">Verificación</dt><dd className="font-semibold">{selected.verificationStatus || 'Sin información'}</dd></div>
                {selected.verificationRejectionReason && (
                  <div className="col-span-2"><dt className="text-g600">Motivo de rechazo</dt><dd className="font-semibold">{selected.verificationRejectionReason}</dd></div>
                )}
              </dl>
            )}
          </section>
          <h3 className="mb-2 mt-5 text-[16px] font-bold">Historial de clases</h3>
          <div className="flex flex-col gap-2">{sessions.filter((item) => item.studentId === selected.id || item.tutorId === selected.id).slice(0, 4).map((item) => <article key={item.id} className="rounded-btn border border-g200 p-3"><div className="flex justify-between"><p className="font-semibold">{item.subject}</p><StatusChip status={item.status} /></div><p className="mt-1 text-[12px] text-g600">{item.id} · {formatMoney(item.hourlyRate * 1.1)}</p></article>)}</div>
          <h3 className="mb-2 mt-5 text-[16px] font-bold">Reportes</h3>
          {selected.reports > 0 ? <div className="rounded-btn border border-warn bg-warn-bg p-3 text-warn"><p className="font-semibold">{selected.reports} {selected.reports === 1 ? 'reporte asociado' : 'reportes asociados'}</p><p className="text-[12px]">Revisar conducta, asistencia y pagos protegidos.</p></div> : <p className="rounded-btn bg-ok-bg p-3 font-semibold text-ok">Sin reportes activos</p>}
        </div>
      )}

      {suspendId && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-6">
          <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-card bg-white p-6 shadow-xl"><h2 className="text-[20px] font-bold">Suspender usuario</h2><p className="mt-1 text-g600">El usuario no podrá entrar a TutorClick mientras la cuenta esté suspendida.</p><label htmlFor="suspend-reason" className="mt-4 block text-[12px] font-semibold text-g700">Motivo claro y obligatorio</label><textarea id="suspend-reason" rows={4} value={reason} onChange={(e) => { setReason(e.target.value); setReasonError(false) }} className={cx('mt-1 w-full rounded-btn border p-3 outline-none', reasonError ? 'border-2 border-err' : 'border-g500')} placeholder="Explica la regla incumplida y los pasos para apelar." />{reasonError && <p className="mt-1 font-semibold text-err">Escribe un motivo de al menos 12 caracteres.</p>}<div className="mt-5 flex justify-end gap-2"><Button variant="text" onClick={() => setSuspendId(null)}>Cancelar</Button><Button variant="destructive" loading={busyUserId === suspendId} onClick={() => { if (reason.trim().length < 12) { setReasonError(true); return }; void updateSuspension(suspendId, true, reason) }}>Suspender cuenta</Button></div></div>
        </div>
      )}
    </div>
  )
}

function VerificationSection() {
  const [records, setRecords] = useState<TutorCredentialReviewRecord[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checks, setChecks] = useState({ name: false, title: false, license: false })
  const [rejecting, setRejecting] = useState(false)
  const [rejectionCountdown, setRejectionCountdown] = useState(5)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [openingPath, setOpeningPath] = useState<string | null>(null)

  useEffect(() => {
    if (!rejecting) {
      setRejectionCountdown(5)
      return
    }

    setRejectionCountdown(5)
    const intervalId = window.setInterval(() => {
      setRejectionCountdown((remaining) => Math.max(remaining - 1, 0))
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [rejecting])

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    void listTutorCredentialReviews()
      .then((items) => {
        if (!active) return
        setRecords(items)
        setSelectedId((current) =>
          current && items.some((item) => item.userId === current)
            ? current
            : items[0]?.userId ?? null,
        )
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar los expedientes.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshKey])

  const selected = records.find((item) => item.userId === selectedId) ?? null
  const hasTitleDocument = Boolean(selected?.credentialDocuments.some((document) => document.kind === 'title'))
  const hasLicenseDocument = Boolean(selected?.credentialDocuments.some((document) => document.kind === 'license'))
  const allChecked =
    checks.name &&
    checks.title &&
    checks.license &&
    hasTitleDocument &&
    hasLicenseDocument
  const canDecide =
    selected?.verificationStatus === 'pending' || selected?.verificationStatus === 'in_review'
  const hasCompleteDocuments =
    hasTitleDocument && hasLicenseDocument
  const canReview = canDecide && hasCompleteDocuments
  const statusLabels: Record<TutorCredentialReviewStatus, ChipKey> = {
    pending: 'Pendiente',
    in_review: 'En revisión',
    verified: 'Verificado',
    rejected: 'Rechazado',
  }

  async function openDocument(path: string) {
    setOpeningPath(path)
    setActionError(null)
    let viewer: Window | null = null
    try {
      viewer = window.open('about:blank', '_blank')
      if (!viewer) throw new Error('Permite ventanas emergentes para abrir el documento.')
      viewer.opener = null
      const url = await createTutorCredentialUrl(path)
      viewer.location.href = url
    } catch (error) {
      viewer?.close()
      setActionError(error instanceof Error ? error.message : 'No se pudo abrir el documento.')
    } finally {
      setOpeningPath(null)
    }
  }

  async function saveDecision(
    status: Extract<TutorCredentialReviewStatus, 'verified' | 'rejected'>,
    rejectionReason?: string,
  ) {
    if (!selected) return
    setSaving(true)
    setActionError(null)
    try {
      await reviewTutorCredentials(selected.userId, status, rejectionReason)
      setRecords((current) =>
        current.map((item) =>
          item.userId === selected.userId
            ? {
                ...item,
                verificationStatus: status,
                reviewedAt: new Date().toISOString(),
                rejectionReason: status === 'rejected' ? rejectionReason?.trim() ?? null : null,
              }
            : item,
        ),
      )
      setRejecting(false)
      setReason('')
      setChecks({ name: false, title: false, license: false })
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo guardar la decisión.')
    } finally {
      setSaving(false)
    }
  }

  const header = (
    <div>
      <h1 className="text-[28px] font-bold">Verificación</h1>
      <p className="text-g600">Revisa los documentos privados enviados por los Tutores.</p>
    </div>
  )

  if (loading) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <p role="status" className="mt-5 rounded-card border border-g200 bg-white p-5 text-g600">
          Cargando expedientes…
        </p>
      </div>
    )
  }

  if (loadError || records.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {header}
        {loadError ? (
          <div className="mt-5 rounded-card border border-err bg-err-bg p-5 text-err">
            <p role="alert" className="font-semibold">{loadError}</p>
            <Button className="mt-3" variant="secondary" onClick={() => setRefreshKey((value) => value + 1)}>
              Reintentar
            </Button>
          </div>
        ) : (
          <ListState
            count={0}
            emptyTitle="Sin expedientes pendientes"
            emptyDescription="Los perfiles pendientes aparecen aquí, incluso si todavía faltan documentos. Cuando hay expedientes pendientes, revisa que cada Tutor haya cargado su título profesional y cédula."
            loadingLabel="Cargando expedientes"
            className="mt-5 min-h-0 flex-1"
          >
            <div />
          </ListState>
        )}
      </div>
    )
  }

  if (!selected) return null

  const ageHours = selected.submittedAt
    ? Math.max(0, Math.floor((Date.now() - Date.parse(selected.submittedAt)) / 3_600_000))
    : null
  const subjectLabel = selected.subjects.length > 0
    ? selected.subjects.join(', ')
    : 'Sin materias registradas'

  return (
    <div className="flex min-h-full flex-col md:h-full">
      {header}
      <div className="mt-5 grid grid-cols-1 overflow-visible rounded-card border border-g200 bg-white shadow-sm md:min-h-0 md:flex-1 md:grid-cols-[280px_minmax(0,1fr)] md:overflow-hidden xl:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="max-h-64 overflow-y-auto border-b border-g200 bg-g50 p-3 md:max-h-full md:border-b-0 md:border-r">
          <p className="mb-2 px-2 text-[12px] font-semibold text-g600">
            {records.filter((item) => item.verificationStatus === 'pending' || item.verificationStatus === 'in_review').length} expedientes pendientes
          </p>
          <div className="flex flex-col gap-2">
            {records.map((item) => {
              const itemAgeHours = item.submittedAt
                ? Math.max(0, Math.floor((Date.now() - Date.parse(item.submittedAt)) / 3_600_000))
                : null
              const itemCanDecide =
                item.verificationStatus === 'pending' || item.verificationStatus === 'in_review'
              return (
                <button
                  key={item.userId}
                  onClick={() => {
                    setSelectedId(item.userId)
                    setChecks({ name: false, title: false, license: false })
                    setActionError(null)
                  }}
                  className={cx('w-full rounded-btn border p-3 text-left', selectedId === item.userId ? 'border-ink bg-white shadow-sm' : 'border-g200 bg-white')}
                >
                  <div className="flex justify-between gap-2">
                    <p className="truncate font-bold">{item.tutorName}</p>
                    <StatusChip status={statusLabels[item.verificationStatus]} />
                  </div>
                  <p className="mt-1 truncate text-[12px] text-g600">
                    {item.subjects.length > 0 ? item.subjects.join(', ') : 'Sin materias registradas'}
                  </p>
                  {(!item.credentialDocuments.some((document) => document.kind === 'title') ||
                    !item.credentialDocuments.some((document) => document.kind === 'license')) && (
                    <p className="mt-1 text-[12px] font-semibold text-warn">
                      Expediente incompleto · faltan documentos
                    </p>
                  )}
                  {itemAgeHours !== null && itemCanDecide && (
                    <p className={cx('mt-2 flex items-center gap-1 text-[12px] font-bold', itemAgeHours > 48 ? 'text-err' : 'text-g600')}>
                      <Clock size={13} aria-hidden />{itemAgeHours} h en espera{itemAgeHours > 48 && ' · Supera 48 h'}
                    </p>
                  )}
                </button>
              )
            })}
          </div>
        </aside>
        <main className="grid min-h-0 grid-cols-1 md:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="min-w-0 overflow-y-auto p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[20px] font-bold">Expediente de {selected.tutorName}</h2>
                <p className="text-g600">{subjectLabel}</p>
              </div>
              <StatusChip status={statusLabels[selected.verificationStatus]} />
            </div>
            {ageHours !== null && (
              <p className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-g600">
                <Clock size={15} aria-hidden /> Enviado hace {ageHours} h
              </p>
            )}
            {actionError && <p role="alert" className="mt-3 rounded-btn border border-err bg-err-bg p-3 font-semibold text-err">{actionError}</p>}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ['title', 'Título profesional'],
                ['license', 'Cédula profesional'],
              ] as const).map(([kind, title]) => {
                const documents = selected.credentialDocuments.filter((document) => document.kind === kind)
                return (
                  <article key={kind} className="rounded-card border border-g200 p-4">
                    <FileText size={24} aria-hidden />
                    <h3 className="mt-3 font-bold">{title}</h3>
                    {documents.length === 0 ? (
                      <p className="mt-1 text-[12px] text-g600">Documento no recibido</p>
                    ) : (
                      <ul className="mt-2 flex flex-col gap-3">
                        {documents.map((document) => (
                          <li key={document.storagePath} className="min-w-0">
                            <p className="truncate text-[12px] text-g600">{document.fileName}</p>
                            <Button
                              full
                              variant="secondary"
                              className="mt-2"
                              disabled={openingPath === document.storagePath}
                              onClick={() => void openDocument(document.storagePath)}
                            >
                              {openingPath === document.storagePath ? 'Abriendo…' : 'Abrir documento privado'}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                )
              })}
            </div>
            <section className="mt-5 rounded-card border border-g200 p-4">
              <h3 className="font-bold">Datos del Tutor</h3>
              <div className="mt-3 flex items-center gap-3">
                {selected.photoUrl ? (
                  <img
                    src={selected.photoUrl}
                    alt={`Foto de perfil de ${selected.tutorName}`}
                    className="size-20 rounded-full border border-g200 object-cover"
                  />
                ) : (
                  <span className="grid size-20 place-items-center rounded-full bg-g100 text-[20px] font-bold text-g600">
                    {selected.tutorName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div>
                  <p className="font-semibold">Foto de perfil</p>
                  <p className="text-[13px] text-g600">
                    {selected.photoUrl ? 'Imagen disponible para revisión.' : 'El Tutor todavía no ha subido una foto.'}
                  </p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
                <div><dt className="text-g600">Nombre</dt><dd className="font-semibold">{selected.tutorName}</dd></div>
                <div><dt className="text-g600">Nivel educativo</dt><dd className="font-semibold">{selected.educationLevel || 'Sin información'}</dd></div>
                <div><dt className="text-g600">Materias</dt><dd className="font-semibold">{subjectLabel}</dd></div>
                <div><dt className="text-g600">Estado de revisión</dt><dd><StatusChip status={statusLabels[selected.verificationStatus]} /></dd></div>
              </dl>
              {selected.rejectionReason && (
                <p className="mt-3 rounded-btn border border-err bg-err-bg p-3 text-[13px] text-err">
                  Motivo de rechazo registrado: {selected.rejectionReason}
                </p>
              )}
            </section>
          </section>
          <aside className="overflow-y-auto border-t border-g200 bg-g50 p-4 sm:p-5 md:border-l md:border-t-0">
            <h2 className="text-[18px] font-bold">Checklist</h2>
            <p className="mt-1 text-[12px] text-g600">Abre los documentos privados y confirma cada punto.</p>
            <div className="mt-4 flex flex-col gap-2">
              {([
                ['name', 'Nombre coincide', 'El nombre es idéntico en cuenta, título y cédula.'],
                ['title', 'Título revisado', 'Revisaste el documento de título profesional.'],
                ['license', 'Cédula válida', 'El número y datos profesionales son vigentes.'],
              ] as const).map(([key, title, detail]) => (
                <button key={key} type="button" role="checkbox" aria-checked={checks[key]} onClick={() => setChecks((prev) => ({ ...prev, [key]: !prev[key] }))} className={cx('flex min-h-16 items-center gap-3 rounded-btn border p-3 text-left', checks[key] ? 'border-ok bg-ok-bg' : 'border-g300 bg-white')}>
                  {checks[key] ? <CheckCircle2 size={21} className="shrink-0 text-ok" aria-hidden /> : <span className="size-5 shrink-0 rounded border-2 border-g500" />}
                  <span><span className="block font-bold">{title}</span><span className="block text-[12px] text-g600">{detail}</span></span>
                </button>
              ))}
            </div>
            {!hasTitleDocument || !hasLicenseDocument ? (
              <p className="mt-4 rounded-btn border border-warn bg-warn-bg p-3 text-[12px] font-semibold text-warn">
                Expediente incompleto. No puedes aprobarlo hasta recibir título profesional y cédula; aún puedes rechazar la solicitud indicando el motivo.
              </p>
            ) : null}
            <Button
              full
              icon={BadgeCheck}
              className="mt-5"
              disabled={!canReview || !allChecked || saving}
              onClick={() => void saveDecision('verified')}
            >
              {saving ? 'Guardando…' : 'Aprobar y otorgar insignia'}
            </Button>
            <Button
              full
              variant="destructive"
              className="mt-2"
              disabled={!canDecide || saving}
              onClick={() => { setRejecting(true); setReason(''); setReasonError(false) }}
            >
              Rechazar solicitud
            </Button>
          </aside>
        </main>
      </div>
      {rejecting && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-6">
          <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-card bg-white p-6 shadow-xl">
            <h2 className="text-[20px] font-bold">Rechazar expediente</h2>
            <p className="mt-1 text-g600">
              El motivo quedará guardado para el Tutor. Esta acción conservará el expediente para mantener el historial.
            </p>
            <label htmlFor="reject-reason" className="mt-4 block text-[12px] font-semibold text-g700">Motivo obligatorio</label>
            <textarea
              id="reject-reason"
              rows={4}
              maxLength={1000}
              value={reason}
              onChange={(event) => { setReason(event.target.value); setReasonError(false) }}
              className={cx('mt-1 w-full rounded-btn border p-3', reasonError ? 'border-2 border-err' : 'border-g500')}
              placeholder="Describe qué documento o dato debe corregirse."
            />
            {reasonError && <p className="mt-1 font-semibold text-err">Escribe un motivo antes de rechazar.</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="text" disabled={saving} onClick={() => setRejecting(false)}>Cancelar</Button>
              <Button
                variant="destructive"
                disabled={saving || rejectionCountdown > 0}
                onClick={() => {
                  if (rejectionCountdown > 0) return
                  if (!reason.trim()) {
                    setReasonError(true)
                    return
                  }
                  void saveDecision('rejected', reason)
                }}
              >
                {saving
                  ? 'Guardando…'
                  : rejectionCountdown > 0
                    ? `Confirmar disponible en ${rejectionCountdown} s`
                    : 'Confirmar rechazo'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

type ModerationAction = 'Advertir' | 'Suspender perfil' | 'Descartar' | 'Mantener' | 'Ocultar'

function ModerationSection() {
  const [tab, setTab] = useState<'profiles' | 'reviews'>('profiles')
  const [action, setAction] = useState<ModerationAction | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState('')
  const profiles = INITIAL_REPORTED_PROFILES
  const reviews = INITIAL_REPORTED_REVIEWS

  const openAction = (next: ModerationAction) => {
    setAction(next)
    setReason('')
    setError(false)
  }

  return (
    <div>
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
        <div><h1 className="text-[28px] font-bold">Moderación</h1><p className="text-g600">Revisa evidencia y aplica cada acción de forma independiente.</p></div>
        {notice && <p role="status" className="rounded-btn bg-ok-bg px-4 py-3 font-semibold text-ok"><CheckCircle2 size={17} className="mr-2 inline" aria-hidden />{notice}</p>}
      </div>
      <div className="mt-5 flex gap-2 overflow-x-auto border-b border-g300" role="tablist">
        <button role="tab" aria-selected={tab === 'profiles'} onClick={() => setTab('profiles')} className={cx('min-h-12 shrink-0 border-b-2 px-3 font-semibold sm:px-5', tab === 'profiles' ? 'border-ink text-ink' : 'border-transparent text-g600')}>Perfiles reportados <span className="ml-1 rounded-full bg-err-bg px-2 py-1 text-[12px] text-err">{profiles.length}</span></button>
        <button role="tab" aria-selected={tab === 'reviews'} onClick={() => setTab('reviews')} className={cx('min-h-12 shrink-0 border-b-2 px-3 font-semibold sm:px-5', tab === 'reviews' ? 'border-ink text-ink' : 'border-transparent text-g600')}>Reseñas <span className="ml-1 rounded-full bg-warn-bg px-2 py-1 text-[12px] text-warn">{reviews.length}</span></button>
      </div>

      {tab === 'profiles' ? (
        profiles.length > 0 ? <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
          {profiles.map((profile) => (
            <article key={profile.id} className="rounded-card border border-g200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between"><div><p className="text-[12px] font-semibold text-g600">{profile.id}</p><h2 className="text-[18px] font-bold">{profile.name}</h2></div><span className="rounded-full bg-err-bg px-3 py-1 font-bold text-err">{profile.reports} reportes</span></div>
              <div className="mt-4 rounded-btn border border-err bg-err-bg p-3"><p className="text-[12px] font-semibold text-err">Infracción detectada</p><p className="font-bold text-err">{profile.issue}</p></div>
              <div className="mt-3 rounded-btn border border-g200 bg-g50 p-3"><p className="text-[12px] font-semibold text-g600">Evidencia · {profile.source}</p><p className="mt-1 font-medium">{profile.evidence}</p></div>
              <div className="mt-4 flex flex-wrap gap-2"><Button icon={MessageSquare} onClick={() => openAction('Advertir')}>Advertir</Button><Button variant="destructive" icon={UserX} onClick={() => openAction('Suspender perfil')}>Suspender perfil</Button><Button variant="secondary" onClick={() => openAction('Descartar')}>Descartar</Button></div>
            </article>
          ))}
        </div> : <p className="mt-4 rounded-card border border-dashed border-g300 bg-white p-6 text-center text-g600">No hay perfiles reportados.</p>
      ) : (
        <div className="mt-4">
          <div className="mb-4 flex items-start gap-3 rounded-card border border-info bg-info-bg p-4 text-info"><ShieldCheck size={22} className="shrink-0" aria-hidden /><div><p className="font-bold">Regla de moderación</p><p>Las críticas honestas no se ocultan; solo reseñas con insultos, datos personales o spam.</p></div></div>
          {reviews.length > 0 ? <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {reviews.map((review) => (
              <article key={review.id} className="rounded-card border border-g200 bg-white p-5 shadow-sm">
                <div className="flex justify-between"><div><p className="font-bold">{review.author} sobre {review.tutor}</p><p className="text-[12px] text-g600">{review.id}</p></div><span className="font-semibold text-err">{review.reports} {review.reports === 1 ? 'reporte' : 'reportes'}</span></div>
                <blockquote className="my-4 rounded-btn bg-g100 p-4 font-medium">“{review.text}”</blockquote>
                <p className="text-[12px] font-semibold text-g600">Evaluación</p><p className={cx('font-bold', review.issue === 'Crítica honesta' ? 'text-ok' : 'text-err')}>{review.issue}</p>
                <div className="mt-4 flex gap-2"><Button icon={Check} onClick={() => openAction('Mantener')}>Mantener</Button><Button variant="destructive" onClick={() => openAction('Ocultar')}>Ocultar</Button></div>
              </article>
            ))}
          </div> : <p className="rounded-card border border-dashed border-g300 bg-white p-6 text-center text-g600">No hay reseñas reportadas.</p>}
        </div>
      )}

      {action && <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-6"><div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-card bg-white p-6 shadow-xl"><h2 className="text-[20px] font-bold">Confirmar: {action}</h2><p className="mt-1 text-g600">La decisión quedará registrada y se notificará a la persona correspondiente.</p><label htmlFor="moderation-reason" className="mt-4 block text-[12px] font-semibold text-g700">Motivo obligatorio</label><textarea id="moderation-reason" rows={4} value={reason} onChange={(event) => { setReason(event.target.value); setError(false) }} className={cx('mt-1 w-full rounded-btn border p-3 outline-none', error ? 'border-2 border-err' : 'border-g500')} placeholder="Describe la evidencia y la regla aplicada." />{error && <p className="mt-1 font-semibold text-err">Escribe un motivo claro para continuar.</p>}<div className="mt-5 flex justify-end gap-2"><Button variant="text" onClick={() => setAction(null)}>Cancelar</Button><Button variant={action === 'Suspender perfil' || action === 'Ocultar' ? 'destructive' : 'primary'} onClick={() => { if (reason.trim().length < 10) { setError(true); return }; setNotice(`${action} aplicado correctamente.`); setAction(null) }}>Confirmar acción</Button></div></div></div>}
    </div>
  )
}

function PaymentsSection() {
  const { payments, loading, loadError, refresh } = useAdminOverview()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [resolvingDisputeId, setResolvingDisputeId] = useState<string | null>(null)
  const [resolutionError, setResolutionError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<{
    paymentId: string
    resolution: 'released' | 'refunded'
  } | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const todayKey = meridaDayKey(new Date())
  const volumeToday = payments
    .filter((payment) => payment.startsAt && meridaDayKey(new Date(payment.startsAt)) === todayKey)
    .reduce((sum, payment) => sum + payment.amountMxn, 0)
  const retained = payments.filter((payment) => payment.status === 'Retenido')
  const retainedMxn = retained.reduce((sum, payment) => sum + payment.amountMxn, 0)
  const refunded = payments.filter((payment) => payment.status === 'Reembolsado')
  const refundedMxn = refunded.reduce((sum, payment) => sum + payment.amountMxn, 0)
  const openDisputes = payments.filter((payment) => payment.status === 'En disputa')
  const resolvedDisputes = payments.filter(
    (payment) => payment.disputeReason && payment.disputeResolution,
  )
  const selected = payments.find((payment) => payment.id === selectedId) ?? null

  async function applyDisputeResolution() {
    if (!confirmation) return
    const request = confirmation
    setResolvingDisputeId(request.paymentId)
    setResolutionError(null)
    try {
      await resolveClassBookingDispute({
        bookingId: request.paymentId,
        resolution: request.resolution,
      })
      setConfirmation(null)
      refresh()
    } catch (error) {
      setResolutionError(error instanceof Error
        ? error.message
        : 'No se pudo resolver el reporte de la clase.')
    } finally {
      setResolvingDisputeId(null)
    }
  }

  return (
    <div>
      <div><h1 className="text-[28px] font-bold">Pagos y disputas</h1><p className="text-g600">Registro simulado de reservas y reportes. No se procesan cobros ni transferencias reales.</p></div>
      {loading && <p role="status" className="mt-3 text-g600">Cargando pagos simulados…</p>}
      {loadError && (
        <div className="mt-3 rounded-card border border-err bg-err-bg p-4 text-err">
          <p role="alert" className="font-semibold">{loadError}</p>
          <Button className="mt-3" variant="secondary" onClick={refresh}>Reintentar</Button>
        </div>
      )}
      <section className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Volumen simulado hoy" value={formatMoney(volumeToday)} detail={payments.length === 0 ? 'Sin reservas registradas' : 'Total simulado de las reservas de hoy'} icon={CircleDollarSign} />
        <KpiCard label="Pagos simulados retenidos" value={formatMoney(retainedMxn)} detail={retained.length === 0 ? 'Sin pagos retenidos' : `${retained.length} pagos en espera de confirmación/completado`} icon={Lock} />
        <KpiCard label="Disputas abiertas" value={String(openDisputes.length)} detail={openDisputes.length === 0 ? 'Sin reportes abiertos' : 'Pagos simulados en revisión'} icon={AlertTriangle} />
        <KpiCard label="Reembolsos simulados" value={formatMoney(refundedMxn)} detail={refunded.length === 0 ? 'Sin reservas rechazadas o canceladas' : `${refunded.length} pagos simulados devueltos`} icon={RotateCcw} />
      </section>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_1fr]">
        {loading ? (
          <p role="status" className="rounded-card border border-g200 bg-white p-6 text-g600">Cargando pagos y disputas…</p>
        ) : loadError ? null : (
          <ListState
            count={payments.length}
            emptyTitle="Sin pagos registrados"
            emptyDescription="Todavía no hay reservas de clase registradas. Al enviar una solicitud se crea el registro del pago simulado; no se realiza un cobro real."
            loadingLabel="Cargando pagos y disputas"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead className="bg-g100 text-[12px] text-g600">
                  <tr><th className="p-3">Reserva</th><th className="p-3">Alumno · Tutor</th><th className="p-3">Fecha</th><th className="p-3">Monto</th><th className="p-3">Estado</th></tr>
                </thead>
                <tbody className="divide-y divide-g200">
                  {payments.map((payment) => (
                    <tr key={payment.id} onClick={() => setSelectedId(payment.id)} className={cx('cursor-pointer hover:bg-g50', selectedId === payment.id && 'bg-g50')}>
                      <td className="p-3"><p className="font-semibold">{payment.subject ?? 'Clase'}</p><p className="text-[12px] text-g600">{payment.reservationId.slice(0, 8)}</p></td>
                      <td className="p-3"><p className="font-semibold">{payment.studentName}</p><p className="text-[12px] text-g600">{payment.tutorName}</p></td>
                      <td className="p-3">{payment.startsAt ? formatBookingDate(payment.startsAt) : 'Sin fecha'}</td>
                      <td className="p-3 font-semibold">{formatMoney(payment.amountMxn)}</td>
                      <td className="p-3"><StatusChip status={payment.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ListState>
        )}
        <aside className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          {selected ? (
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold">{selected.subject ?? 'Clase'}</h2>
                  <p className="text-[12px] text-g600">Reserva {selected.reservationId.slice(0, 8)} · {selected.startsAt ? formatBookingDate(selected.startsAt) : 'Sin fecha'}</p>
                </div>
                <StatusChip status={selected.status} />
              </div>
              <dl className="mt-4 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
                <div><dt className="text-g600">Alumno</dt><dd className="font-semibold">{selected.studentName}</dd></div>
                <div><dt className="text-g600">Tutor</dt><dd className="font-semibold">{selected.tutorName}</dd></div>
                <div><dt className="text-g600">Total simulado del Alumno</dt><dd className="font-semibold">{formatMoney(selected.amountMxn)}</dd></div>
                <div><dt className="text-g600">Cargo por servicio (10 %)</dt><dd className="font-semibold">{formatMoney(selected.serviceFeeMxn)}</dd></div>
                <div><dt className="text-g600">Comisión del tutor (15 %)</dt><dd className="font-semibold">{formatMoney(selected.tutorCommissionMxn)}</dd></div>
                <div><dt className="text-g600">Neto simulado para el Tutor</dt><dd className="font-semibold">{formatMoney(selected.tutorNetMxn)}</dd></div>
                <div><dt className="text-g600">Estado de la reserva</dt><dd className="font-semibold">{selected.bookingStatus ? BOOKING_STATUS_LABELS[selected.bookingStatus] ?? selected.bookingStatus : 'Sin información'}</dd></div>
                <div><dt className="text-g600">Método</dt><dd className="font-semibold">{selected.cardUsed}</dd></div>
              </dl>
              <p className="mt-4 rounded-btn bg-g50 p-3 text-[12px] text-g600">
                Simulación de flujo solamente. El estado cambia con la reserva: queda retenido mientras espera o está confirmada, se libera al completar la clase y se devuelve si se rechaza o cancela. No hay transacciones de dinero.
              </p>
              {!selected.simulatedPaymentMethod && (
                <p className="mt-2 rounded-btn border border-warn bg-warn-bg p-3 text-[12px] text-warn">
                  Reserva anterior al registro de pagos simulados: el importe es una referencia basada en la tarifa vigente al migrar, no un pago histórico registrado.
                </p>
              )}
            </div>
          ) : (
            <p className="grid min-h-48 place-items-center text-center text-g600">
              Selecciona un pago cuando haya operaciones registradas.
            </p>
          )}
        </aside>
      </div>
      <section className="mt-4 rounded-card border border-g200 bg-white p-5 shadow-sm">
        <h2 className="text-[18px] font-bold">Disputas</h2>
        {resolutionError && (
          <p role="alert" className="mt-3 rounded-btn border border-err bg-err-bg p-3 text-[13px] font-semibold text-err">
            {resolutionError}
          </p>
        )}
        {openDisputes.length > 0 ? (
          <ul className="mt-3 flex flex-col gap-2">
            {openDisputes.map((payment) => {
              const isConfirming = confirmation?.paymentId === payment.id
              const releaseAvailable = payment.endsAt !== undefined && Date.parse(payment.endsAt) <= now
              return (
                <li key={payment.id} className="rounded-btn border border-warn bg-warn-bg p-3 text-warn">
                  <p className="font-semibold">{payment.subject ?? 'Clase'} · {payment.studentName} con {payment.tutorName} · {formatMoney(payment.amountMxn)}</p>
                  <p className="mt-1 text-[13px]">{payment.disputeReason}: {payment.disputeDescription}</p>
                  <p className="mt-1 text-[12px]">Reportado por {payment.disputeReporterName ?? 'Participante'}{payment.disputeOpenedAt ? ` · ${formatBookingDate(payment.disputeOpenedAt)}` : ''}</p>
                  {isConfirming ? (
                    <div className="mt-3 rounded-btn border border-warn p-3">
                      <p className="text-[13px] font-semibold">
                        {confirmation.resolution === 'released'
                          ? '¿Confirmas la liberación simulada y marcar la clase como completada?'
                          : '¿Confirmas el reembolso simulado y cancelar la reserva si aún no se completó?'}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant={confirmation.resolution === 'refunded' ? 'destructive' : 'primary'}
                          disabled={resolvingDisputeId === payment.id}
                          loading={resolvingDisputeId === payment.id}
                          onClick={() => void applyDisputeResolution()}
                        >
                          Confirmar resolución
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={resolvingDisputeId === payment.id}
                          onClick={() => setConfirmation(null)}
                        >
                          Volver
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        disabled={!releaseAvailable || resolvingDisputeId !== null}
                        onClick={() => {
                          setResolutionError(null)
                          setConfirmation({ paymentId: payment.id, resolution: 'released' })
                        }}
                      >
                        Liberar y completar
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={resolvingDisputeId !== null}
                        onClick={() => {
                          setResolutionError(null)
                          setConfirmation({ paymentId: payment.id, resolution: 'refunded' })
                        }}
                      >
                        Reembolsar
                      </Button>
                    </div>
                  )}
                  {!releaseAvailable && (
                    <p className="mt-2 text-[12px]">
                      La liberación se habilitará después de la hora de término de la clase.
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-3 rounded-btn bg-g50 p-4 text-g600">No hay reportes de clase pendientes.</p>
        )}
        {resolvedDisputes.length > 0 && (
          <div className="mt-5">
            <h3 className="font-semibold">Reportes resueltos</h3>
            <ul className="mt-3 flex flex-col gap-2">
              {resolvedDisputes.map((payment) => (
                <li key={payment.id} className="rounded-btn border border-g200 bg-g50 p-3">
                  <p className="font-semibold">
                    {payment.subject ?? 'Clase'} · {payment.studentName} con {payment.tutorName} · {formatMoney(payment.amountMxn)}
                  </p>
                  <p className="mt-1 text-[13px]">{payment.disputeReason}: {payment.disputeDescription}</p>
                  <p className="mt-1 text-[12px] text-g600">
                    {payment.disputeResolution === 'released' ? 'Liberación simulada' : 'Reembolso simulado'}
                    {' · '}Resuelto por {payment.disputeResolvedByName ?? 'Admin'}
                    {payment.disputeResolvedAt ? ` · ${formatBookingDate(payment.disputeResolvedAt)}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}

function CommissionsSection() {
  const { payments, loading, loadError, refresh } = useAdminOverview()
  const released = payments.filter((payment) => payment.status === 'Liberado')
  const serviceFeesMxn = released.reduce((sum, payment) => sum + payment.serviceFeeMxn, 0)
  const commissionsMxn = released.reduce((sum, payment) => sum + payment.tutorCommissionMxn, 0)
  const tutorNetMxn = released.reduce((sum, payment) => sum + payment.tutorNetMxn, 0)
  const byTutor = new Map<string, { classes: number; commission: number; net: number }>()
  for (const payment of released) {
    const current = byTutor.get(payment.tutorName) ?? { classes: 0, commission: 0, net: 0 }
    current.classes += 1
    current.commission += payment.tutorCommissionMxn
    current.net += payment.tutorNetMxn
    byTutor.set(payment.tutorName, current)
  }
  const tutorRows = [...byTutor.entries()]
    .map(([tutorName, totals]) => ({ tutorName, ...totals }))
    .sort((a, b) => b.commission - a.commission)

  return (
    <section>
      <h1 className="text-[28px] font-bold">Comisiones y planes</h1>
      <p className="text-g600">Reglas vigentes de la plataforma y totales calculados con las clases completadas.</p>
      {loading && <p role="status" className="mt-3 text-g600">Cargando comisiones…</p>}
      {loadError && (
        <div className="mt-3 rounded-card border border-err bg-err-bg p-4 text-err">
          <p role="alert" className="font-semibold">{loadError}</p>
          <Button className="mt-3" variant="secondary" onClick={refresh}>Reintentar</Button>
        </div>
      )}
      <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <article className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <h2 className="text-[18px] font-bold">Reglas vigentes</h2>
          <dl className="mt-3 flex flex-col gap-3 text-[14px]">
            <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Cargo por servicio al alumno</dt><dd className="font-bold">10 % de la tarifa</dd></div>
            <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Comisión estándar del tutor</dt><dd className="font-bold">15 % de la tarifa</dd></div>
            <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Comisión de tutor destacado</dt><dd className="font-bold">5 % de la tarifa</dd></div>
          </dl>
          <p className="mt-4 text-[12px] text-g600">
            No existe una tabla de planes o comisiones en Supabase: estas son las reglas actuales de la plataforma
            (src/services/pagos.ts) y se aplican igual a todas las reservas. No hay planes distintos por tutor.
          </p>
        </article>
        <article className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <h2 className="text-[18px] font-bold">Totales de clases completadas</h2>
          {released.length === 0 ? (
            <p className="mt-3 rounded-btn bg-g50 p-4 text-g600">Sin clases completadas todavía: no hay comisiones ni cargos por servicio que mostrar.</p>
          ) : (
            <dl className="mt-3 flex flex-col gap-3 text-[14px]">
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Cargos por servicio (10 %)</dt><dd className="font-bold">{formatMoney(serviceFeesMxn)}</dd></div>
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Comisiones retenidas (15 % / 5 %)</dt><dd className="font-bold">{formatMoney(commissionsMxn)}</dd></div>
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Neto simulado para tutores</dt><dd className="font-bold">{formatMoney(tutorNetMxn)}</dd></div>
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Clases completadas</dt><dd className="font-bold">{released.length}</dd></div>
            </dl>
          )}
        </article>
      </div>
      <article className="mt-4 rounded-card border border-g200 bg-white p-5 shadow-sm">
        <h2 className="text-[18px] font-bold">Comisiones por tutor</h2>
        {tutorRows.length === 0 ? (
          <p className="mt-3 rounded-btn bg-g50 p-4 text-g600">Sin comisiones registradas.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead className="bg-g100 text-[12px] text-g600">
                <tr><th className="p-3">Tutor</th><th className="p-3">Clases completadas</th><th className="p-3">Comisión retenida</th><th className="p-3">Neto</th></tr>
              </thead>
              <tbody className="divide-y divide-g200">
                {tutorRows.map((row) => (
                  <tr key={row.tutorName}>
                    <td className="p-3 font-semibold">{row.tutorName}</td>
                    <td className="p-3">{row.classes}</td>
                    <td className="p-3 font-semibold">{formatMoney(row.commission)}</td>
                    <td className="p-3 font-semibold">{formatMoney(row.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  )
}

function MetricsSection() {
  const { users, payments, credentialReviews, loading, loadError, refresh } = useAdminOverview()
  const tutors = users.filter((user) => user.role === 'Tutor')
  const students = users.filter((user) => user.role === 'Alumno')
  const verifiedTutors = tutors.filter((user) => user.verificationStatus === 'verified')
  const pendingCredentials = credentialReviews.filter(
    (item) => item.verificationStatus === 'pending' || item.verificationStatus === 'in_review',
  )
  const suspended = users.filter((user) => user.status === 'Suspendido')
  const released = payments.filter((payment) => payment.status === 'Liberado')
  const retained = payments.filter((payment) => payment.status === 'Retenido')
  const refunded = payments.filter((payment) => payment.status === 'Reembolsado')
  const incomeMxn = released.reduce((sum, payment) => sum + payment.amountMxn, 0)
  const commissionsMxn = released.reduce((sum, payment) => sum + payment.tutorCommissionMxn, 0)
  const serviceFeesMxn = released.reduce((sum, payment) => sum + payment.serviceFeeMxn, 0)
  const rates = tutors
    .map((user) => user.hourlyRateMxn)
    .filter((rate): rate is number => rate !== null)
  const averageRate = rates.length > 0 ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : 0
  const todayKey = meridaDayKey(new Date())
  const last30Days = payments.filter(
    (payment) =>
      payment.startsAt &&
      (Date.now() - Date.parse(payment.startsAt)) / 86_400_000 <= 30 &&
      Date.parse(payment.startsAt) <= Date.now(),
  )
  const incomeLast30Days = last30Days
    .filter((payment) => payment.status === 'Liberado')
    .reduce((sum, payment) => sum + payment.amountMxn, 0)
  const topTutors = [...tutors]
    .sort((a, b) => b.classes - a.classes)
    .slice(0, 5)

  return (
    <div>
      <div><h1 className="text-[28px] font-bold">Métricas</h1><p className="text-g600">Reservas, usuarios e ingresos en MXN, calculados con los datos de Supabase.</p></div>
      {loading && <p role="status" className="mt-3 text-g600">Cargando métricas…</p>}
      {loadError && (
        <div className="mt-3 rounded-card border border-err bg-err-bg p-4 text-err">
          <p role="alert" className="font-semibold">{loadError}</p>
          <Button className="mt-3" variant="secondary" onClick={refresh}>Reintentar</Button>
        </div>
      )}
      <section className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Usuarios registrados" value={loading ? '…' : String(users.length)} detail={`${students.length} alumnos · ${tutors.length} tutores`} icon={Users} />
        <KpiCard label="Tutores verificados" value={loading ? '…' : String(verifiedTutors.length)} detail={pendingCredentials.length === 0 ? 'Sin expedientes pendientes' : `${pendingCredentials.length} expedientes pendientes`} icon={BadgeCheck} />
        <KpiCard label="Reservas registradas" value={loading ? '…' : String(payments.length)} detail={`${released.length} completadas · ${retained.length} retenidas · ${refunded.length} reembolsadas`} icon={CalendarIcon} />
        <KpiCard label="Cuentas suspendidas" value={loading ? '…' : String(suspended.length)} detail={suspended.length === 0 ? 'Sin suspensiones activas' : 'Cuentas suspendidas'} icon={UserX} />
        <KpiCard label="Ingresos totales" value={formatMoney(incomeMxn)} detail={released.length === 0 ? 'Sin clases completadas' : `${released.length} clases completadas cobradas`} icon={CircleDollarSign} />
        <KpiCard label="Ingresos últimos 30 días" value={formatMoney(incomeLast30Days)} detail={last30Days.length === 0 ? 'Sin reservas en los últimos 30 días' : `${last30Days.length} reservas en los últimos 30 días`} icon={BarChart3} />
        <KpiCard label="Comisiones totales" value={formatMoney(commissionsMxn)} detail={released.length === 0 ? 'Sin clases completadas' : 'Comisión del tutor sobre clases completadas'} icon={CreditCard} />
        <KpiCard label="Tarifa promedio por hora" value={rates.length === 0 ? 'Sin datos' : formatMoney(averageRate)} detail={rates.length === 0 ? 'Ningún tutor tiene tarifa registrada' : `${rates.length} tutores con tarifa`} icon={CircleDollarSign} />
      </section>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <h2 className="text-[18px] font-bold">Reservas por estado de pago</h2>
          {payments.length === 0 ? (
            <p className="mt-3 rounded-btn bg-g50 p-4 text-g600">Sin reservas registradas.</p>
          ) : (
            <dl className="mt-3 flex flex-col gap-3 text-[14px]">
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Liberadas (completadas)</dt><dd className="font-bold">{released.length} · {formatMoney(incomeMxn)}</dd></div>
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Retenidas (pendientes o confirmadas)</dt><dd className="font-bold">{retained.length} · {formatMoney(retained.reduce((sum, payment) => sum + payment.amountMxn, 0))}</dd></div>
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Reembolsadas (canceladas o rechazadas)</dt><dd className="font-bold">{refunded.length} · {formatMoney(refunded.reduce((sum, payment) => sum + payment.amountMxn, 0))}</dd></div>
              <div className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3"><dt className="font-semibold">Cargos por servicio cobrados</dt><dd className="font-bold">{formatMoney(serviceFeesMxn)}</dd></div>
            </dl>
          )}
        </section>
        <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <h2 className="text-[18px] font-bold">Tutores con más clases</h2>
          {topTutors.length === 0 || topTutors.every((user) => user.classes === 0) ? (
            <p className="mt-3 rounded-btn bg-g50 p-4 text-g600">Sin clases registradas por tutor.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {topTutors.map((user) => (
                <li key={user.id} className="flex items-center justify-between gap-3 rounded-btn bg-g50 p-3">
                  <span className="font-semibold">{user.name}</span>
                  <span className="font-bold">{user.classes} {user.classes === 1 ? 'clase' : 'clases'}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12px] text-g600">Clases de hoy: {payments.filter((payment) => payment.startsAt && meridaDayKey(new Date(payment.startsAt)) === todayKey).length} reservas.</p>
        </section>
      </div>
    </div>
  )
}

function SettingsSection({ onLogoutToLogin }: { onLogoutToLogin?: () => void }) {
  const session = useAuthSession()
  const [mfaStatus, setMfaStatus] = useState<'loading' | 'enabled' | 'disabled' | 'unknown'>('loading')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null)
  const [savingPassword, setSavingPassword] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    let active = true
    void getSupabaseClient()
      .auth.mfa.listFactors()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setMfaStatus('unknown')
          return
        }
        setMfaStatus(data.totp.some((factor) => factor.status === 'verified') ? 'enabled' : 'disabled')
      })
      .catch(() => {
        if (active) setMfaStatus('unknown')
      })
    return () => {
      active = false
    }
  }, [])

  async function handlePasswordChange(event: FormEvent) {
    event.preventDefault()
    setPasswordError(null)
    setPasswordNotice(null)
    if (newPassword.length < 8) {
      setPasswordError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Las contraseñas no coinciden.')
      return
    }
    setSavingPassword(true)
    try {
      await updatePassword(newPassword)
      setPasswordNotice('Contraseña actualizada correctamente.')
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No se pudo actualizar la contraseña.')
    } finally {
      setSavingPassword(false)
    }
  }

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
      onLogoutToLogin?.()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.')
      setLoggingOut(false)
    }
  }

  return (
    <div>
      <div><h1 className="text-[28px] font-bold">Ajustes</h1><p className="text-g600">Cuenta, seguridad y sesión del administrador.</p></div>
      <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <h2 className="text-[18px] font-bold">Cuenta</h2>
          <dl className="mt-3 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
            <div><dt className="text-g600">Nombre</dt><dd className="font-semibold">{session?.fullName || 'Sin nombre registrado'}</dd></div>
            <div><dt className="text-g600">Correo</dt><dd className="font-semibold">{session?.email || 'Sin correo registrado'}</dd></div>
            <div><dt className="text-g600">Rol</dt><dd className="font-semibold">Administrador</dd></div>
            <div><dt className="text-g600">Verificación en dos pasos</dt><dd className="font-semibold">{mfaStatus === 'loading' ? 'Consultando…' : mfaStatus === 'enabled' ? 'Activada' : mfaStatus === 'disabled' ? 'No activada' : 'No se pudo verificar'}</dd></div>
          </dl>
          <p className="mt-4 rounded-btn bg-g50 p-3 text-[12px] text-g600">
            El acceso administrativo siempre pide el código de 6 dígitos de la aplicación autenticadora.
            Si la verificación no está activada, se te pedirá configurarla al iniciar sesión.
          </p>
        </section>
        <section className="rounded-card border border-g200 bg-white p-5 shadow-sm">
          <h2 className="text-[18px] font-bold">Cambiar contraseña</h2>
          <form noValidate className="mt-3 flex flex-col gap-3" onSubmit={(event) => void handlePasswordChange(event)}>
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-new-password" className="text-[12px] font-semibold text-g700">Contraseña nueva</label>
              <input
                id="admin-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setPasswordError(null); setPasswordNotice(null) }}
                autoComplete="new-password"
                className="min-h-12 w-full rounded-btn border border-g500 px-4 outline-none focus:border-ink"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-confirm-password" className="text-[12px] font-semibold text-g700">Confirmar contraseña nueva</label>
              <input
                id="admin-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setPasswordError(null); setPasswordNotice(null) }}
                autoComplete="new-password"
                className="min-h-12 w-full rounded-btn border border-g500 px-4 outline-none focus:border-ink"
              />
            </div>
            <p className="text-[12px] text-g600">Mínimo 8 caracteres.</p>
            {passwordError && <p role="alert" className="rounded-btn border border-err bg-err-bg p-3 font-semibold text-err">{passwordError}</p>}
            {passwordNotice && <p role="status" className="rounded-btn bg-ok-bg p-3 font-semibold text-ok">{passwordNotice}</p>}
            <Button type="submit" loading={savingPassword}>Guardar contraseña nueva</Button>
          </form>
        </section>
      </div>
      <section className="mt-4 rounded-card border border-g200 bg-white p-5 shadow-sm">
        <h2 className="text-[18px] font-bold">Sesión</h2>
        <p className="mt-1 text-g600">Cierra la sesión administrativa en este dispositivo.</p>
        <Button variant="secondary" className="mt-3" loading={loggingOut} onClick={() => void handleLogout()}>Cerrar sesión</Button>
      </section>
    </div>
  )
}

export function AdminApp({
  sessions,
  draftEmail,
  draftPassword,
  onBackFromLogin,
  onSwitchRoleFromLogin,
  onLogoutToLogin,
}: {
  sessions: ClassSession[]
  draftEmail?: string
  draftPassword?: string
  onBackFromLogin?: () => void
  onSwitchRoleFromLogin?: (role: 'alumno' | 'tutor', draft: { email: string; password: string }) => void
  onLogoutToLogin?: () => void
}) {
  const session = useAuthSession()
  const authenticated = session?.role === 'admin'
  const adminName = session?.fullName || session?.email || 'Admin'
  const adminInitials = adminName
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const [section, setSection] = useState<AdminSection>('home')
  const [globalQuery, setGlobalQuery] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const sectionLabel = SIDEBAR_ITEMS.find(([key]) => key === section)?.[1] ?? 'Admin'
  const handleAdminLogout = async () => {
    setUserMenuOpen(false)
    setMobileNavOpen(false)
    setSection('home')
    try {
      await logout()
      onLogoutToLogin?.()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.')
    }
  }

  if (!authenticated) {
    return (
      <AdminLogin
        initialEmail={draftEmail}
        initialPassword={draftPassword}
        onBack={onBackFromLogin}
        onSwitchRole={onSwitchRoleFromLogin}
      />
    )
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white">
      {mobileNavOpen && <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Cerrar navegación" className="fixed inset-0 z-40 bg-black/50 md:hidden" />}
      <aside className={cx('fixed inset-y-0 left-0 z-50 flex w-72 shrink-0 flex-col bg-ink text-white shadow-xl transition-transform md:static md:z-auto md:shadow-none md:transition-[width]', sidebarOpen ? 'md:w-64' : 'md:w-20', mobileNavOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0')}>
        <div className="flex h-16 items-center gap-3 border-b border-g700 px-4"><span className="grid size-10 shrink-0 place-items-center rounded-btn bg-white text-ink"><ShieldCheck size={21} aria-hidden /></span><div className={cx('flex-1', !sidebarOpen && 'md:hidden')}><p className="font-bold">TutorClick</p><p className="text-[12px] text-g300">Panel Admin</p></div><button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Cerrar menú" className="grid size-11 place-items-center rounded-full hover:bg-g700 md:hidden"><X size={20} aria-hidden /></button></div>
        <nav aria-label="Secciones de Admin" className="flex flex-1 flex-col gap-1 p-3">
          {SIDEBAR_ITEMS.map(([key, label, Icon]) => (
            <button key={key} type="button" onClick={() => { setSection(key); setMobileNavOpen(false) }} aria-current={section === key ? 'page' : undefined} className={cx('flex min-h-12 items-center gap-3 rounded-btn px-3 text-left font-semibold', section === key ? 'bg-white text-ink' : 'text-g200 hover:bg-g700')}>
              <Icon size={20} className="shrink-0" aria-hidden /><span className={cx('truncate', !sidebarOpen && 'md:hidden')}>{label}</span>
            </button>
          ))}
        </nav>
        <button type="button" onClick={handleAdminLogout} className="m-3 flex min-h-12 items-center gap-3 rounded-btn px-3 font-semibold text-g200 hover:bg-g700"><Lock size={20} aria-hidden /><span className={cx(!sidebarOpen && 'md:hidden')}>Cerrar sesión</span></button>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-g200 bg-white px-3 sm:gap-4 sm:px-5">
          <button type="button" onClick={() => setMobileNavOpen(true)} aria-label="Abrir navegación" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-g100 md:hidden"><Menu size={22} aria-hidden /></button>
          <button type="button" onClick={() => setSidebarOpen((value) => !value)} aria-label="Alternar sidebar" className="hidden size-11 shrink-0 place-items-center rounded-full hover:bg-g100 md:grid"><Menu size={22} aria-hidden /></button>
          <span className="min-w-0 flex-1 truncate font-bold md:hidden">{sectionLabel}</span>
          <div className="relative hidden max-w-xl flex-1 sm:block"><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-g500" aria-hidden /><input value={globalQuery} onChange={(e) => setGlobalQuery(e.target.value)} placeholder="Buscar usuarios, reservas, pagos o disputas" aria-label="Búsqueda global" className="min-h-11 w-full rounded-btn border border-g500 bg-g50 pl-10 pr-4 outline-none focus:border-ink" /></div>
          <span className="hidden min-h-8 items-center gap-1 rounded-full bg-g100 px-3 text-[12px] font-semibold xl:inline-flex"><Clock size={14} aria-hidden /> Mérida (UTC-6)</span>
          <NotificationBell onOpenReview={() => setSection('verification')} />
          <ThemeToggle />
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              aria-label={`Cuenta de ${adminName}`}
              onClick={() => setUserMenuOpen((open) => !open)}
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-btn border border-g200 bg-white px-2 py-1.5 text-left hover:border-ink hover:bg-g50 sm:gap-2.5 sm:px-3"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-bold text-white" aria-hidden>{adminInitials}</span>
              <span className="hidden sm:block">
                <span className="block text-[14px] font-semibold leading-tight text-ink">{adminName}</span>
                <span className="block text-[12px] leading-tight text-g600">Administrador</span>
              </span>
              <ChevronDown size={16} className="hidden shrink-0 text-g600 sm:block" aria-hidden />
            </button>
            {userMenuOpen && (
              <div
                role="menu"
                aria-label="Menú de usuario"
                className="absolute right-0 top-full z-40 mt-2 w-56 rounded-card border border-g200 bg-white p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleAdminLogout}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-btn px-3 text-left text-[14px] font-semibold text-err hover:bg-err-bg"
                >
                  <Lock size={17} aria-hidden />
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto bg-g50 p-3 sm:p-6">
          {globalQuery && <div role="status" className="mb-4 flex items-center justify-between rounded-btn border border-info bg-info-bg p-3 text-info"><span className="flex items-center gap-2 font-semibold"><Search size={17} aria-hidden /> Búsqueda global: “{globalQuery}”</span><button type="button" onClick={() => setGlobalQuery('')} className="grid size-9 place-items-center" aria-label="Limpiar búsqueda"><X size={17} /></button></div>}
          {section === 'home' && <AdminHome onNavigate={setSection} />}
          {section === 'users' && <UsersSection sessions={sessions} />}
          {section === 'verification' && <VerificationSection />}
          {section === 'moderation' && <ModerationSection />}
          {section === 'payments' && <PaymentsSection />}
          {section === 'commissions' && <CommissionsSection />}
          {section === 'metrics' && <MetricsSection />}
          {section === 'settings' && <SettingsSection onLogoutToLogin={onLogoutToLogin} />}
        </main>
      </div>
    </div>
  )
}

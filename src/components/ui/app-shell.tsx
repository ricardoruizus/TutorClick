import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Bell, CheckCheck, Moon, Sun } from 'lucide-react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { useAuthSession } from '../../services/auth'
import { subscribeToMyMessages } from '../../services/mensajes'
import { subscribeToMyBookings } from '../../services/agenda'
import {
  getAdminUnreadSummary,
  getUnreadSummary,
  markAllNotificationsRead,
  markMessageThreadRead,
  markNotificationRead,
  subscribeToTutorProfiles,
  type AdminUnreadSummary,
  type UnreadSummary,
} from '../../services/notificaciones'

const cx = (...values: (string | false | undefined)[]) => values.filter(Boolean).join(' ')

/* -------------------- Modo oscuro -------------------- */

const THEME_STORAGE_KEY = 'tutorclick-theme'

export type ThemePreference = 'light' | 'dark'

function getStoredTheme(): ThemePreference | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return value === 'dark' || value === 'light' ? value : null
  } catch {
    return null
  }
}

/** Tema inicial: preferencia guardada, o `prefers-color-scheme` si no hay ninguna. */
export function resolveInitialTheme(): ThemePreference {
  const stored = getStoredTheme()
  if (stored) return stored
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

/** Aplica el tema poniendo/quitando `.dark` en <html>. */
export function applyTheme(theme: ThemePreference): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

/**
 * Tema actual con persistencia en localStorage. Si no hay preferencia
 * guardada, sigue los cambios de `prefers-color-scheme` del sistema.
 */
export function useTheme(): { theme: ThemePreference; toggle: () => void } {
  const [theme, setTheme] = useState<ThemePreference>(() => resolveInitialTheme())

  useEffect(() => {
    applyTheme(theme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Sin acceso a localStorage, el tema solo vive en esta sesión.
    }
  }, [theme])

  useEffect(() => {
    if (getStoredTheme()) return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => {
      setTheme(event.matches ? 'dark' : 'light')
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  return { theme, toggle: () => setTheme((current) => (current === 'dark' ? 'light' : 'dark')) }
}

/** Interruptor Sol/Luna del encabezado. */
export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      aria-pressed={dark}
      title={dark ? 'Modo claro' : 'Modo oscuro'}
      className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-g100"
    >
      {dark ? <Sun size={21} aria-hidden /> : <Moon size={21} aria-hidden />}
    </button>
  )
}

/* -------------------- Notificaciones -------------------- */

function formatNotificationTime(createdAt: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Merida',
  }).format(new Date(createdAt))
}

/**
 * Campana de notificaciones del encabezado.
 *
 * Cuenta mensajes entrantes sin leer + notificaciones de reservas sin leer
 * (datos que ya existen: `conversation_messages` y `class_notifications`) y
 * se actualiza en tiempo real con las suscripciones que ya tenían
 * `mensajes.ts` y `agenda.ts`. El panel permite marcar como leídas (una por
 * una o todas). No navega a Mensajes: el AppShell no conoce la navegación
 * interna de cada app (eso vive en `routes/index.tsx` y en cada pantalla).
 *
 * Para el admin (`onOpenReview` presente, sesión con rol admin) la campana
 * muestra los expedientes de tutores pendientes de revisión, con actualización
 * en tiempo real cuando la tabla lo permite; al pulsar un expediente llama a
 * `onOpenReview` (por ejemplo, ir a la sección Verificación del panel).
 */
export function NotificationBell({ onOpenReview }: { onOpenReview?: (userId: string) => void } = {}) {
  const session = useAuthSession()
  const role = session?.role === 'alumno' || session?.role === 'tutor' ? session.role : null
  const isAdmin = session?.role === 'admin'
  const [summary, setSummary] = useState<UnreadSummary | null>(null)
  const [adminSummary, setAdminSummary] = useState<AdminUnreadSummary | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!role) {
      setSummary(null)
      return
    }
    let cancelled = false
    const refresh = async () => {
      try {
        const next = await getUnreadSummary(role)
        if (!cancelled) {
          setSummary(next)
          setError(null)
        }
      } catch (loadError) {
        // Sin Supabase configurado o sin sesión, la campana queda sin distintivo.
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar las notificaciones.')
      }
    }
    void refresh()
    const channels: RealtimeChannel[] = []
    try {
      channels.push(subscribeToMyMessages(() => void refresh()))
      channels.push(subscribeToMyBookings(() => void refresh()))
    } catch {
      // Si Realtime no está disponible, la campana sigue con la carga inicial.
    }
    return () => {
      cancelled = true
      for (const channel of channels) void channel.unsubscribe()
    }
  }, [role])

  useEffect(() => {
    if (!isAdmin) {
      setAdminSummary(null)
      return
    }
    let cancelled = false
    const refreshAdmin = async () => {
      try {
        const next = await getAdminUnreadSummary()
        if (!cancelled) {
          setAdminSummary(next)
          setError(null)
        }
      } catch (loadError) {
        // Sin Supabase configurado o sin sesión, la campana queda sin distintivo.
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar las notificaciones.')
      }
    }
    void refreshAdmin()
    const channels: RealtimeChannel[] = []
    try {
      channels.push(subscribeToTutorProfiles(() => void refreshAdmin()))
      channels.push(subscribeToMyBookings(() => void refreshAdmin()))
    } catch {
      // Si Realtime no está disponible, la campana sigue con la carga inicial.
    }
    return () => {
      cancelled = true
      for (const channel of channels) void channel.unsubscribe()
    }
  }, [isAdmin])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open ])

  const refresh = async () => {
    if (isAdmin) {
      setLoading(true)
      try {
        setAdminSummary(await getAdminUnreadSummary())
        setError(null)
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar las notificaciones.')
      } finally {
        setLoading(false)
      }
      return
    }
    if (!role) return
    setLoading(true)
    try {
      setSummary(await getUnreadSummary(role))
      setError(null)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar las notificaciones.')
    } finally {
      setLoading(false)
    }
  }

  const handleTogglePanel = () => {
    const next = !open
    if (next) void refresh()
    setOpen(next)
  }

  const handleMarkOneMessage = async (conversationId: string) => {
    try {
      await markMessageThreadRead(conversationId)
      await refresh()
    } catch {
      // Si no se pudo marcar, el distintivo se mantiene hasta el próximo refresco.
    }
  }

  const handleMarkOneNotification = async (notificationId: string) => {
    try {
      await markNotificationRead(notificationId)
      await refresh()
    } catch {
      // Si no se pudo marcar, el distintivo se mantiene hasta el próximo refresco.
    }
  }

  const handleMarkAllRead = async () => {
    if (!summary || summary.unreadTotal === 0) return
    setMarkingAll(true)
    try {
      await markAllNotificationsRead(summary)
      await refresh()
    } catch {
      // Si algo falló, el distintivo se mantiene hasta el próximo refresco.
    } finally {
      setMarkingAll(false)
    }
  }

  const unreadTotal = isAdmin ? (adminSummary?.unreadTotal ?? 0) : (summary?.unreadTotal ?? 0)

  return (
    <div ref={panelRef} className="relative shrink-0">
      <button
        type="button"
        onClick={handleTogglePanel}
        aria-label={unreadTotal > 0 ? `Notificaciones, ${unreadTotal} sin leer` : 'Notificaciones'}
        aria-expanded={open}
        aria-haspopup="true"
        title="Notificaciones"
        className="relative grid size-11 place-items-center rounded-full hover:bg-g100"
      >
        <Bell size={21} aria-hidden />
        {unreadTotal > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-err px-1 text-[11px] font-bold leading-5 text-white">
            {unreadTotal > 99 ? '99+' : unreadTotal}
          </span>
        )}
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Cerrar notificaciones"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div
            role="dialog"
            aria-label="Notificaciones"
            className="absolute right-0 top-full z-50 mt-2 flex max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-card border border-g200 bg-white shadow-xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-g200 px-4 py-3">
              <p className="font-bold">Notificaciones</p>
              {summary && summary.unreadTotal > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-btn px-2 text-[13px] font-semibold text-info hover:bg-info-bg disabled:text-g500"
                >
                  <CheckCheck size={16} aria-hidden />
                  {markingAll ? 'Marcando…' : 'Marcar todas como leídas'}
                </button>
              )}
            </div>
            <div className="min-h-0 overflow-y-auto p-2">
              {!role && !isAdmin ? (
                <p className="p-3 text-[14px] text-g600">Inicia sesión para ver tus notificaciones.</p>
              ) : loading && !summary && !adminSummary ? (
                <p role="status" className="p-3 text-[14px] text-g600">Cargando notificaciones…</p>
              ) : error && !summary && !adminSummary ? (
                <p role="alert" className="p-3 text-[14px] text-err">{error}</p>
              ) : isAdmin ? (
                adminSummary && adminSummary.unreadTotal === 0 ? (
                  <p className="p-3 text-[14px] text-g600">Sin expedientes pendientes.</p>
                ) : (
                  <>
                    {adminSummary?.reviewItems.map((item) => (
                      <button
                        key={item.userId}
                        type="button"
                        onClick={() => {
                          setOpen(false)
                          onOpenReview?.(item.userId)
                        }}
                        className="flex w-full items-start gap-3 rounded-btn p-3 text-left hover:bg-g100"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn-bg text-warn">
                          <Bell size={17} aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">
                            Expediente pendiente de {item.tutorName}
                          </span>
                          <span className="block truncate text-[13px] text-g600">{item.subjects}</span>
                          <span className="mt-0.5 block text-[12px] font-semibold text-info">Revisar expediente</span>
                        </span>
                      </button>
                    ))}
                  </>
                )
              ) : summary && summary.unreadTotal === 0 ? (
                <p className="p-3 text-[14px] text-g600">Sin notificaciones nuevas.</p>
              ) : (
                <>
                  {summary?.messageItems.map((item) => (
                    <button
                      key={item.conversationId}
                      type="button"
                      onClick={() => void handleMarkOneMessage(item.conversationId)}
                      className="flex w-full items-start gap-3 rounded-btn p-3 text-left hover:bg-g100"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-info-bg text-info">
                        <Bell size={17} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">
                          {item.count === 1 ? '1 mensaje nuevo' : `${item.count} mensajes nuevos`} de {item.otherName}
                        </span>
                        <span className="block truncate text-[13px] text-g600">{item.subject}</span>
                        <span className="mt-0.5 block text-[12px] font-semibold text-info">Marcar como leído</span>
                      </span>
                    </button>
                  ))}
                  {summary?.notifications
                    .filter((notification) => notification.readAt === null)
                    .map((notification) => (
                      <button
                        key={notification.id}
                        type="button"
                        onClick={() => void handleMarkOneNotification(notification.id)}
                        className="flex w-full items-start gap-3 rounded-btn p-3 text-left hover:bg-g100"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn-bg text-warn">
                          <Bell size={17} aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold">{notification.title}</span>
                          <span className="block text-[13px] text-g600">{notification.message}</span>
                          <span className="mt-0.5 block text-[12px] text-g500">
                            {formatNotificationTime(notification.createdAt)} · Marcar como leída
                          </span>
                        </span>
                      </button>
                    ))}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/* -------------------- Marco principal -------------------- */

/**
 * Marco principal de la app.
 *
 * En celular (<768px) ocupa toda la pantalla, como antes.
 * En tablet y computadora ocupa todo el ancho disponible hasta un máximo
 * centrado, sin el marco de teléfono de 390px, sin borde grueso ni esquinas
 * redondeadas. La altura sigue siendo la de la ventana para que las listas
 * con scroll y la navegación inferior sigan funcionando igual; en
 * computadora se descuentan los 3rem del relleno (py-6) del contenedor
 * exterior para que el marco quepa exacto en la pantalla y la parte de
 * abajo (por ejemplo, el botón de la reserva) no quede cortada.
 *
 * El encabezado común trae la campana de notificaciones y el interruptor de
 * modo oscuro, visibles en todas las vistas que usan este marco (alumno,
 * tutor y acceso). El panel de admin no usa este marco: su propio encabezado
 * vive en `src/screens/admin/admin-app.tsx`.
 */
export function AppShell({
  children,
  label,
  className,
}: {
  children: ReactNode
  label?: string
  className?: string
}) {
  return (
    <div
      aria-label={label}
      className={cx(
        'relative flex h-dvh w-full flex-col overflow-hidden bg-white md:h-[calc(100dvh-3rem)]',
        'md:mx-auto md:max-w-7xl md:border-x md:border-g200',
        className,
      )}
    >
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-g200 bg-white px-3 sm:px-4">
        <span className="min-w-0 flex-1 truncate text-[16px] font-bold">TutorClick</span>
        <NotificationBell />
        <ThemeToggle />
      </header>
      {children}
    </div>
  )
}

/** Indicador discreto de que los mensajes se actualizan solos. */
export function LiveBadge({ live }: { live: boolean }) {
  if (!live) return null
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-bg px-2.5 py-1 text-[12px] font-bold text-ok">
      <span className="size-2 rounded-full bg-ok" aria-hidden />
      En vivo
    </span>
  )
}

import type { RealtimeChannel } from '@supabase/supabase-js'
import type { ClassNotificationRecord } from '../types'
import { listMyClassNotifications, markClassNotificationRead } from './agenda'
import { listMyConversations, markConversationRead } from './mensajes'
import { listTutorCredentialReviews } from './perfiles'
import { getSupabaseClient } from './supabase'

/**
 * Resumen de no leídas para la campana del encabezado.
 *
 * No crea ningún sistema nuevo: agrega lo que ya existe en el backend —
 * los mensajes entrantes no leídos de `conversation_messages` (vía
 * `listMyConversations`, que ya calcula `unreadForStudent/unreadForTutor`)
 * y las notificaciones de reservas de `class_notifications` (vía
 * `listMyClassNotifications`, que ya trae `read_at`). Tampoco crea tablas
 * ni migraciones.
 */

export type NotificationRole = 'alumno' | 'tutor'

export interface UnreadMessageItem {
  conversationId: string
  otherName: string
  subject: string
  count: number
}

export interface UnreadSummary {
  unreadMessages: number
  unreadNotifications: number
  unreadTotal: number
  /** Conversaciones con mensajes entrantes sin leer. */
  messageItems: UnreadMessageItem[]
  /** Todas las notificaciones de clase (leídas y no leídas, máx. 30). */
  notifications: ClassNotificationRecord[]
}

export async function getUnreadSummary(role: NotificationRole): Promise<UnreadSummary> {
  const [threads, notifications] = await Promise.all([
    listMyConversations(),
    listMyClassNotifications(),
  ])
  const messageItems: UnreadMessageItem[] = threads
    .map((thread) => ({
      conversationId: thread.id,
      otherName: role === 'alumno' ? thread.tutorName : thread.studentName,
      subject: thread.subject,
      count: role === 'alumno' ? thread.unreadForStudent : thread.unreadForTutor,
    }))
    .filter((item) => item.count > 0)
  const unreadMessages = messageItems.reduce((total, item) => total + item.count, 0)
  const unreadNotifications = notifications.filter(
    (notification) => notification.readAt === null,
  ).length
  return {
    unreadMessages,
    unreadNotifications,
    unreadTotal: unreadMessages + unreadNotifications,
    messageItems,
    notifications,
  }
}

/** Marca como leídas todas las conversaciones y notificaciones sin leer. */
export async function markAllNotificationsRead(summary: UnreadSummary): Promise<void> {
  await Promise.all([
    ...summary.messageItems.map((item) => markConversationRead(item.conversationId)),
    ...summary.notifications
      .filter((notification) => notification.readAt === null)
      .map((notification) => markClassNotificationRead(notification.id)),
  ])
}

/** Marca como leída una conversación (sus mensajes entrantes sin leer). */
export async function markMessageThreadRead(conversationId: string): Promise<void> {
  await markConversationRead(conversationId)
}

/** Marca como leída una notificación de clase. */
export async function markNotificationRead(notificationId: string): Promise<void> {
  await markClassNotificationRead(notificationId)
}

/* -------------------- Admin -------------------- */

/**
 * Expedientes de tutores pendientes de revisión (para la campana del admin).
 * Es lo que el admin tiene pendiente de atender: verificación en estado
 * `pending` o `in_review`, con los datos que ya devuelve
 * `listTutorCredentialReviews()`. No hay "marcar como leído": el expediente
 * se atiende en la sección Verificación del panel.
 */
export interface AdminReviewItem {
  userId: string
  tutorName: string
  subjects: string
  submittedAt: string | null
}

export interface AdminUnreadSummary {
  unreadTotal: number
  reviewItems: AdminReviewItem[]
}

export async function getAdminUnreadSummary(): Promise<AdminUnreadSummary> {
  const reviews = await listTutorCredentialReviews()
  const pending = reviews.filter(
    (review) => review.verificationStatus === 'pending' || review.verificationStatus === 'in_review',
  )
  return {
    unreadTotal: pending.length,
    reviewItems: pending.map((review) => ({
      userId: review.userId,
      tutorName: review.tutorName,
      subjects: review.subjects.join(', ') || 'Sin materias registradas',
      submittedAt: review.submittedAt,
    })),
  }
}

/**
 * Suscribe a los cambios de `tutor_profiles` (nuevos expedientes o cambios
 * de estado de verificación). Ojo: hoy `tutor_profiles` NO está en la
 * publicación `supabase_realtime` (solo lo están `conversation_messages`,
 * `conversations`, `class_bookings` y `class_notifications`), así que este
 * canal solo empezará a avisar cuando se aplique una migración que la añada;
 * mientras tanto la campana se actualiza al entrar y al abrir el panel.
 * Devuelve el canal; para dejar de escuchar, llama a `channel.unsubscribe()`.
 */
export function subscribeToTutorProfiles(onChange: () => void): RealtimeChannel {
  const channel = getSupabaseClient()
    .channel('admin-tutor-profiles')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tutor_profiles' },
      () => onChange(),
    )
    .subscribe()
  return channel
}

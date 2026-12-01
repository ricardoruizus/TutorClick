import type { ClassBookingStatus, Pago, PaymentStatus } from '../types'
import { getSupabaseClient } from './supabase'
import { listAdminUsers } from './usuarios'

export function calcStudentTotal(rate: number) {
  const serviceFee = Math.round(rate * 10) / 100
  return { rate, serviceFee, total: rate + serviceFee }
}

export function calcTutorNet(rate: number, featured = false) {
  const pct = featured ? 0.05 : 0.15
  const commission = Math.round(rate * pct * 100) / 100
  return { rate, commission, net: rate - commission, pctLabel: featured ? '5%' : '15%' }
}

function throwOnError(error: { message: string } | null, operation: string): void {
  if (error) throw new Error(`${operation}: ${error.message}`)
}

function toPaymentStatus(status: string): PaymentStatus {
  if (status === 'completed') return 'Liberado'
  if (status === 'cancelled' || status === 'rejected') return 'Reembolsado'
  if (
    status === 'pending_confirmation' ||
    status === 'confirmed' ||
    status === 'reschedule_pending'
  ) {
    return 'Retenido'
  }
  throw new Error('Supabase devolvió un estado de reserva no reconocido.')
}

interface ClassBookingPaymentRow {
  id: string
  tutor_user_id: string
  student_user_id: string
  subject: string
  starts_at: string
  status: string
}

/**
 * Registro de pagos del administrador, calculado con datos reales de Supabase.
 *
 * No existe una tabla de pagos ni una pasarela conectada: cada pago se deriva
 * de una reserva de clase (`class_bookings`) y de la tarifa por hora vigente
 * del tutor. El total que paga el alumno es la tarifa + 10 % de servicio y la
 * comisión del tutor es el 15 % de la tarifa (ver `calcStudentTotal` y
 * `calcTutorNet`). Una reserva completada es un pago liberado; una cancelada
 * o rechazada es un reembolso; el resto queda retenido.
 *
 * Limitación conocida: las políticas RLS de `class_bookings` solo permiten
 * leer las reservas a sus participantes, así que hoy un administrador recibe
 * una lista vacía aunque existan reservas. Para que el registro muestre las
 * reservas reales hace falta una función `security definer` de administrador
 * (por ejemplo `list_admin_bookings`) en una migración nueva; esta función ya
 * usa la tabla real, así que empezará a devolver pagos en cuanto ese acceso
 * exista. Las reservas cuyo tutor no tiene tarifa registrada no generan pago
 * porque su monto no se puede calcular.
 */
export async function listAdminPayments(): Promise<Pago[]> {
  const [bookingsResult, users] = await Promise.all([
    getSupabaseClient()
      .from('class_bookings')
      .select('id, tutor_user_id, student_user_id, subject, starts_at, status')
      .order('starts_at', { ascending: false }),
    listAdminUsers(),
  ])
  throwOnError(bookingsResult.error, 'No se pudieron cargar los pagos')

  const rows: ClassBookingPaymentRow[] = bookingsResult.data ?? []
  const usersById = new Map(users.map((user) => [user.id, user]))
  const payments: Pago[] = []

  for (const row of rows) {
    const tutor = usersById.get(row.tutor_user_id)
    if (!tutor || tutor.hourlyRateMxn === null) continue
    const student = usersById.get(row.student_user_id)
    const studentTotal = calcStudentTotal(tutor.hourlyRateMxn)
    const tutorCalc = calcTutorNet(tutor.hourlyRateMxn)
    payments.push({
      id: row.id,
      reservationId: row.id,
      studentName: student?.name ?? 'Alumno sin nombre registrado',
      tutorName: tutor.name,
      amountMxn: studentTotal.total,
      serviceFeeMxn: studentTotal.serviceFee,
      tutorCommissionMxn: tutorCalc.commission,
      tutorNetMxn: tutorCalc.net,
      status: toPaymentStatus(row.status),
      bookingStatus: row.status as ClassBookingStatus,
      cardUsed: 'Sin tarjeta registrada',
      subject: row.subject,
      startsAt: row.starts_at,
    })
  }

  return payments
}

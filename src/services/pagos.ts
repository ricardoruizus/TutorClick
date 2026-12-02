import type {
  ClassBookingStatus,
  DisputeResolution,
  Pago,
  PaymentStatus,
  SimulatedPaymentMethod,
} from '../types'
import { getSupabaseClient } from './supabase'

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

function toPaymentStatus(
  status: string,
  hasDispute: boolean,
  resolution: DisputeResolution | null,
): PaymentStatus {
  if (resolution === 'released') return 'Liberado'
  if (resolution === 'refunded') return 'Reembolsado'
  if (hasDispute) return 'En disputa'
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

interface AdminSimulatedPaymentRow {
  id: string
  student_name: string
  tutor_name: string
  subject: string
  starts_at: string
  ends_at: string
  booking_status: string
  simulated_payment_method: string | null
  hourly_rate_mxn: number | string
  service_fee_mxn: number | string
  simulated_total_mxn: number | string
  tutor_commission_mxn: number | string
  tutor_net_mxn: number | string
  dispute_reason: string | null
  dispute_description: string | null
  dispute_reporter_name: string | null
  dispute_opened_at: string | null
  dispute_resolution: string | null
  dispute_resolved_at: string | null
  dispute_resolved_by_name: string | null
}

function toNumber(value: number | string): number {
  const result = Number(value)
  if (!Number.isFinite(result) || result < 0) {
    throw new Error('Supabase devolvió un monto de pago simulado no válido.')
  }
  return result
}

/**
 * Reads demonstration-only payment records. A security-definer RPC verifies
 * the Admin role and returns bookings without exposing participant data through
 * the participant-only class_bookings RLS policy. No real payment is processed.
 */
export async function listAdminPayments(): Promise<Pago[]> {
  const { data, error } = await getSupabaseClient().rpc('list_admin_simulated_payments')
  throwOnError(error, 'No se pudieron cargar los pagos simulados')

  const rows: AdminSimulatedPaymentRow[] = data ?? []
  return rows.map((row) => {
    if (
      row.simulated_payment_method !== null &&
      row.simulated_payment_method !== 'card' &&
      row.simulated_payment_method !== 'transfer'
    ) {
      throw new Error('Supabase devolvió un método de pago simulado no reconocido.')
    }
    if (
      row.dispute_resolution !== null &&
      row.dispute_resolution !== 'released' &&
      row.dispute_resolution !== 'refunded'
    ) {
      throw new Error('Supabase devolvió una resolución de disputa no reconocida.')
    }
    if (
      row.booking_status !== 'pending_confirmation' &&
      row.booking_status !== 'confirmed' &&
      row.booking_status !== 'rejected' &&
      row.booking_status !== 'cancelled' &&
      row.booking_status !== 'reschedule_pending' &&
      row.booking_status !== 'completed'
    ) {
      throw new Error('Supabase devolvió un estado de reserva no reconocido.')
    }

    const method = row.simulated_payment_method as SimulatedPaymentMethod | null
    const hasDispute = row.dispute_reason !== null
    const disputeResolution = row.dispute_resolution as DisputeResolution | null
    return {
      id: row.id,
      reservationId: row.id,
      studentName: row.student_name,
      tutorName: row.tutor_name,
      amountMxn: toNumber(row.simulated_total_mxn),
      serviceFeeMxn: toNumber(row.service_fee_mxn),
      tutorCommissionMxn: toNumber(row.tutor_commission_mxn),
      tutorNetMxn: toNumber(row.tutor_net_mxn),
      status: toPaymentStatus(row.booking_status, hasDispute, disputeResolution),
      bookingStatus: row.booking_status as ClassBookingStatus,
      cardUsed: method === 'card'
        ? 'Tarjeta simulada'
        : method === 'transfer'
          ? 'Transferencia simulada'
          : 'Método no registrado (reserva anterior)',
      simulatedPaymentMethod: method,
      subject: row.subject,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      disputeReason: row.dispute_reason,
      disputeDescription: row.dispute_description,
      disputeReporterName: row.dispute_reporter_name,
      disputeOpenedAt: row.dispute_opened_at,
      disputeResolution,
      disputeResolvedAt: row.dispute_resolved_at,
      disputeResolvedByName: row.dispute_resolved_by_name,
    }
  })
}

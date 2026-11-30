import type { AdminUserRecord, ClassMode } from '../types'
import { getSupabaseClient } from './supabase'
import { getAdminProfilePhotoUrl } from './perfiles'

interface AdminUserRow {
  user_id: string
  full_name: string
  email: string
  avatar_path: string | null
  role: string
  joined_at: string
  account_status: string
  suspension_reason: string | null
  suspended_at: string | null
  class_count: number
  career: string | null
  preferred_mode: string | null
  student_service_zone: string | null
  biography: string | null
  subjects: string[] | null
  education_level: string | null
  hourly_rate_mxn: number | null
  class_modes: string[] | null
  tutor_service_zone: string | null
  travel_radius_km: number | null
  verification_status: string | null
  verification_rejection_reason: string | null
}

function throwOnError(error: { message: string } | null, operation: string): void {
  if (error) throw new Error(`${operation}: ${error.message}`)
}

export async function listAdminUsers(): Promise<AdminUserRecord[]> {
  const { data, error } = await getSupabaseClient().rpc('list_admin_users')
  throwOnError(error, 'No se pudieron cargar las cuentas de usuario')

  const rows: AdminUserRow[] = data ?? []
  return Promise.all(rows.map(async (row) => {
    if (row.role !== 'alumno' && row.role !== 'tutor') {
      throw new Error('Supabase devolvió un rol de usuario no reconocido.')
    }
    if (row.account_status !== 'active' && row.account_status !== 'suspended') {
      throw new Error('Supabase devolvió un estado de cuenta no reconocido.')
    }
    const preferredMode = row.preferred_mode
    if (
      preferredMode !== null &&
      preferredMode !== 'Presencial' &&
      preferredMode !== 'En línea' &&
      preferredMode !== 'Presencial y en línea'
    ) {
      throw new Error('Supabase devolvió una modalidad preferida no reconocida.')
    }
    const classModes = (row.class_modes ?? []).filter(
      (mode): mode is ClassMode => mode === 'Presencial' || mode === 'En línea',
    )
    if (classModes.length !== (row.class_modes ?? []).length) {
      throw new Error('Supabase devolvió una modalidad de tutor no reconocida.')
    }
    const verificationStatus = row.verification_status
    if (
      verificationStatus !== null &&
      verificationStatus !== 'pending' &&
      verificationStatus !== 'in_review' &&
      verificationStatus !== 'verified' &&
      verificationStatus !== 'rejected'
    ) {
      throw new Error('Supabase devolvió un estado de verificación no reconocido.')
    }

    return {
      id: row.user_id,
      name: row.full_name,
      photoUrl: await getAdminProfilePhotoUrl(row.role, row.avatar_path),
      email: row.email,
      role: row.role === 'alumno' ? 'Alumno' : 'Tutor',
      status: row.account_status === 'suspended' ? 'Suspendido' : 'Activo',
      joined: new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'medium',
        timeZone: 'America/Merida',
      }).format(new Date(row.joined_at)),
      suspensionReason: row.suspension_reason,
      suspendedAt: row.suspended_at,
      classes: row.class_count,
      reports: 0,
      career: row.career,
      preferredMode,
      studentServiceZone: row.student_service_zone,
      biography: row.biography,
      subjects: row.subjects ?? [],
      educationLevel: row.education_level,
      hourlyRateMxn: row.hourly_rate_mxn === null ? null : Number(row.hourly_rate_mxn),
      classModes,
      tutorServiceZone: row.tutor_service_zone,
      travelRadiusKm: row.travel_radius_km,
      verificationStatus,
      verificationRejectionReason: row.verification_rejection_reason,
    }
  }))
}

export async function setAdminUserSuspension(
  userId: string,
  suspended: boolean,
  reason?: string,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('set_admin_user_suspension', {
    p_user_id: userId,
    p_suspended: suspended,
    p_reason: reason ?? null,
  })
  throwOnError(error, suspended ? 'No se pudo suspender la cuenta' : 'No se pudo reactivar la cuenta')
}

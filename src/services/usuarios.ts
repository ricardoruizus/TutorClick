import type { AdminUserRecord } from '../types'
import { getSupabaseClient } from './supabase'

interface AdminUserRow {
  user_id: string
  full_name: string
  email: string
  role: string
  joined_at: string
  account_status: string
  class_count: number
}

function throwOnError(error: { message: string } | null, operation: string): void {
  if (error) throw new Error(`${operation}: ${error.message}`)
}

export async function listAdminUsers(): Promise<AdminUserRecord[]> {
  const { data, error } = await getSupabaseClient().rpc('list_admin_users')
  throwOnError(error, 'No se pudieron cargar las cuentas de usuario')

  const rows: AdminUserRow[] = data ?? []
  return rows.map((row) => {
    if (row.role !== 'alumno' && row.role !== 'tutor') {
      throw new Error('Supabase devolvió un rol de usuario no reconocido.')
    }
    if (row.account_status !== 'active' && row.account_status !== 'suspended') {
      throw new Error('Supabase devolvió un estado de cuenta no reconocido.')
    }

    return {
      id: row.user_id,
      name: row.full_name,
      email: row.email,
      role: row.role === 'alumno' ? 'Alumno' : 'Tutor',
      status: row.account_status === 'suspended' ? 'Suspendido' : 'Activo',
      joined: new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'medium',
        timeZone: 'America/Merida',
      }).format(new Date(row.joined_at)),
      classes: row.class_count,
      reports: 0,
    }
  })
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

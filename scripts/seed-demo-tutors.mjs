import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.VITE_SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const demoPassword = process.env.DEMO_TUTORS_PASSWORD
const confirmation = process.env.CONFIRM_DEMO_TUTOR_SEED

if (!supabaseUrl || !serviceRoleKey || !demoPassword) {
  throw new Error(
    'Define VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y DEMO_TUTORS_PASSWORD en .env.local.',
  )
}
if (demoPassword.length < 16) {
  throw new Error('DEMO_TUTORS_PASSWORD debe tener al menos 16 caracteres.')
}
if (confirmation !== 'YES') {
  throw new Error(
    'La carga crea 20 cuentas de prueba reservables. Confirma su uso con CONFIRM_DEMO_TUTOR_SEED=YES.',
  )
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const tutors = [
  {
    name: 'Valeria Canto Pech',
    subjects: ['Matemáticas', 'Física'],
    level: 'Universidad',
    rate: 260,
    modes: ['Presencial', 'En línea'],
    zone: 'Zona norte',
    radius: 12,
    days: [1, 3, 5],
    start: '09:00',
    end: '13:00',
    biography: 'Ingeniera con experiencia en cálculo, álgebra y física. Clases con ejercicios guiados y explicaciones paso a paso.',
  },
  {
    name: 'Diego Paredes Solís',
    subjects: ['Programación'],
    level: 'Universidad',
    rate: 320,
    modes: ['En línea'],
    zone: 'Zona centro',
    radius: 8,
    days: [2, 4, 6],
    start: '10:00',
    end: '14:00',
    biography: 'Desarrollador de software enfocado en Python y fundamentos de programación. Acompaño proyectos desde cero.',
  },
  {
    name: 'Mariana Uc Torres',
    subjects: ['Química'],
    level: 'Preparatoria',
    rate: 220,
    modes: ['Presencial'],
    zone: 'Zona oriente',
    radius: 10,
    days: [1, 2, 4],
    start: '15:00',
    end: '19:00',
    biography: 'Maestra de química general y orgánica. Uso ejemplos cotidianos para hacer más claros los temas.',
  },
  {
    name: 'Jorge Medina Lara',
    subjects: ['Inglés'],
    level: 'Universidad',
    rate: 240,
    modes: ['En línea', 'Presencial'],
    zone: 'Zona poniente',
    radius: 15,
    days: [1, 3, 6],
    start: '08:00',
    end: '12:00',
    biography: 'Profesor de inglés conversacional y preparación académica. Sesiones prácticas adaptadas a cada nivel.',
  },
  {
    name: 'Ana Sofía Pool Méndez',
    subjects: ['Matemáticas'],
    level: 'Secundaria',
    rate: 180,
    modes: ['Presencial'],
    zone: 'Zona sur',
    radius: 8,
    days: [2, 4, 5],
    start: '16:00',
    end: '20:00',
    biography: 'Apoyo escolar en aritmética, álgebra y geometría para secundaria, con ritmo paciente y ejercicios.',
  },
  {
    name: 'Emiliano Canché Ruiz',
    subjects: ['Física', 'Matemáticas'],
    level: 'Preparatoria',
    rate: 250,
    modes: ['En línea'],
    zone: 'Toda Mérida',
    radius: 20,
    days: [1, 2, 5],
    start: '11:00',
    end: '15:00',
    biography: 'Físico en formación que ayuda a preparar exámenes de mecánica, trigonometría y cálculo.',
  },
  {
    name: 'Camila Rosado León',
    subjects: ['Programación'],
    level: 'Preparatoria',
    rate: 280,
    modes: ['Presencial', 'En línea'],
    zone: 'Zona norte',
    radius: 10,
    days: [3, 4, 6],
    start: '09:00',
    end: '13:00',
    biography: 'Mentora de programación básica, JavaScript y creación de páginas web para principiantes.',
  },
  {
    name: 'José Luis May Tun',
    subjects: ['Química', 'Matemáticas'],
    level: 'Universidad',
    rate: 300,
    modes: ['Presencial'],
    zone: 'Zona centro',
    radius: 14,
    days: [1, 4, 5],
    start: '13:00',
    end: '17:00',
    biography: 'Asesoría en química, estequiometría y matemáticas universitarias con resolución de problemas.',
  },
  {
    name: 'Fernanda Dzul Herrera',
    subjects: ['Inglés'],
    level: 'Secundaria',
    rate: 190,
    modes: ['En línea'],
    zone: 'Zona oriente',
    radius: 10,
    days: [2, 3, 6],
    start: '14:00',
    end: '18:00',
    biography: 'Clases de inglés para jóvenes: vocabulario, gramática y práctica de conversación sin presión.',
  },
  {
    name: 'Ricardo Pech Ávila',
    subjects: ['Matemáticas', 'Programación'],
    level: 'Universidad',
    rate: 350,
    modes: ['En línea'],
    zone: 'Toda Mérida',
    radius: 20,
    days: [1, 3, 5],
    start: '17:00',
    end: '21:00',
    biography: 'Ingeniero en sistemas; enseño cálculo y lógica de programación con ejemplos aplicados.',
  },
  {
    name: 'Lucía Herrera Cocom',
    subjects: ['Física'],
    level: 'Preparatoria',
    rate: 230,
    modes: ['Presencial', 'En línea'],
    zone: 'Zona poniente',
    radius: 12,
    days: [2, 4, 6],
    start: '08:00',
    end: '12:00',
    biography: 'Clases de física para bachillerato, desde vectores y cinemática hasta electricidad.',
  },
  {
    name: 'Andrés Euan Castillo',
    subjects: ['Química'],
    level: 'Universidad',
    rate: 330,
    modes: ['En línea'],
    zone: 'Zona norte',
    radius: 8,
    days: [1, 2, 5],
    start: '12:00',
    end: '16:00',
    biography: 'Químico con enfoque en química orgánica, bioquímica y preparación para evaluaciones.',
  },
  {
    name: 'Regina Balam Sosa',
    subjects: ['Inglés', 'Matemáticas'],
    level: 'Preparatoria',
    rate: 210,
    modes: ['Presencial'],
    zone: 'Zona centro',
    radius: 9,
    days: [3, 4, 5],
    start: '15:00',
    end: '19:00',
    biography: 'Asesorías para preparatoria en inglés y matemáticas, con materiales y metas por sesión.',
  },
  {
    name: 'Pablo Chan Escalante',
    subjects: ['Programación'],
    level: 'Universidad',
    rate: 380,
    modes: ['En línea'],
    zone: 'Toda Mérida',
    radius: 20,
    days: [1, 3, 6],
    start: '10:00',
    end: '14:00',
    biography: 'Tutor de Python, estructuras de datos y bases de datos. Enfoque práctico en proyectos.',
  },
  {
    name: 'Natalia Gómez Poot',
    subjects: ['Matemáticas', 'Química'],
    level: 'Secundaria',
    rate: 200,
    modes: ['Presencial', 'En línea'],
    zone: 'Zona sur',
    radius: 10,
    days: [2, 4, 5],
    start: '09:00',
    end: '13:00',
    biography: 'Acompañamiento escolar en matemáticas y ciencias con explicaciones visuales y claras.',
  },
  {
    name: 'Héctor Lara Uc',
    subjects: ['Física', 'Matemáticas'],
    level: 'Universidad',
    rate: 400,
    modes: ['Presencial'],
    zone: 'Zona norte',
    radius: 18,
    days: [1, 2, 6],
    start: '16:00',
    end: '20:00',
    biography: 'Ingeniero mecánico; asesoría en cálculo, estática, dinámica y resolución de problemas.',
  },
  {
    name: 'Paola Cervera May',
    subjects: ['Inglés'],
    level: 'Universidad',
    rate: 270,
    modes: ['En línea'],
    zone: 'Zona centro',
    radius: 10,
    days: [2, 3, 5],
    start: '11:00',
    end: '15:00',
    biography: 'Inglés para conversación, entrevistas y apoyo universitario, con práctica personalizada.',
  },
  {
    name: 'Samuel Xiu Fernández',
    subjects: ['Química', 'Física'],
    level: 'Preparatoria',
    rate: 240,
    modes: ['Presencial'],
    zone: 'Zona oriente',
    radius: 12,
    days: [1, 4, 6],
    start: '14:00',
    end: '18:00',
    biography: 'Asesoría para ciencias de preparatoria y preparación de exámenes con ejercicios progresivos.',
  },
  {
    name: 'Daniela Mena Ortiz',
    subjects: ['Matemáticas'],
    level: 'Universidad',
    rate: 310,
    modes: ['En línea', 'Presencial'],
    zone: 'Zona poniente',
    radius: 10,
    days: [2, 3, 5],
    start: '08:00',
    end: '12:00',
    biography: 'Tutora de álgebra lineal, cálculo y estadística. Desgloso cada ejercicio en pasos sencillos.',
  },
  {
    name: 'Marco Tulio Sosa',
    subjects: ['Programación', 'Matemáticas'],
    level: 'Preparatoria',
    rate: 290,
    modes: ['En línea'],
    zone: 'Toda Mérida',
    radius: 20,
    days: [1, 3, 4],
    start: '18:00',
    end: '22:00',
    biography: 'Clases de pensamiento lógico, programación inicial y matemáticas para proyectos escolares.',
  },
]

async function findUserByEmail(email) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw new Error(`No se pudo buscar ${email}: ${error.message}`)
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email)
    if (user) return user
    if (data.users.length < 1000) return null
  }
}

async function requireNoError(result, operation) {
  if (result.error) throw new Error(`${operation}: ${result.error.message}`)
}

for (const [index, tutor] of tutors.entries()) {
  const sequence = String(index + 1).padStart(2, '0')
  const email = `demo.tutor${sequence}@tutorclick.example`
  const scheduleMode = tutor.modes[0]
  const userMetadata = {
    role: 'tutor',
    full_name: tutor.name,
    biography: tutor.biography,
    subjects: tutor.subjects,
    education_level: tutor.level,
    hourly_rate_mxn: String(tutor.rate),
    class_modes: tutor.modes,
    service_zone: tutor.zone,
    travel_radius_km: String(tutor.radius),
    availability_weekdays: tutor.days,
    availability_start_time: tutor.start,
    availability_end_time: tutor.end,
    availability_mode: scheduleMode,
    is_demo: true,
  }

  let user = await findUserByEmail(email)
  if (!user) {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password: demoPassword,
      email_confirm: true,
      user_metadata: userMetadata,
    })
    if (error) throw new Error(`No se pudo crear ${email}: ${error.message}`)
    user = data.user
  } else {
    const { data, error } = await supabase.auth.admin.updateUserById(user.id, {
      password: demoPassword,
      email_confirm: true,
      user_metadata: userMetadata,
    })
    if (error) throw new Error(`No se pudo actualizar ${email}: ${error.message}`)
    user = data.user
  }

  if (!user) throw new Error(`Supabase no devolvió el usuario ${email}.`)

  await requireNoError(
    await supabase.from('profiles').upsert({
      id: user.id,
      full_name: tutor.name,
      is_demo: true,
    }),
    `No se pudo guardar el perfil de ${email}`,
  )
  await requireNoError(
    await supabase.from('user_roles').upsert({
      user_id: user.id,
      role: 'tutor',
      account_status: 'active',
    }),
    `No se pudo habilitar la cuenta de ${email}`,
  )
  await requireNoError(
    await supabase.from('tutor_profiles').upsert({
      user_id: user.id,
      biography: tutor.biography,
      subjects: tutor.subjects,
      education_level: tutor.level,
      hourly_rate_mxn: tutor.rate,
      class_modes: tutor.modes,
      service_zone: tutor.zone,
      travel_radius_km: tutor.radius,
      verification_status: 'verified',
      verification_rejection_reason: null,
      verification_reviewed_at: new Date().toISOString(),
    }),
    `No se pudo guardar el perfil de tutor de ${email}`,
  )

  const availability = tutor.days.flatMap((weekday) => {
    const slots = []
    for (let hour = Number(tutor.start.slice(0, 2)); hour < Number(tutor.end.slice(0, 2)); hour += 1) {
      slots.push({
        tutor_user_id: user.id,
        weekday,
        start_time: `${String(hour).padStart(2, '0')}:00`,
        mode: scheduleMode,
      })
    }
    return slots
  })
  await requireNoError(
    await supabase
      .from('tutor_weekly_availability')
      .upsert(availability, { onConflict: 'tutor_user_id,weekday,start_time' }),
    `No se pudo guardar la disponibilidad de ${email}`,
  )

  console.log(`Tutor de ejemplo ${sequence}/20 listo: ${tutor.name}`)
}

console.log(`\nCarga completada: ${tutors.length} tutores de ejemplo reservables.`)

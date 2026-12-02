# Entrega técnica de TutorClick

Prototipo funcional en React 19, TypeScript, Vite y Tailwind CSS v4 con soporte para los flujos de Alumno, Tutor y Admin en horario de Mérida (UTC-6) y montos en MXN.

## Cómo correr el proyecto

Requisitos: Node.js 20+ y `pnpm`.

1. Copiar variables de entorno:
   ```sh
   cp .env.example .env.local
   ```
   Configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con los valores de **Project URL** y **Publishable key** del panel de Supabase. No uses la clave `service_role` en el frontend.
2. Instalar dependencias:
   ```sh
   pnpm install
   ```
3. Iniciar el servidor de desarrollo:
   ```sh
   pnpm dev
   ```
4. Verificar tipos de TypeScript:
   ```sh
   pnpm exec tsc --noEmit
   ```
5. Generar compilación de producción y previsualizar:
   ```sh
   pnpm build
   pnpm preview
   ```

## Supabase

La migración inicial está en `supabase/migrations/20261125013000_initial_auth.sql`. Aplícala desde **SQL Editor** en Supabase antes de probar autenticación. Crea `profiles` y `user_roles`, activa RLS, permite que cada usuario lea/actualice solo su perfil y evita que un registro público se asigne el rol `admin`.
Si ya la aplicaste desde SQL Editor, no la vuelvas a aplicar con Supabase CLI sin registrar primero esa migración como aplicada; de lo contrario, los tipos, tablas y políticas ya existentes causarán conflictos.

La migración `supabase/migrations/20261125023000_persist_user_profiles.sql` añade perfiles de Alumno y Tutor, permisos RLS, actualización del perfil de Alumno y el bucket privado `tutor-credentials`. Aplícala también desde **SQL Editor**, después de la migración inicial. No la apliques hasta terminar de revisar los cambios y no vuelvas a ejecutar una migración que ya se aplicó.

La migración `supabase/migrations/20261125033000_persist_student_avatars.sql` añade el campo de foto del perfil de Alumno y el bucket privado `student-avatars` (JPG/PNG/WebP hasta 5 MB). Aplícala después de las migraciones anteriores para habilitar la carga de foto.

La migración `supabase/migrations/20261125043000_persist_tutor_avatars.sql` añade el bucket privado `tutor-avatars` con permisos de almacenamiento solo para cada Tutor. Aplícala después de la migración de fotos de Alumno.

La migración `supabase/migrations/20261125053000_admin_tutor_credential_review.sql` habilita la bandeja de revisión administrativa: agrega el registro de envío y decisión, permite lectura de expedientes solo a Admin y guarda las aprobaciones o rechazos (con motivo obligatorio). Aplícala desde **SQL Editor**, después de las migraciones anteriores.

La migración `supabase/migrations/20261125063000_publish_verified_tutors.sql` habilita la consulta del catálogo desde el portal Alumno y el acceso a fotos de tutores verificados. El RPC solo devuelve campos públicos de perfiles verificados y completos; aplícala después de la migración de revisión administrativa.

La migración `supabase/migrations/20261125073000_persist_weekly_availability_and_bookings.sql` agrega los horarios semanales recurrentes, las solicitudes individuales de reserva y sus políticas RLS. El RPC de horarios devuelve opciones para los próximos 30 días en `America/Merida`; las solicitudes se guardan como pendientes de confirmación y un índice único impide reservar dos veces la misma hora. Aplícala desde **SQL Editor**, después de `20261125063000_publish_verified_tutors.sql`.

La migración `supabase/migrations/20261125083000_complete_class_booking_lifecycle.sql` completa el ciclo de una clase: cancelación por cualquiera de las dos personas con más de 24 horas de anticipación, propuestas de reprogramación con aceptación o rechazo mutuo, registro de clase completada por el Tutor después de su hora de término y notificaciones persistidas dentro de la app. La hora original permanece reservada hasta que se acepta la propuesta; los horarios propuestos también se apartan mientras esperan respuesta. Aplícala después de `20261125073000_persist_weekly_availability_and_bookings.sql`.

La migración `supabase/migrations/20261125093000_persist_conversations.sql` agrega conversaciones y mensajes persistidos, acceso RLS solo para Alumno y Tutor participantes, envío seguro y marcado de mensajes como leídos. Aplícala después de `20261125083000_complete_class_booking_lifecycle.sql`. En esta versión el nombre del archivo adjunto se guarda como metadato; el archivo binario no se sube a Supabase Storage y la actualización de mensajes no es en tiempo real.

La migración `supabase/migrations/20261125100000_message_attachments.sql` agrega los adjuntos reales: añade a `conversation_messages` las columnas `attachment_path`, `attachment_type` y `attachment_size`, crea el bucket privado `message-attachments` (PDF, Word, Excel, PowerPoint, TXT e imágenes JPG/PNG/WebP, hasta 10 MB por archivo) y permite subir, leer y borrar archivos solo a los participantes de cada conversación. También actualiza la función `send_conversation_message` para recibir la ruta, el tipo y el tamaño del archivo ya subido (los parámetros nuevos tienen valor por defecto, así que las llamadas viejas siguen funcionando). Aplícala después de `20261125093000_persist_conversations.sql`. En el chat, el archivo elegido se sube primero a Storage y después se guarda el mensaje; en los mensajes recibidos aparece el botón Descargar/Abrir y, si es imagen, una vista previa. Los enlaces para abrir archivos son temporales (1 hora).

La migración `supabase/migrations/20261125101000_realtime_messages_bookings.sql` habilita la actualización en tiempo real: pone `replica identity full` en `conversation_messages`, `conversations`, `class_bookings` y `class_notifications` y las añade a la publicación `supabase_realtime` (solo si todavía no están). Aplícala después de `20261125100000_message_attachments.sql`. Con ella, mientras haya sesión iniciada la app se suscribe a los mensajes y a las reservas: cuando llega un mensaje nuevo o cambia una reserva, la lista se actualiza sola (con un pequeño debounce) y aparece el indicador "En vivo" en Mensajes. Si Realtime falla o la migración no se ha aplicado, la app sigue funcionando con el refresco manual al entrar a Mensajes o al Calendario.

La migración `supabase/migrations/20261125102000_refresh_pair_conversation_context.sql` mantiene una sola conversación por pareja Alumno–Tutor y actualiza la materia y la clase vinculada cuando se vuelve a abrir el chat. Si todavía no hay una clase real, la conversación queda sin clase vinculada; aplícala después de `20261125101000_realtime_messages_bookings.sql`.

La migración `supabase/migrations/20261125103000_persist_tutor_onboarding_availability.sql` guarda la disponibilidad semanal elegida durante el registro del Tutor, incluso cuando primero debe confirmar su correo. Si el Tutor ofrece ambas modalidades, el onboarding pide seleccionar una para esos horarios; aplícala después de `20261125102000_refresh_pair_conversation_context.sql`.

La migración `supabase/migrations/20261129100000_admin_user_suspension.sql` agrega el estado de suspensión y las funciones protegidas para que el Admin consulte, suspenda y reactive cuentas de Alumno y Tutor. Aplícala después de las migraciones anteriores. La app cierra la sesión e impide entrar a sus pantallas si una cuenta suspendida inicia sesión o restaura una sesión existente; esta comprobación del cliente no bloquea por sí sola la emisión de una sesión en Supabase Auth. Para impedir también el inicio de sesión directamente desde Auth, configura un bloqueo de usuario desde una función segura del servidor (por ejemplo, una Edge Function con `service_role`) al suspender y reactiva la cuenta desde el mismo canal. Nunca expongas `service_role` en el navegador.

La migración `supabase/migrations/20261129224300_tutor_avatar_review.sql` permite que Admin lea las fotos privadas de perfil de los Tutores durante la revisión de credenciales. Aplícala después de la cadena previa, incluida `20261129100000_admin_user_suspension.sql` y `20261125043000_persist_tutor_avatars.sql`. En el registro, la foto seleccionada se sube a `tutor-avatars` al crear la cuenta si hay sesión; si Supabase requiere confirmar el correo, se conserva localmente en IndexedDB y se sube al primer inicio de sesión en ese mismo navegador. Si se confirma o inicia sesión desde otro navegador o dispositivo, el Tutor puede volver a seleccionarla en **Más → Perfil**. Admin verá la imagen en **Verificación** cuando abra el expediente del Tutor.

La migración `supabase/migrations/20261205090000_tutor_credential_documents.sql` crea el registro de documentos múltiples por Tutor y categoría, migra las rutas existentes de título y cédula y permite que Admin revise cada archivo desde **Verificación**. Aplícala una sola vez desde **SQL Editor**, después de las migraciones anteriores. Para que los documentos seleccionados durante el registro lleguen a Admin antes de confirmar el correo, despliega la función `register-tutor` con `supabase functions deploy register-tutor` después de aplicar la migración. La función usa la clave de servicio únicamente en el entorno de Supabase y entrega permisos temporales y limitados para subir archivos; no pongas `service_role` en Vercel ni en variables `VITE_*`. La clave pública del frontend sigue siendo `VITE_SUPABASE_ANON_KEY`.

Los perfiles públicos del Tutor consultan la disponibilidad real de los próximos 30 días y el calendario de reserva vuelve a consultar antes de permitir una solicitud. Solo aparecen horarios de Tutores activos y verificados, y se excluyen las horas ya reservadas o pendientes. Si un Tutor todavía está en revisión, Admin debe verificar sus credenciales antes de que sus horarios sean visibles para Alumnos.

El diseño ya es responsive: en celular la app ocupa toda la pantalla como antes, y en tablet y computadora usa todo el ancho disponible hasta un máximo centrado, sin el marco de teléfono de 390 px. La búsqueda de tutores se muestra en una cuadrícula (1 columna en celular, 2 en tablet, 3 en computadora), la lista de mensajes se adapta a dos columnas en computadora y los formularios no se estiran a lo ancho. La navegación inferior sigue igual en celular.

### Tutores de ejemplo reservables

La migración `supabase/migrations/20261206090000_mark_demo_tutors.sql` agrega `profiles.is_demo` y lo incluye en el catálogo público de tutores. Aplícala después de las migraciones existentes que crean y actualizan `list_published_tutors`.

No insertes tutores directamente en `auth.users`: las reservas requieren usuarios reales de Supabase Auth. El script `scripts/seed-demo-tutors.mjs` crea de forma idempotente 20 cuentas de tutor mediante Auth Admin, completa sus perfiles, marca sus datos como ejemplos y agrega disponibilidad recurrente reservable. Ejecuta la carga solo en un proyecto de desarrollo o staging:

1. Añade a `.env.local` la clave `SUPABASE_SERVICE_ROLE_KEY` y configura `DEMO_TUTORS_PASSWORD` con una contraseña temporal de al menos 16 caracteres. No uses ni publiques la clave de servicio en Vercel o en variables `VITE_*`.
2. Deja `CONFIRM_DEMO_TUTOR_SEED=YES` para confirmar que crearás 20 cuentas.
3. Después de aplicar la migración, ejecuta `pnpm seed:demo-tutors`.

Las cuentas utilizan correos reservados `demo.tutor01@tutorclick.example` a `demo.tutor20@tutorclick.example`, comparten la contraseña temporal configurada y quedan marcadas en búsqueda y perfil como “Perfil de ejemplo · reservable”. No tienen fotos, reseñas ni documentos reales. El script las marca como verificadas únicamente para que aparezcan en el catálogo y puedan probarse reservas; no representan tutores ni credenciales verificados en la vida real. No ejecutes la carga en producción.

El cliente Supabase está en `src/services/supabase.ts`. La URL y la clave pública se leen de `.env.local`, que no debe subirse al repositorio. La clave `service_role` no debe exponerse al navegador.

El inicio y cierre de sesión, registro de alumnos/tutores, recuperación de contraseña y MFA TOTP para administradores usan Supabase Auth. Para desarrollo, configura en Supabase Auth la URL del sitio y agrega a las URL de redirección permitidas `http://localhost:8443/**` (el puerto por defecto de Vite en este proyecto); en producción agrega también el dominio desplegado y sus rutas de retorno. La recuperación envía un enlace por correo y permite guardar la nueva contraseña al volver a la app. Si está habilitada la confirmación de correo, la cuenta del Tutor y sus documentos privados quedan registrados durante el alta, y el Tutor debe seguir el enlace para activar su cuenta.

El rol `admin` nunca se puede asignar desde el registro público. Crea primero la cuenta administrativa desde un canal controlado y asígnale el rol desde SQL Editor, sustituyendo el correo:

```sql
update public.user_roles
set role = 'admin'
where user_id = (
  select id from auth.users where lower(email) = lower('admin@example.com')
);
```

La autenticación ya es real. Con las migraciones de perfiles y avatares, se guardan en Supabase los datos del perfil del Alumno y del perfil profesional del Tutor, junto con las fotos y los archivos de título y cédula en almacenamiento privado. La migración de revisión conecta la bandeja de credenciales del Admin con esos documentos privados y registra la decisión y el motivo de rechazo. La búsqueda de Alumnos lista únicamente perfiles profesionales completos y verificados. Con las migraciones `20261125073000` y `20261125083000`, los Tutores publican disponibilidad semanal y los Alumnos envían solicitudes individuales que el Tutor puede confirmar o rechazar; ambas personas pueden cancelar o proponer una reprogramación según las reglas descritas arriba, y el Tutor puede marcar las clases realizadas. La disponibilidad definida durante el onboarding se guarda con la migración `20261125103000`. Las notificaciones de clases se guardan en Supabase. Con la migración `20261125093000`, conversaciones y mensajes también se guardan en Supabase y solo son accesibles por sus participantes; se conserva un solo chat por pareja Alumno–Tutor y se actualiza su materia y vínculo al reabrirlo con `20261125102000`. Con la migración `20261125100000`, los adjuntos de los mensajes ya suben el archivo real al bucket privado `message-attachments` y solo los participantes pueden abrirlo con enlaces temporales. Con la migración `20261125101000`, los mensajes y las reservas se actualizan en tiempo real. La migración `20261207090000_persist_simulated_class_payments.sql` registra el método elegido y los importes de referencia en cada nueva solicitud, y conecta la confirmación, cancelación y finalización de la clase con estados de pago simulados. También permite a Alumno o Tutor reportar un problema dentro del plazo indicado en la pantalla; la clase queda en disputa y no puede marcarse como completada mientras el reporte está abierto. Admin puede consultar los registros y reportes en **Pagos y disputas** mediante un RPC protegido. No se capturan datos bancarios ni se procesa, retiene o transfiere dinero real. Aplícala desde **SQL Editor**, después de las migraciones anteriores, antes de probar estos flujos. La recuperación de contraseña ya envía el enlace de Supabase Auth; siguen pendientes la integración de pagos reales y la moderación y el escaneo de archivos adjuntos.

En **Pagos y disputas**, Admin puede resolver los reportes abiertos con liberación simulada, habilitada únicamente después de la hora de término, o con reembolso simulado. La decisión y el reporte se conservan; una reserva completada que recibe reembolso sigue identificada como clase completada, pero su estado de pago queda como reembolsado. Las reservas anteriores a esta migración aparecen como referencias calculadas con la tarifa vigente al consultarlas; pueden variar si cambia la tarifa y no son pagos históricos ni importes originales verificados.

## Datos de la aplicación

Se retiraron los usuarios, mensajes, pagos, notificaciones y movimientos ficticios de las pantallas de Alumno, Tutor y Admin. La búsqueda consulta los perfiles verificados desde Supabase y muestra estado vacío si todavía no hay perfiles que cumplan los requisitos de publicación, salvo que se carguen tutores de ejemplo en un entorno de desarrollo o staging siguiendo la sección anterior. La disponibilidad y las solicitudes de reserva se guardan en Supabase; no se cobra ni se confirma una solicitud hasta que el Tutor la responda. Los ceros del panel Admin indican que todavía no hay datos integrados, no actividad real. Los perfiles de muestra que permanecen en la galería y el sistema de diseño son únicamente material visual.

## Pantallas por rol y ruta

Catálogo leído directamente de `ROUTES` y `ROLE_SCREEN_ROUTES` en `src/routes/index.tsx`:

### Acceso

| Pantalla | Ruta URL | Vista interna (`internalId`) |
| --- | --- | --- |
| Bienvenida | `/` | `welcome` |
| Iniciar sesión (Alumno \| Tutor) | `/` | `login` |
| Recuperar contraseña | `/` | `recover` |
| Crear cuenta: selector Alumno \| Tutor | `/` | `register-role` |
| Enlace directo a Iniciar sesión (Tutor) | `/tutor` | `login:tutor` |
| Acceso administrativo (2FA) | `/admin` | `admin-login` |

### Alumno

| Pantalla | Ruta URL | Vista interna (`internalId`) |
| --- | --- | --- |
| Registro de Alumno | `/` | `register-student` |
| Buscar Tutores verificados (lista, filtros; disponibilidad de mapa pendiente) | `/` | `search` |
| Perfil público del Tutor | `/` | `profile` |
| Solicitar una clase individual y elegir método simulado (sin cobro) | `/` | `booking / checkout` |
| Solicitud pendiente de confirmación | `/` | `request-sent` |
| Calendario e historial del Alumno | `/` | `calendar` |
| Detalle de clase (reprogramar, cancelar, calificar, reportar) | `/` | `class-detail` |
| Mensajes y conversación | `/` | `messages / conversation` |
| Perfil, favoritos, tarjetas y ajustes | `/` | `account` |

### Tutor

| Pantalla | Ruta URL | Vista interna (`internalId`) |
| --- | --- | --- |
| Onboarding de Tutor (5 pasos y revisión) | `/tutor` | `register-tutor / onboarding` |
| Inicio del Tutor | `/tutor` | `home` |
| Calendario y disponibilidad del Tutor | `/tutor` | `calendar` |
| Detalle de clase del Tutor | `/tutor` | `class-detail` |
| Mensajes y conversación del Tutor | `/tutor` | `messages / conversation` |
| Finanzas y retiros | `/tutor` | `finances` |
| Más (perfil, credenciales, alumnos, suscripción, ayuda) | `/tutor` | `more` |

### Admin

| Pantalla | Ruta URL | Vista interna (`internalId`) |
| --- | --- | --- |
| Inicio (KPIs y estados vacíos mientras no haya datos conectados) | `/admin` | `home` |
| Usuarios (tabla, detalle, suspensión y reactivación) | `/admin` | `users` |
| Verificación de credenciales | `/admin` | `verification` |
| Moderación (perfiles y reseñas) | `/admin` | `moderation` |
| Pagos y disputas simulados; consulta de reservas y reportes | `/admin` | `payments` |
| Comisiones, planes e historial de tarifas | `/admin` | `commissions` |
| Métricas y Ajustes | `/admin` | `metrics / settings` |

### Documentación

| Pantalla | Ruta URL | Vista interna (`internalId`) |
| --- | --- | --- |
| Galería de pantallas | `/galeria` | `gallery` |
| Sistema de diseño | `/sistema-de-diseno` | `ds` |

## Componentes simulados por reemplazar en producción

| Capacidad | Qué está simulado hoy | Qué debe reemplazarse en producción | Archivo en `src/services` |
| --- | --- | --- | --- |
| Autenticación | Registro e inicio de sesión con Supabase Auth; RLS en perfiles/roles y MFA TOTP para administradores. | Flujo de recuperación/actualización de contraseña y endurecimiento de configuración de producción. | `src/services/auth.ts` |
| Pagos | El Alumno elige tarjeta o transferencia simuladas al solicitar una clase. La reserva registra un desglose de referencia; Admin ve los estados y reportes, sin captura de datos bancarios ni movimiento de dinero real. El checkout de la galería es una muestra visual separada. | Si el producto pasa a producción, diseñar e integrar una pasarela autorizada con controles de seguridad, conciliación y manejo de reembolsos/disputas; no reutilizar la simulación como procesamiento real. | `src/services/pagos.ts` |
| Mensajes | Conversaciones y texto persistidos en Supabase, acceso limitado a participantes y estado de lectura. Los adjuntos suben el archivo real al bucket privado `message-attachments` (hasta 10 MB) y se abren con enlaces temporales de 1 hora; los mensajes y las reservas se actualizan en tiempo real con Realtime y un indicador "En vivo". | Moderación y escaneo de archivos. | `src/services/mensajes.ts` |
| Catálogo público de Tutores | Perfiles profesionales completos y verificados desde Supabase; fotos privadas con URL firmada y horarios reales en perfil y reserva. | Reseñas, distancia, ubicación aproximada y búsqueda geoespacial. | `src/services/perfiles.ts` |
| Mapa | Vista ilustrativa sin coordenadas personales; los perfiles indican su zona de servicio. | SDK de mapas interactivos (Mapbox o Google Maps), geocodificación por zona/radio en kilómetros y consulta geoespacial desde API. | `src/services/reservas.ts` |
| Disponibilidad, reservas y ciclo de clase | Horarios semanales, solicitudes, cancelaciones, propuestas de reprogramación, finalización y notificaciones persistidos en Supabase. Los horarios se publican en bloques de una hora; las cancelaciones requieren más de 24 horas de anticipación; una reprogramación requiere aceptación de la otra persona. | Excepciones por fecha, series/paquetes, recordatorios automáticos y pagos. Las reservas actuales no cobran. | `src/services/agenda.ts` |
| Almacenamiento de documentos | Se pueden subir varios títulos y cédulas al bucket privado `tutor-credentials` (PDF/JPG/PNG hasta 10 MB por archivo); el Admin abre cada uno con enlaces temporales firmados y guarda la decisión y el motivo de rechazo. En el registro inicial, una Edge Function entrega cargas temporales seguras aun cuando se requiera confirmar el correo. | Historial inmutable de cambios de revisión y notificaciones automáticas al Tutor. | `src/services/perfiles.ts` |
| Calendario externo | Confirmación local en `exportSessionToExternalCalendar` (`ics-simulado`). | Generación firmada de archivos `.ics` y sincronización OAuth bidireccional con Google Calendar / Apple Calendar. | `src/services/calendario.ts` |

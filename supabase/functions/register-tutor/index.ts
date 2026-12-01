import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const credentialsBucket = "tutor-credentials";
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const maxFileBytes = 10 * 1024 * 1024;
const maxFilesPerKind = 10;

interface DocumentInput {
  client_id: string;
  kind: "title" | "license";
  file_name: string;
  content_type: string;
  file_size: number;
}

interface ExpectedDocument extends DocumentInput {
  storage_path: string;
}

interface UploadSessionRow {
  tutor_user_id: string;
  token_hash: string;
  expected_documents: ExpectedDocument[];
  expires_at: string;
  completed_at: string | null;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeFileName(name: string) {
  const sanitized = name
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-180);
  return sanitized || "document";
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function parseDocuments(value: unknown): DocumentInput[] {
  if (!Array.isArray(value)) throw new Error("Faltan los documentos profesionales.");
  const documents: DocumentInput[] = [];
  for (const item of value) {
    if (!isRecord(item)) throw new Error("La lista de documentos tiene un formato inválido.");
    const { client_id, kind, file_name, content_type, file_size } = item;
    if (
      typeof client_id !== "string" ||
      typeof file_name !== "string" ||
      file_name.length < 1 ||
      file_name.length > 255 ||
      (kind !== "title" && kind !== "license") ||
      typeof content_type !== "string" ||
      !allowedTypes.has(content_type) ||
      typeof file_size !== "number" ||
      !Number.isInteger(file_size) ||
      file_size < 1 ||
      file_size > maxFileBytes
    ) {
      throw new Error("Cada documento debe ser PDF, JPG o PNG y pesar hasta 10 MB.");
    }
    documents.push({ client_id, kind, file_name, content_type, file_size });
  }

  const titles = documents.filter((document) => document.kind === "title").length;
  const licenses = documents.filter((document) => document.kind === "license").length;
  if (titles < 1 || licenses < 1) {
    throw new Error("Adjunta al menos un título profesional y una cédula.");
  }
  if (titles > maxFilesPerKind || licenses > maxFilesPerKind) {
    throw new Error(`Puedes adjuntar hasta ${maxFilesPerKind} archivos por categoría.`);
  }
  return documents;
}

function profileMetadata(value: unknown) {
  if (!isRecord(value)) throw new Error("Los datos del perfil del tutor son inválidos.");
  const {
    biography,
    subjects,
    educationLevel,
    hourlyRateMxn,
    classModes,
    serviceZone,
    travelRadiusKm,
    availabilityWeekdays,
    availabilityStartTime,
    availabilityEndTime,
    availabilityMode,
  } = value;
  if (
    typeof biography !== "string" ||
    !Array.isArray(subjects) ||
    !subjects.every((subject) => typeof subject === "string") ||
    typeof educationLevel !== "string" ||
    typeof hourlyRateMxn !== "number" ||
    !Array.isArray(classModes) ||
    !classModes.every((mode) => mode === "Presencial" || mode === "En línea") ||
    typeof serviceZone !== "string" ||
    typeof travelRadiusKm !== "number" ||
    !Array.isArray(availabilityWeekdays) ||
    !availabilityWeekdays.every((day) => typeof day === "number") ||
    typeof availabilityStartTime !== "string" ||
    typeof availabilityEndTime !== "string" ||
    (availabilityMode !== "Presencial" &&
      availabilityMode !== "En línea" &&
      availabilityMode !== "Ambas")
  ) {
    throw new Error("Los datos del perfil del tutor están incompletos.");
  }
  return {
    biography,
    subjects,
    education_level: educationLevel,
    hourly_rate_mxn: hourlyRateMxn,
    class_modes: classModes,
    service_zone: serviceZone,
    travel_radius_km: travelRadiusKm,
    availability_weekdays: availabilityWeekdays,
    availability_start_time: availabilityStartTime,
    availability_end_time: availabilityEndTime,
    availability_mode: availabilityMode,
  };
}

async function getUploadSession(
  adminClient: ReturnType<typeof createClient>,
  sessionId: unknown,
  token: unknown,
): Promise<{ id: string; row: UploadSessionRow; tokenHash: string }> {
  if (typeof sessionId !== "string" || typeof token !== "string" || token.length < 32) {
    throw new Error("La sesión de carga no es válida.");
  }
  const tokenHash = await hashToken(token);
  const { data, error } = await adminClient
    .from("tutor_credential_upload_sessions")
    .select("tutor_user_id, token_hash, expected_documents, expires_at, completed_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo validar la sesión de carga: ${error.message}`);
  if (!data || data.token_hash !== tokenHash)
    throw new Error("La sesión de carga no es válida o expiró.");
  return { id: sessionId, row: data as UploadSessionRow, tokenHash };
}

async function registerTutor(
  requestBody: Record<string, unknown>,
  authClient: ReturnType<typeof createClient>,
  adminClient: ReturnType<typeof createClient>,
) {
  const email = requestBody.email;
  const password = requestBody.password;
  const fullName = requestBody.fullName;
  const redirectTo = requestBody.redirectTo;
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    password.length < 8 ||
    typeof fullName !== "string" ||
    fullName.trim().length === 0 ||
    typeof redirectTo !== "string"
  ) {
    throw new Error("Completa un correo, contraseña y nombre válidos antes de registrarte.");
  }
  const metadata = profileMetadata(requestBody.profile);
  const documents = parseDocuments(requestBody.documents);
  const { data, error } = await authClient.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      emailRedirectTo: redirectTo,
      data: { full_name: fullName.trim(), role: "tutor", ...metadata },
    },
  });
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error("Supabase no devolvió el usuario creado.");
  if (data.user.identities?.length === 0) {
    throw new Error("Este correo ya está registrado. Inicia sesión o usa otro correo.");
  }

  const token = newToken();
  const tokenHash = await hashToken(token);
  const expectedDocuments: ExpectedDocument[] = documents.map((document) => ({
    ...document,
    storage_path: `${data.user.id}/${document.kind}/${crypto.randomUUID()}-${sanitizeFileName(document.file_name)}`,
  }));
  const { data: sessionData, error: sessionError } = await adminClient
    .from("tutor_credential_upload_sessions")
    .insert({
      tutor_user_id: data.user.id,
      token_hash: tokenHash,
      expected_documents: expectedDocuments,
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    })
    .select("id")
    .single();

  if (sessionError || !sessionData) {
    const cleanup = await adminClient.auth.admin.deleteUser(data.user.id);
    const cleanupMessage = cleanup.error
      ? ` No se pudo revertir la cuenta: ${cleanup.error.message}`
      : "";
    throw new Error(`No se pudo preparar la carga segura de documentos.${cleanupMessage}`);
  }

  const uploads = [];
  for (const document of expectedDocuments) {
    const { data: signedUpload, error: signedUploadError } = await adminClient.storage
      .from(credentialsBucket)
      .createSignedUploadUrl(document.storage_path);
    if (signedUploadError || !signedUpload) {
      await adminClient.from("tutor_credential_upload_sessions").delete().eq("id", sessionData.id);
      const cleanup = await adminClient.auth.admin.deleteUser(data.user.id);
      const cleanupMessage = cleanup.error
        ? ` No se pudo revertir la cuenta: ${cleanup.error.message}`
        : "";
      throw new Error(`No se pudo preparar el acceso seguro para los documentos.${cleanupMessage}`);
    }
    uploads.push({
      clientId: document.client_id,
      path: document.storage_path,
      token: signedUpload.token,
    });
  }

  return {
    ok: true,
    userId: data.user.id,
    emailConfirmationRequired: !data.session,
    session: data.session
      ? {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        }
      : null,
    uploadSessionId: sessionData.id,
    uploadSessionToken: token,
    uploads,
  };
}

async function finalizeTutorDocuments(
  requestBody: Record<string, unknown>,
  adminClient: ReturnType<typeof createClient>,
) {
  const uploadSession = await getUploadSession(
    adminClient,
    requestBody.uploadSessionId,
    requestBody.uploadSessionToken,
  );
  if (uploadSession.row.completed_at) return { ok: true };
  if (Date.parse(uploadSession.row.expires_at) <= Date.now()) {
    throw new Error("La sesión de carga expiró. Vuelve a iniciar el registro.");
  }

  for (const document of uploadSession.row.expected_documents) {
    const folder = `${uploadSession.row.tutor_user_id}/${document.kind}`;
    const filename = document.storage_path.split("/").pop();
    const { data, error } = await adminClient.storage
      .from(credentialsBucket)
      .list(folder, { limit: 100 });
    if (error)
      throw new Error(`No se pudo comprobar el documento ${document.file_name}: ${error.message}`);
    if (!filename || !data?.some((object) => object.name === filename)) {
      throw new Error(`No se completó la carga de ${document.file_name}.`);
    }
  }

  const { error } = await adminClient.rpc("finalize_tutor_credential_upload", {
    p_session_id: uploadSession.id,
    p_token_hash: uploadSession.tokenHash,
  });
  if (error)
    throw new Error(`No se pudieron registrar los documentos para revisión: ${error.message}`);
  return { ok: true };
}

async function cancelTutorDocuments(
  requestBody: Record<string, unknown>,
  adminClient: ReturnType<typeof createClient>,
) {
  const uploadSession = await getUploadSession(
    adminClient,
    requestBody.uploadSessionId,
    requestBody.uploadSessionToken,
  );
  if (uploadSession.row.completed_at) return { ok: true };
  const paths = uploadSession.row.expected_documents.map((document) => document.storage_path);
  const { error: storageError } = await adminClient.storage.from(credentialsBucket).remove(paths);
  if (storageError)
    throw new Error(`No se pudieron limpiar las cargas incompletas: ${storageError.message}`);
  const { error: deleteError } = await adminClient
    .from("tutor_credential_upload_sessions")
    .delete()
    .eq("id", uploadSession.id)
    .eq("token_hash", uploadSession.tokenHash);
  if (deleteError) throw new Error(`No se pudo cerrar la sesión de carga: ${deleteError.message}`);
  return { ok: true };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Método no permitido." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: "La función no tiene configuradas las credenciales de Supabase." },
      500,
    );
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const body: unknown = await request.json();
    if (!isRecord(body) || typeof body.action !== "string") {
      return jsonResponse({ error: "La solicitud tiene un formato inválido." }, 400);
    }
    if (body.action === "register") {
      return jsonResponse(await registerTutor(body, authClient, adminClient));
    }
    if (body.action === "finalize") {
      return jsonResponse(await finalizeTutorDocuments(body, adminClient));
    }
    if (body.action === "cancel") {
      return jsonResponse(await cancelTutorDocuments(body, adminClient));
    }
    return jsonResponse({ error: "Acción desconocida." }, 400);
  } catch (error) {
    return jsonResponse(
      {
        error: error instanceof Error ? error.message : "No se pudo procesar la solicitud.",
      },
      400,
    );
  }
});

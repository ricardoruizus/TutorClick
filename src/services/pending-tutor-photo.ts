interface PendingTutorPhoto {
  userId: string
  blob: Blob
  fileName: string
  fileType: string
  lastModified: number
}

function isPendingTutorPhoto(value: unknown): value is PendingTutorPhoto {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.userId === 'string' &&
    record.blob instanceof Blob &&
    typeof record.fileName === 'string' &&
    typeof record.fileType === 'string' &&
    typeof record.lastModified === 'number'
  )
}

const DATABASE_NAME = 'tutorclick-pending-uploads'
const STORE_NAME = 'tutor-photos'
const DATABASE_VERSION = 1

function openDatabase(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('Este navegador no permite conservar la foto pendiente en este dispositivo.'))
  }

  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'userId' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacenamiento local de fotos.'))
    request.onblocked = () => reject(new Error('Cierra otras pestañas de TutorClick para preparar la foto pendiente.'))
  })
}

export async function savePendingTutorPhoto(userId: string, file: File): Promise<void> {
  const database = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put({
      userId,
      blob: file,
      fileName: file.name,
      fileType: file.type,
      lastModified: file.lastModified,
    } satisfies PendingTutorPhoto)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar la foto pendiente.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Se canceló el guardado de la foto pendiente.'))
  }).finally(() => database.close())
}

export async function getPendingTutorPhoto(userId: string): Promise<File | null> {
  const database = await openDatabase()
  try {
    const record = await new Promise<PendingTutorPhoto | undefined>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(userId)
      request.onsuccess = () => {
        const record: unknown = request.result
        if (record === undefined || isPendingTutorPhoto(record)) {
          resolve(record)
        } else {
          reject(new Error('La foto pendiente guardada tiene un formato no reconocido.'))
        }
      }
      request.onerror = () => reject(request.error ?? new Error('No se pudo leer la foto pendiente.'))
    })
    if (!record) return null
    return new File([record.blob], record.fileName, {
      type: record.fileType,
      lastModified: record.lastModified,
    })
  } finally {
    database.close()
  }
}

export async function removePendingTutorPhoto(userId: string): Promise<void> {
  const database = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(userId)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo eliminar la foto local.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Se canceló la eliminación de la foto local.'))
  }).finally(() => database.close())
}

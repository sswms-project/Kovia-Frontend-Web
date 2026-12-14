import { z } from 'zod'

const draftRecordSchema = z.object({
  schemaVersion: z.literal(1),
  key: z.string(),
  revision: z.string(),
  version: z.string(),
  savedAt: z.number(),
  kind: z.enum(['content', 'pending', 'deleted']),
  values: z.unknown(),
  defaults: z.unknown().optional(),
})
export type FormDraftRecord = z.infer<typeof draftRecordSchema>
export class DraftConflictError extends Error {
  constructor() {
    super('Bản lưu đã thay đổi ở tab khác. Tải lại bản lưu và đối chiếu trước khi tiếp tục.')
  }
}
const lifetime = 24 * 60 * 60 * 1000
const maxCharacters = 2_000_000

async function database(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) throw new Error('Trình duyệt không hỗ trợ lưu nội dung nhập dở.')
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('kovia-form-drafts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'key' })
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Đóng tab Kovia cũ để cập nhật bộ nhớ bản lưu.'))
  })
}

export const formDraftStorage = {
  async read(key: string): Promise<FormDraftRecord | null> {
    const connection = await database()
    return new Promise((resolve, reject) => {
      const transaction = connection.transaction('drafts', 'readonly')
      const request = transaction.objectStore('drafts').get(key)
      let result: FormDraftRecord | null = null
      let failure: unknown
      request.onsuccess = () => {
        try {
          result = request.result === undefined ? null : draftRecordSchema.parse(request.result)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
      transaction.oncomplete = () => {
        connection.close()
        resolve(result)
      }
      transaction.onabort = transaction.onerror = () => {
        connection.close()
        reject(failure ?? transaction.error)
      }
    })
  },
  async write(
    input: Omit<FormDraftRecord, 'schemaVersion' | 'revision' | 'savedAt'>,
    expectedRevision: string | null,
    assertCurrent: () => void,
    resolvedPending = false
  ): Promise<FormDraftRecord> {
    assertCurrent()
    // Bounded serialization happens only on a debounced write, never during rendering.
    const serialized = JSON.stringify(input)
    const size = serialized.length
    if (size > maxCharacters)
      throw new Error(
        'Nội dung vượt dung lượng lưu hỗ trợ. Giữ form mở; chưa gửi thao tác lên máy chủ.'
      )
    const connection = await database()
    return new Promise((resolve, reject) => {
      const transaction = connection.transaction('drafts', 'readwrite')
      const store = transaction.objectStore('drafts')
      const request = store.get(input.key)
      let result: FormDraftRecord
      let failure: unknown
      request.onsuccess = () => {
        try {
          assertCurrent()
          const existing =
            request.result === undefined ? null : draftRecordSchema.parse(request.result)
          if ((existing?.revision ?? null) !== expectedRevision) throw new DraftConflictError()
          if (existing?.kind === 'pending' && input.kind !== 'pending' && !resolvedPending)
            throw new Error('Không thể bỏ hoặc ghi đè thao tác chưa xác định kết quả.')
          result = {
            ...JSON.parse(serialized),
            schemaVersion: 1,
            revision: crypto.randomUUID(),
            savedAt: Date.now(),
          }
          store.put(result)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
      transaction.oncomplete = () => {
        connection.close()
        resolve(result)
      }
      transaction.onabort = transaction.onerror = () => {
        connection.close()
        reject(failure ?? transaction.error)
      }
    })
  },
}

export function isRestorableDraft(record: FormDraftRecord | null) {
  return (
    !!record &&
    (record.kind === 'pending' ||
      (record.kind === 'content' &&
        record.savedAt <= Date.now() &&
        Date.now() - record.savedAt <= lifetime))
  )
}

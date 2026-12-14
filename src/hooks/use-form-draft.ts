'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { useAuthStore } from '@/stores/auth.store'
import { formDraftStorage, isRestorableDraft, type FormDraftRecord } from '@/lib/form-draft-storage'
import { logger } from '@/lib/logger'
import { toast } from 'sonner'

interface Options<T extends FieldValues> {
  form: UseFormReturn<T>
  scope: string
  version: string
  enabled: boolean
  parse: (values: unknown) => T
  hasContent?: (values: T, defaults?: unknown) => boolean
  getContentDefaults?: () => unknown
  onRestoreDefaults?: (defaults: unknown) => void
}
type Phase = 'checking' | 'choice' | 'ready' | 'pending' | 'error' | 'stale'
function isStorageWriteFailure(error: unknown) {
  return (
    error instanceof DOMException &&
    ['QuotaExceededError', 'SecurityError', 'InvalidStateError', 'UnknownError'].includes(
      error.name
    )
  )
}
export function useFormDraft<T extends FieldValues>(options: Options<T>) {
  const latest = useRef(options)
  const user = useAuthStore((state) => state.user)
  const loginIdentity = JSON.stringify([user?.tenantId, user?.id, user?.loginSessionId])
  const generation = useRef(0)
  const revision = useRef<string | null>(null)
  const record = useRef<FormDraftRecord | null>(null)
  const submitted = useRef<{ scope: string; version: string; revision: string } | null>(null)
  const phase = useRef<Phase>('checking')
  const dirty = useRef(false)
  const stopped = useRef(false)
  const readVerified = useRef(false)
  const onlineOnly = useRef(false)
  const persistentRevision = useRef<string | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const [attempt, setAttempt] = useState(0)
  const recoveryKey = JSON.stringify([options.scope, options.enabled, options.version, attempt])
  const [state, setState] = useState<{
    key: string
    scope: string
    phase: Phase
    savedAt?: number
    error?: string
    onlineOnly?: boolean
    canContinueOnline?: boolean
  }>({ key: recoveryKey, scope: options.scope, phase: 'checking' })
  useLayoutEffect(() => {
    latest.current = options
  })
  const assertCurrent = useCallback(
    (finished = false) => {
      if (
        (!finished && !latest.current.enabled) ||
        latest.current.scope !== options.scope ||
        (!finished && latest.current.version !== options.version) ||
        JSON.stringify([
          useAuthStore.getState().user?.tenantId,
          useAuthStore.getState().user?.id,
          useAuthStore.getState().user?.loginSessionId,
        ]) !== loginIdentity
      )
        throw new Error('Tài khoản hoặc phạm vi form đã thay đổi.')
    },
    [options.scope, options.version, loginIdentity]
  )
  const publish = useCallback(
    (next: Omit<typeof state, 'scope' | 'key'>) => {
      try {
        assertCurrent()
      } catch {
        return
      }
      setState({ key: recoveryKey, scope: options.scope, onlineOnly: onlineOnly.current, ...next })
    },
    [options.scope, recoveryKey, assertCurrent]
  )
  const write = useCallback(
    async (kind: FormDraftRecord['kind'], values: unknown, resolved = false) => {
      const serialized = JSON.stringify(values)
      const serializedDefaults =
        kind === 'content' ? JSON.stringify(latest.current.getContentDefaults?.()) : undefined
      const original = generation.current
      const guard = () => {
        assertCurrent()
        if (original !== generation.current) throw new Error('Lượt lưu đã kết thúc.')
      }
      const operation = queue.current
        .catch(() => undefined)
        .then(async () => {
          guard()
          const frozen: unknown = JSON.parse(serialized)
          const defaults: unknown =
            serializedDefaults === undefined ? undefined : JSON.parse(serializedDefaults)
          // Feature schemas allow unfinished inputs but omit files and scan confirmations.
          const content = (value: unknown) =>
            latest.current.parse(JSON.parse(JSON.stringify(value)))
          const snapshot =
            kind === 'content'
              ? content(frozen)
              : kind === 'pending' && frozen && typeof frozen === 'object' && 'content' in frozen
                ? { ...frozen, content: content(frozen.content) }
                : frozen
          const emptyContent =
            kind === 'content' && latest.current.hasContent?.(snapshot as T, defaults) === false
          const input = {
            key: options.scope,
            version: options.version,
            kind: emptyContent ? ('deleted' as const) : kind,
            values: emptyContent ? null : snapshot,
            ...(kind === 'content' && !emptyContent && defaults !== undefined ? { defaults } : {}),
          }
          const result =
            onlineOnly.current && kind !== 'deleted'
              ? {
                  ...input,
                  schemaVersion: 1 as const,
                  revision: crypto.randomUUID(),
                  savedAt: Date.now(),
                }
              : await formDraftStorage.write(
                  input,
                  onlineOnly.current && kind === 'deleted'
                    ? persistentRevision.current
                    : revision.current,
                  guard,
                  resolved
                )
          guard()
          if (!onlineOnly.current || kind === 'deleted')
            persistentRevision.current = result.revision
          revision.current = result.revision
          record.current = result
          return result
        })
      queue.current = operation
      return operation
    },
    [options.scope, options.version, assertCurrent]
  )
  useEffect(() => {
    const original = ++generation.current
    if (!options.enabled) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    if (
      onlineOnly.current &&
      record.current?.kind === 'pending' &&
      record.current.key === options.scope
    ) {
      phase.current = 'pending'
      stopped.current = true
      publish({ phase: 'pending', onlineOnly: true })
      return
    }
    phase.current = 'checking'
    stopped.current = false
    readVerified.current = false
    onlineOnly.current = false
    dirty.current = false
    const report = (next: Omit<typeof state, 'scope' | 'key'>) => {
      if (active) {
        phase.current = next.phase
        publish(next)
      }
    }
    void formDraftStorage
      .read(options.scope)
      .then((value) => {
        assertCurrent()
        if (!active || generation.current !== original) return
        record.current = value
        readVerified.current = true
        persistentRevision.current = value?.revision ?? null
        revision.current = value?.revision ?? null
        let emptyContent = false
        let invalidContent = false
        if (
          isRestorableDraft(value) &&
          value?.kind === 'content' &&
          value.version === options.version &&
          latest.current.hasContent
        ) {
          try {
            emptyContent =
              latest.current.hasContent(latest.current.parse(value.values), value.defaults) ===
              false
          } catch {
            invalidContent = true
          }
        }
        report({
          phase:
            !isRestorableDraft(value) || emptyContent
              ? 'ready'
              : value?.kind === 'pending'
                ? 'pending'
                : value?.version !== options.version
                  ? 'stale'
                  : 'choice',
          ...(invalidContent
            ? {
                error:
                  'Bản lưu không còn phù hợp với biểu mẫu. Bạn có thể bỏ bản lưu để nhập lại; dữ liệu trên máy chủ không thay đổi.',
              }
            : {}),
        })
      })
      .catch((error) =>
        report({
          phase: 'error',
          error: error instanceof Error ? error.message : 'Không đọc được bản lưu.',
        })
      )
    const flush = () => {
      clearTimeout(timer)
      if (!active || !dirty.current || stopped.current || phase.current !== 'ready') return
      const values = options.form.getValues()
      dirty.current = false
      if (onlineOnly.current) return
      void write('content', values)
        .then((value) => report({ phase: 'ready', savedAt: value.savedAt }))
        .catch((error) => {
          dirty.current = true
          report({
            phase: 'error',
            error: error instanceof Error ? error.message : 'Chưa lưu được nội dung.',
            canContinueOnline:
              isStorageWriteFailure(error) &&
              readVerified.current &&
              record.current?.kind !== 'pending',
          })
        })
    }
    const subscription = options.form.watch((_values, info) => {
      if (!info.name) {
        clearTimeout(timer)
        dirty.current = false
        return
      }
      if (phase.current !== 'ready' || stopped.current) return
      dirty.current = true
      clearTimeout(timer)
      timer = setTimeout(flush, 500)
    })
    const background = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', background)
    return () => {
      flush()
      active = false
      clearTimeout(timer)
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', background)
    }
    // Version changes require a new recovery pass; old queued writes are invalidated by its generation.
  }, [
    options.scope,
    options.enabled,
    options.version,
    options.form,
    attempt,
    assertCurrent,
    publish,
    write,
  ])
  return {
    ...state,
    phase: state.key === recoveryKey && options.enabled ? state.phase : ('checking' as Phase),
    continueOnline: () => {
      assertCurrent()
      if (
        phase.current !== 'error' ||
        !state.canContinueOnline ||
        !readVerified.current ||
        record.current?.kind === 'pending'
      )
        throw new Error(
          'Chưa đủ điều kiện tiếp tục trực tuyến. Cần kiểm tra bản lưu hoặc thao tác trước.'
        )
      onlineOnly.current = true
      stopped.current = false
      dirty.current = false
      phase.current = 'ready'
      publish({ phase: 'ready', onlineOnly: true })
    },
    restore: () => {
      try {
        assertCurrent()
        if (record.current?.kind !== 'content' || record.current.version !== options.version)
          throw new Error('Bản lưu không còn khớp phiên bản chứng từ.')
        const values = options.parse(record.current.values)
        options.onRestoreDefaults?.(record.current.defaults)
        options.form.reset(values, { keepDefaultValues: true })
        phase.current = 'ready'
        publish({ phase: 'ready', savedAt: record.current.savedAt })
      } catch (error) {
        const contentRecord = record.current?.kind === 'content'
        const recoveryPhase = contentRecord
          ? record.current?.version === options.version
            ? 'choice'
            : 'stale'
          : 'error'
        phase.current = recoveryPhase
        publish({
          phase: recoveryPhase,
          error: contentRecord
            ? 'Không khôi phục được nội dung bản lưu. Bạn có thể bỏ bản lưu để nhập lại; dữ liệu trên máy chủ không thay đổi.'
            : error instanceof Error
              ? error.message
              : 'Không khôi phục được bản lưu.',
        })
      }
    },
    discard: async () => {
      assertCurrent()
      if (record.current?.kind === 'pending')
        throw new Error('Không thể bỏ thao tác chưa xác định kết quả.')
      generation.current++
      stopped.current = true
      dirty.current = false
      try {
        await write('deleted', null)
      } catch (error) {
        assertCurrent()
        phase.current = 'error'
        publish({
          phase: 'error',
          error:
            error instanceof Error
              ? error.message
              : 'Chưa bỏ được bản lưu. Tải lại để đối chiếu trước khi tiếp tục.',
        })
        throw error
      }
      options.form.reset()
      stopped.current = false
      phase.current = 'ready'
      publish({ phase: 'ready' })
    },
    keep: async () => {
      assertCurrent()
      if (onlineOnly.current)
        throw new Error(
          'Không lưu được trên trình duyệt. Giữ form mở hoặc chủ động lưu lên máy chủ trước khi rời.'
        )
      if (phase.current !== 'ready')
        throw new Error('Hoàn tất khôi phục hoặc đối soát trước khi rời form.')
      await write('content', options.form.getValues())
      stopped.current = true
    },
    beforeSubmit: async (operation: string, request?: unknown) => {
      assertCurrent()
      if (phase.current !== 'ready') throw new Error('Hoàn tất khôi phục nội dung trước khi gửi.')
      stopped.current = true
      dirty.current = false
      phase.current = 'checking'
      publish({ phase: 'checking' })
      try {
        const pending = await write('pending', {
          operation,
          content: options.form.getValues(),
          ...(request === undefined ? {} : { request }),
        })
        submitted.current = {
          scope: options.scope,
          version: options.version,
          revision: pending.revision,
        }
        stopped.current = true
        phase.current = 'pending'
        publish({ phase: 'pending' })
      } catch (error) {
        assertCurrent()
        phase.current = 'error'
        publish({
          phase: 'error',
          error: error instanceof Error ? error.message : 'Chưa bảo toàn được lần gửi.',
          canContinueOnline:
            isStorageWriteFailure(error) &&
            readVerified.current &&
            record.current?.kind !== 'pending',
        })
        throw error
      }
    },
    confirmed: async () => {
      const owned = submitted.current
      try {
        assertCurrent(true)
      } catch (error) {
        logger.error(error)
        return
      }
      if (!owned || owned.scope !== options.scope || owned.version !== options.version) return
      const rereadCurrentVersion = () => {
        try {
          assertCurrent(true)
          setAttempt((value) => value + 1)
        } catch (error) {
          logger.error(error)
        }
      }
      generation.current++
      stopped.current = true
      try {
        if (onlineOnly.current) {
          // The server acknowledged this in-memory command. Try removing only the last known
          // persistent content; never erase a newer tab's revision to tidy an online-only save.
          try {
            const deleted = await formDraftStorage.write(
              { key: owned.scope, version: owned.version, kind: 'deleted', values: null },
              persistentRevision.current,
              () => assertCurrent(true),
              true
            )
            persistentRevision.current = deleted.revision
          } catch (error) {
            logger.error(error)
            toast.warning(
              'Đã lưu trên máy chủ. Chưa dọn được bản lưu cũ của trình duyệt; đối chiếu chứng từ khi mở lại.'
            )
          }
          assertCurrent(true)
          if (submitted.current === owned) submitted.current = null
          record.current = null
          try {
            assertCurrent()
          } catch {
            rereadCurrentVersion()
            return
          }
          phase.current = 'ready'
          publish({ phase: 'ready', onlineOnly: true })
          return
        }
        // Acknowledgement may already have changed server permissions/version. Delete only this
        // submission's revision; a new tab or a new command must never be cleared by an old result.
        const cleanup = queue.current
          .catch(() => undefined)
          .then(() =>
            formDraftStorage.write(
              { key: owned.scope, version: owned.version, kind: 'deleted', values: null },
              owned.revision,
              () => assertCurrent(true),
              true
            )
          )
        queue.current = cleanup
        const deleted = await cleanup
        if (submitted.current === owned) submitted.current = null
        try {
          assertCurrent()
        } catch {
          // The current-version read may have observed this pending record before cleanup.
          rereadCurrentVersion()
          return
        }
        revision.current = deleted.revision
        record.current = deleted
        phase.current = 'ready'
        publish({ phase: 'ready' })
      } catch (error) {
        try {
          assertCurrent()
        } catch {
          logger.error(error)
          rereadCurrentVersion()
          return
        }
        phase.current = 'pending'
        logger.error(error)
        toast.warning(
          'Đã lưu trên máy chủ nhưng chưa dọn được bản lưu trình duyệt. Kiểm tra chứng từ trước khi thao tác tiếp.'
        )
        publish({
          phase: 'pending',
          error:
            error instanceof Error
              ? error.message
              : 'Đã lưu trên máy chủ; chưa dọn được dấu đối soát.',
        })
      }
    },
    rejected: async () => {
      assertCurrent()
      await write('content', options.form.getValues(), true)
      stopped.current = false
      phase.current = 'ready'
      publish({ phase: 'ready' })
    },
    retry: () => setAttempt((value) => value + 1),
  }
}

import { useMemo, useSyncExternalStore } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { logger } from '@/lib/logger'
import { axiosClient } from '@/lib/axios'
import { useAuthStore } from '@/stores/auth.store'
import { useFormDraft } from '@/hooks/use-form-draft'
import { cycleCountDraftContentSchema } from '../../schemas/cycle-count-draft-content.schema'
import type { CycleCountDamageDraft } from './types'

interface CycleCountDraftState {
  quantities: Record<string, string>
  damaged: Record<string, string>
  notes: Record<string, string>
  damage: Record<string, CycleCountDamageDraft>
}
type DraftAction<T> = Record<string, T> | ((current: Record<string, T>) => Record<string, T>)
const EMPTY_DRAFTS: CycleCountDraftState = { quantities: {}, damaged: {}, notes: {}, damage: {} }
function subscribeLegacy(callback: () => void) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}
export function getCycleCountDraftKey(cycleCountId: string, recountRound: number, userId: string) {
  return `cycle-count-drafts:${cycleCountId}:${recountRound}:${userId}`
}

export function useCycleCountDrafts(storageKey: string | null, version: string) {
  const user = useAuthStore((state) => state.user)
  const form = useForm<CycleCountDraftState>({ defaultValues: EMPTY_DRAFTS })
  const values = useWatch({ control: form.control }) as CycleCountDraftState
  const enabled = !!storageKey && !!version && !!user && storageKey.endsWith(`:${user.id}`)
  const recovery = useFormDraft({
    form,
    scope: JSON.stringify([axiosClient.defaults.baseURL, user?.tenantId, user?.id, storageKey]),
    version,
    enabled,
    parse: (value) => cycleCountDraftContentSchema.parse(value),
  })
  const raw = useSyncExternalStore(
    subscribeLegacy,
    () => {
      if (!enabled || !storageKey || recovery.phase !== 'ready') return null
      try {
        return localStorage.getItem(storageKey)
      } catch {
        return 'storage unavailable'
      }
    },
    () => null
  )
  const legacy = useMemo(() => {
    if (!raw || !storageKey) return null
    try {
      return { key: storageKey, raw, values: cycleCountDraftContentSchema.parse(JSON.parse(raw)) }
    } catch {
      return null
    }
  }, [raw, storageKey])
  const legacyError =
    raw && !legacy
      ? 'Bản lưu kiểm kê cũ không đọc được. Bản gốc vẫn được giữ nguyên trên trình duyệt.'
      : null

  function setField(field: 'quantities' | 'damaged' | 'notes') {
    return (action: DraftAction<string>) => {
      if (enabled && recovery.phase !== 'ready') return
      const current = form.getValues(field)
      const next = typeof action === 'function' ? action(current) : action
      form.setValue(field, next, { shouldDirty: true })
    }
  }
  async function importLegacy() {
    if (!enabled || !legacy || legacy.key !== storageKey || recovery.phase !== 'ready') return
    if (
      form.formState.isDirty &&
      !window.confirm('Thay nội dung đang nhập bằng bản lưu cũ đã đối chiếu?')
    )
      return
    try {
      form.reset(legacy.values, { keepDefaultValues: true })
      await recovery.keep()
      if (localStorage.getItem(legacy.key) === legacy.raw) localStorage.removeItem(legacy.key)
      recovery.retry()
    } catch (error) {
      logger.error(error)
      toast.error('Chưa chuyển được bản lưu cũ. Bản gốc chưa bị xóa.')
    }
  }
  async function discardDrafts() {
    try {
      await recovery.discard()
    } catch (error) {
      logger.error(error)
      toast.error('Chưa bỏ được bản lưu kiểm kê.')
    }
  }
  return {
    recovery: enabled ? recovery : undefined,
    legacy: legacy?.key === storageKey ? legacy.values : null,
    legacyError,
    importLegacy,
    drafts: values.quantities ?? {},
    damagedDrafts: values.damaged ?? {},
    noteDrafts: values.notes ?? {},
    damageDrafts: values.damage ?? {},
    setDrafts: setField('quantities'),
    setDamagedDrafts: setField('damaged'),
    setNoteDrafts: setField('notes'),
    setDamageDrafts: (action: DraftAction<CycleCountDamageDraft>) => {
      if (enabled && recovery.phase !== 'ready') return
      form.setValue(
        'damage',
        typeof action === 'function' ? action(form.getValues('damage')) : action,
        { shouldDirty: true }
      )
    },
    discardDrafts,
  }
}

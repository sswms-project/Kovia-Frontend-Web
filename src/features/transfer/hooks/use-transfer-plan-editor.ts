'use client'

import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useFormDraft } from '@/hooks/use-form-draft'
import { useAuthStore } from '@/stores/auth.store'
import { axiosClient } from '@/lib/axios'
import { logger } from '@/lib/logger'
import { transferPlanContentSchema } from '../schemas/transfer-plan-content.schema'
import { toast } from 'sonner'
import type { TransferDetail, TransferPutAwayPlanSuggestions } from '../types/transfer.types'
import { createTransferPutawayPlanSchema } from '../schemas/transfer-putaway-plan.schema'
import {
  applyTransferPlanSuggestions,
  buildTransferPlanDraft,
  reconcileTransferPlanDraft,
  type TransferPlanDraftItem,
} from '../utils/transfer-putaway-plan'
import { describeTransferError } from '../utils/transfer-errors'
import { useSetTransferPutAwayPlanMutation } from './use-transfer-putaway-plan'

export function useTransferPlanEditor(
  transfer: TransferDetail | undefined,
  precisionByUnit: ReadonlyMap<string, number>,
  canManage: boolean
) {
  const [isOpen, setIsOpen] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const contentForm = useForm<{ draft: TransferPlanDraftItem[] }>({ defaultValues: { draft: [] } })
  const draft = useWatch({ control: contentForm.control, name: 'draft' }) as TransferPlanDraftItem[]
  const setDraft = (value: TransferPlanDraftItem[]) =>
    contentForm.setValue('draft', value, { shouldDirty: true })
  const [editingVersion, setEditingVersion] = useState('')
  const user = useAuthStore((state) => state.user)
  const persists = !!user && canManage
  const contentDraft = useFormDraft({
    form: contentForm,
    scope: JSON.stringify([
      axiosClient.defaults.baseURL,
      user?.tenantId,
      user?.id,
      'transfer-putaway-plan',
      transfer?.id,
    ]),
    version: editingVersion,
    enabled: persists && isOpen && !!transfer,
    parse: (value) => transferPlanContentSchema.parse(value),
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [reloadRequired, setReloadRequired] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const version = useRef<string | null>(null)
  const locked = useRef(false)
  const hasUserEdits = useRef(false)
  const mutation = useSetTransferPutAwayPlanMutation()

  function change(next: TransferPlanDraftItem[]) {
    if (locked.current || !canManage || (persists && contentDraft.phase !== 'ready')) return
    hasUserEdits.current = true
    setDraft(next)
    setIsDirty(true)
    setErrors({})
  }
  return {
    recovery: persists && isOpen ? contentDraft : undefined,
    isOpen,
    isDirty: isDirty || contentForm.formState.isDirty,
    draft,
    errors,
    reloadRequired,
    errorMessage,
    isPending: mutation.isPending,
    open: () => {
      if (!transfer || locked.current) return
      hasUserEdits.current = false
      version.current = transfer.version
      setEditingVersion(transfer.version ?? '')
      contentForm.reset({ draft: buildTransferPlanDraft(transfer.items) })
      setErrors({})
      setIsDirty(
        canManage &&
          transfer.items.some(
            (item) =>
              !item.putAwayPlan?.length &&
              item.destinationSlotId &&
              item.destinationSlotPath &&
              item.quantity > item.stoppedQuantity
          )
      )
      setErrorMessage(null)
      setReloadRequired(false)
      setIsOpen(true)
    },
    close: async () => {
      if (locked.current) return
      try {
        if (persists && contentDraft.phase === 'ready' && contentForm.formState.isDirty)
          await contentDraft.keep()
        setIsOpen(false)
      } catch (error) {
        logger.error(error)
        toast.error('Chưa lưu được nội dung kế hoạch.')
      }
    },
    change,
    seedSuggestions: (suggestions: TransferPutAwayPlanSuggestions) => {
      // Unsaved request prefills enable Save without blocking rules for untouched items.
      if (
        !transfer ||
        !canManage ||
        locked.current ||
        !isOpen ||
        (persists && contentDraft.phase !== 'ready') ||
        hasUserEdits.current ||
        contentForm.formState.isDirty ||
        reloadRequired
      )
        return
      const generated = applyTransferPlanSuggestions(draft, transfer.items, suggestions)
      const next = draft.map((entry) => {
        const item = transfer.items.find((item) => item.id === entry.itemId)
        return item?.putAwayPlan?.length || (item?.destinationSlotId && item.destinationSlotPath)
          ? entry
          : (generated.find((item) => item.itemId === entry.itemId) ?? entry)
      })
      if (JSON.stringify(next) !== JSON.stringify(draft)) {
        setDraft(next)
        setIsDirty(true)
        setErrors({})
      }
    },
    apply: (
      suggestions: TransferPutAwayPlanSuggestions,
      only?: { itemId: string; slotId: string }
    ) => {
      if (transfer && isOpen && !reloadRequired)
        change(applyTransferPlanSuggestions(draft, transfer.items, suggestions, only))
    },
    rebase: (fresh: TransferDetail, source: 'reload' | 'saved' = 'reload') => {
      if (locked.current) return
      // A reload preserves the draft for review; late rules must not replace it.
      hasUserEdits.current = source !== 'saved'
      version.current = fresh.version
      setEditingVersion(fresh.version ?? '')
      setDraft(
        source === 'saved'
          ? buildTransferPlanDraft(fresh.items)
          : reconcileTransferPlanDraft(draft, fresh.items)
      )
      setErrors({})
      setReloadRequired(false)
      setErrorMessage(
        source === 'saved'
          ? null
          : 'Đã tải kế hoạch mới; số lượng đang sửa được giữ lại. Hãy kiểm tra trước khi lưu.'
      )
    },
    submit: async () => {
      if (!transfer || !canManage || locked.current || reloadRequired) return false
      const parsed = createTransferPutawayPlanSchema(transfer.items, precisionByUnit).safeParse({
        expectedVersion: version.current ?? '',
        items: draft,
      })
      if (!parsed.success) {
        setErrors(
          Object.fromEntries(
            parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message])
          )
        )
        setErrorMessage('Hãy kiểm tra các trường được đánh dấu trước khi lưu.')
        return false
      }
      locked.current = true
      try {
        if (persists)
          await contentDraft.beforeSubmit('SetTransferPutAwayPlan', {
            transferId: transfer.id,
            request: parsed.data,
          })
        await mutation.mutateAsync({ transferId: transfer.id, request: parsed.data })
        if (persists) await contentDraft.confirmed()
        setIsDirty(false)
        setIsOpen(false)
        toast.success('Đã lưu kế hoạch cất hàng.')
        return true
      } catch (error) {
        const result = describeTransferError(error, 'Không thể lưu kế hoạch cất hàng.')
        if (persists && result.kind !== 'unknown-result') await contentDraft.rejected()
        setErrorMessage(
          result.kind === 'unknown-result'
            ? 'Chưa xác định được kết quả lưu. Tải lại để đối chiếu trước khi thao tác tiếp; nội dung đang sửa được giữ lại.'
            : result.message
        )
        if (result.kind !== 'rejected') setReloadRequired(true)
        return false
      } finally {
        locked.current = false
      }
    },
  }
}

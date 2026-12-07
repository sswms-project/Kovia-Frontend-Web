'use client'

import { useEffect, useRef, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import { useFormDraft } from '@/hooks/use-form-draft'
import { axiosClient } from '@/lib/axios'
import { transferContentSchema } from '../schemas/transfer-content.schema'
import { APP_ROUTES } from '@/routes/app-routes'
import type { TransferFormMode } from '../components/TransferFormPage'
import type { TransferRequestFormValues } from '../schemas/transfer-request.schema'
import type { TransferDetail } from '../types/transfer.types'
import { describeTransferError, logTransferError } from '../utils/transfer-errors'
import { transferService } from '../services/transfer.service'
import {
  toSaveDraftRequest,
  toUpdateTransferRequest,
  transferToFormValues,
  matchesSavedTransferDraft,
} from '../utils/transfer-form'
import {
  useSaveTransferDraftMutation,
  useSubmitTransferDraftMutation,
  useUpdateTransferMutation,
} from './use-transfers'

interface UseTransferFormActionsOptions {
  readonly persistenceEnabled?: boolean
  readonly mode: TransferFormMode
  readonly transferId?: string
  readonly detail: TransferDetail | undefined
  readonly form: UseFormReturn<TransferRequestFormValues>
  /** Gọi sau khi yêu cầu đã được gửi tới kho xuất thành công (không gọi khi chỉ lưu nháp). */
  readonly onRequestSubmitted?: (transferId: string) => void
  readonly refetchDetail: () => Promise<{ data?: TransferDetail; isError?: boolean }>
  /** Gọi khi người dùng chấp nhận dữ liệu mới của server (tải lại) hoặc bỏ qua cảnh báo thay đổi. */
  readonly dismissRealtime: () => void
}

/** Lưu nháp, gửi yêu cầu và sửa phiếu của form điều chuyển; giữ trạng thái xác nhận và xung đột phiên bản. */
export function useTransferFormActions({
  mode,
  persistenceEnabled = false,
  transferId,
  detail,
  form,
  onRequestSubmitted,
  refetchDetail,
  dismissRealtime,
}: UseTransferFormActionsOptions) {
  const router = useRouter()
  const hydratedId = useRef<string | null>(null)
  const draftIdRef = useRef<string | null>(null)
  const draftVersionRef = useRef<string | null>(null)
  const [contentSnapshot, setContentSnapshot] = useState<{ id: string; version: string } | null>(
    null
  )
  if (detail?.version && contentSnapshot?.id !== detail.id)
    setContentSnapshot({ id: detail.id, version: detail.version })
  const draftUser = useAuthStore((state) => state.user)
  const contentDraft = useFormDraft({
    form,
    scope: JSON.stringify([
      axiosClient.defaults.baseURL,
      draftUser?.tenantId,
      draftUser?.id,
      'transfer-request',
      transferId ?? 'new',
    ]),
    version: contentSnapshot?.version ?? detail?.version ?? 'create-v1',
    enabled: persistenceEnabled && !!draftUser && (!transferId || !!detail),
    parse: (value) => transferContentSchema.parse(value),
  })
  const unreviewedDraft = useRef(false)
  const actionLock = useRef(false)
  const uncertain = useRef(false)
  const [unknownResult, setUnknownResult] = useState(false)
  const [unknownTransferId, setUnknownTransferId] = useState<string | null>(null)
  const [isChecking, setIsChecking] = useState(false)
  const [actionPending, setActionPending] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [hasConflict, setHasConflict] = useState(false)

  const saveDraftMutation = useSaveTransferDraftMutation()
  const submitDraftMutation = useSubmitTransferDraftMutation()
  const updateMutation = useUpdateTransferMutation()
  const isSaving =
    actionPending ||
    saveDraftMutation.isPending ||
    submitDraftMutation.isPending ||
    updateMutation.isPending

  useEffect(() => {
    if (!detail || hydratedId.current === detail.id) return
    hydratedId.current = detail.id
    draftIdRef.current = detail.status === 'Draft' ? detail.id : null
    draftVersionRef.current = detail.version
    form.reset(transferToFormValues(detail))
  }, [detail, form])

  function reportError(error: unknown, fallback: string) {
    const description = describeTransferError(error, fallback)
    toast.error(description.message)
    if (description.kind === 'conflict') setHasConflict(true)
    if (description.kind === 'unknown-result') {
      uncertain.current = true
      setUnknownResult(true)
      setUnknownTransferId(draftIdRef.current ?? transferId ?? null)
    }
  }

  async function saveDraft(values: TransferRequestFormValues): Promise<string | null> {
    const expectedVersion =
      draftVersionRef.current ?? (mode === 'draft' ? (detail?.version ?? null) : null)
    if (draftIdRef.current && !expectedVersion)
      throw new Error('Thiếu phiên bản nháp. Vui lòng tải lại trước khi lưu.')
    const request = toSaveDraftRequest(values, expectedVersion, detail)
    if (persistenceEnabled) await contentDraft.beforeSubmit('SaveTransferDraft')
    const response = await saveDraftMutation
      .mutateAsync({
        transferId: draftIdRef.current,
        request,
      })
      .catch(async (error: unknown) => {
        if (persistenceEnabled && describeTransferError(error, '').kind !== 'unknown-result')
          await contentDraft.rejected()
        throw error
      })
    draftIdRef.current = response.data
    draftVersionRef.current = null
    const refreshed = await transferService.getTransfer(response.data)
    if (!refreshed.data.version)
      throw new Error('Không tải được phiên bản nháp vừa lưu. Vui lòng tải lại phiếu.')
    if (!matchesSavedTransferDraft(request, refreshed.data)) {
      unreviewedDraft.current = true
      throw {
        statusCode: 409,
        message:
          'Nội dung phiếu đã thay đổi sau khi lưu. Vui lòng tải lại và kiểm tra trước khi tiếp tục.',
      }
    }
    draftVersionRef.current = refreshed.data.version
    if (persistenceEnabled) await contentDraft.confirmed()
    return response.data
  }

  async function reload() {
    if (uncertain.current || actionLock.current) return
    if (!transferId && draftIdRef.current) {
      router.replace(APP_ROUTES.transferEdit(draftIdRef.current))
      return
    }
    const refreshed = await refetchDetail()
    if (refreshed.isError || !refreshed.data?.version) {
      toast.error('Chưa tải được nội dung mới. Vui lòng thử tải lại trước khi tiếp tục.')
      return
    }
    if (refreshed.data) {
      form.reset(transferToFormValues(refreshed.data))
      draftVersionRef.current = refreshed.data.version
      setContentSnapshot({ id: refreshed.data.id, version: refreshed.data.version })
      unreviewedDraft.current = false
    }
    dismissRealtime()
    setHasConflict(false)
  }

  function dismissChange() {
    if (unreviewedDraft.current) {
      toast.error('Cần tải lại và kiểm tra nội dung đã thay đổi trước khi tiếp tục.')
      return
    }
    dismissRealtime()
    setHasConflict(false)
  }

  async function checkResult() {
    const id = draftIdRef.current ?? transferId
    if (!uncertain.current || !id || actionLock.current) return
    actionLock.current = true
    setIsChecking(true)
    try {
      const response = await transferService.getTransfer(id)
      form.reset(transferToFormValues(response.data))
      router.push(APP_ROUTES.transferDetail(id))
    } catch (error) {
      logTransferError(error)
      reportError(error, 'Chưa thể đối chiếu phiếu. Nội dung nhập vẫn được giữ lại.')
    } finally {
      actionLock.current = false
      setIsChecking(false)
    }
  }

  async function handleSaveDraft(values: TransferRequestFormValues) {
    if (actionLock.current || uncertain.current || unreviewedDraft.current) return
    actionLock.current = true
    setActionPending(true)
    try {
      const beforeSave = JSON.stringify(form.getValues())
      const id = await saveDraft(values)
      const changedWhileSaving = JSON.stringify(form.getValues()) !== beforeSave
      form.reset(values, changedWhileSaving ? { keepValues: true, keepDirty: true } : undefined)
      if (persistenceEnabled) contentDraft.retry()
      toast.success('Đã lưu nháp. Nháp chưa giữ chỗ tồn kho.')
      if (id && !transferId && !changedWhileSaving) router.replace(APP_ROUTES.transferEdit(id))
    } catch (error) {
      reportError(error, 'Không thể lưu nháp.')
    } finally {
      actionLock.current = false
      setActionPending(false)
    }
  }

  async function handleSubmitRequest(values: TransferRequestFormValues) {
    if (actionLock.current || uncertain.current || unreviewedDraft.current) return
    actionLock.current = true
    setActionPending(true)
    let draftId: string | null = null
    try {
      draftId = await saveDraft(values)
      if (!draftId) return
      if (persistenceEnabled) await contentDraft.beforeSubmit('SubmitTransferDraft')
      await submitDraftMutation
        .mutateAsync({
          transferId: draftId,
          request: { expectedVersion: draftVersionRef.current },
        })
        .catch(async (error: unknown) => {
          if (persistenceEnabled && describeTransferError(error, '').kind !== 'unknown-result')
            await contentDraft.rejected()
          throw error
        })
      if (persistenceEnabled) await contentDraft.confirmed()
      onRequestSubmitted?.(draftId)
      form.reset(values)
      setIsConfirmOpen(false)
      toast.success('Đã gửi yêu cầu tới kho xuất. Tồn kho chưa được giữ chỗ.')
      router.push(APP_ROUTES.transferDetail(draftId))
    } catch (error) {
      setIsConfirmOpen(false)
      const description = describeTransferError(error, 'Không thể tạo yêu cầu điều chuyển.')
      reportError(error, draftId ? 'Đã lưu nháp nhưng chưa gửi được.' : description.message)
    } finally {
      actionLock.current = false
      setActionPending(false)
    }
  }

  async function handleUpdate(values: TransferRequestFormValues) {
    if (!transferId || !detail?.version || actionLock.current || uncertain.current) return
    actionLock.current = true
    setActionPending(true)
    try {
      if (persistenceEnabled) await contentDraft.beforeSubmit('UpdateTransfer')
      await updateMutation.mutateAsync({
        transferId,
        request: toUpdateTransferRequest(values, detail, draftVersionRef.current ?? detail.version),
      })
      form.reset(values)
      if (persistenceEnabled) await contentDraft.confirmed()
      toast.success('Đã cập nhật yêu cầu điều chuyển.')
      router.push(APP_ROUTES.transferDetail(transferId))
    } catch (error) {
      if (persistenceEnabled && describeTransferError(error, '').kind !== 'unknown-result')
        await contentDraft.rejected()
      reportError(error, 'Không thể cập nhật yêu cầu điều chuyển.')
    } finally {
      actionLock.current = false
      setActionPending(false)
    }
  }

  return {
    contentDraft,
    isSaving,
    isConfirmOpen,
    setIsConfirmOpen,
    hasConflict,
    unknownResult,
    unknownTransferId,
    isChecking,
    checkResult,
    reload,
    dismissChange,
    saveDraft: handleSaveDraft,
    submitRequest: handleSubmitRequest,
    update: handleUpdate,
  }
}

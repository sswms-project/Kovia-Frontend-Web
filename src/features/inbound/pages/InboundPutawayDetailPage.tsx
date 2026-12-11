'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import type { Route } from 'next'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { P } from '@/config/permissionCodes'
import { useMeQuery } from '@/features/auth/hooks/use-auth'
import {
  OperationalErrorState,
  OperationalLoadingState,
} from '@/components/operations/OperationalState'
import { useWarehouseLayoutQuery } from '@/features/warehouse/hooks/use-warehouse'
import { logger } from '@/lib/logger'
import { axiosClient } from '@/lib/axios'
import { useAuthStore } from '@/stores/auth.store'
import { useFormDraft } from '@/hooks/use-form-draft'
import { FormDraftNotice } from '@/components/forms/FormDraftNotice'
import { putawayContentSchema } from '../schemas/putaway-content.schema'
import { queryKeys } from '@/lib/query-keys'
import { getApiErrorCode, getApiErrorMessage, isApiErrorResponse } from '@/lib/api-error'
import { APP_ROUTES } from '@/routes/app-routes'
import {
  CancelPutawayDialog,
  PutawayForm,
  PutawayVersionDialog,
  type PutawayEvidenceState,
  type SlotOption,
} from '../components/PutawayDetailPage'
import { PutawayPlanSheet } from '../components/ReceiptDetailPage'
import { Button } from '@/components/ui/button'
import { ReceiptDamageIsolationDialog } from '../components/ReceiptDamageIsolationDialog'
import { useReceiptDamageIsolation } from '../hooks/use-receipt-damage-isolation'
import { AssignWarehouseTaskDialog } from '../components/TaskAssignment'
import { useAssignWarehouseTask } from '../hooks/use-assign-warehouse-task'
import { useWarehouseTaskAssignmentAccess } from '../hooks/use-warehouse-task-assignment-access'
import { usePutawayFormSuggestions } from '../hooks/use-putaway-form-suggestions'
import { usePutawayPlanEditor } from '../hooks/use-putaway-plan-editor'
import {
  useCancelPutawayTaskMutation,
  useGoodsReceiptQuery,
  useInboundAllowedActionsQuery,
  usePutawayHeldSlotsQuery,
  usePutawayMutation,
  useReconcilePutawayCancellationMutation,
  useSavePutawayPlanMutation,
  useUploadPutawayEvidenceMutation,
} from '../hooks/use-inbound'
import {
  cancelPutawayTaskSchema,
  putawaySchema,
  type CancelPutawayTaskFormValues,
  type PutawayFormValues,
} from '../schemas/inbound.schema'
import { getPutawayAllocationState } from '../schemas/putaway-allocation.schema'
import type { GoodsReceiptDetail, PutawayRequest } from '../types/inbound.types'
import { getPutawayExecutionLockReason } from '../utils/putaway-access'
import { getPutawaySlotOptions } from '../utils/putaway-slot-options'
import { getPutawayRemainingInput } from '../utils/putaway-units'
import {
  buildPlannedAllocations,
  buildPlanRequestFromAllocations,
  getPutawayEvidenceError,
  getPutawayHeldRows,
  getPutawayPlanDeviation,
  getPutawayPlanSignature,
  getRequiredScanRows,
  isPutawayDeviationReasonValid,
  type PutawayPlanDeviation,
} from '../utils/putaway-plan'

const EMPTY_ALLOCATION = {
  goodsReceiptItemId: '',
  slotId: '',
  enteredQuantity: 1,
  enteredUnitId: '',
}

const NO_DEVIATION: PutawayPlanDeviation = { offPlanRows: new Set<number>(), requiresReason: false }

function isPutawayFinished(receipt: GoodsReceiptDetail): boolean {
  if (receipt.status === 'Cancelled' || receipt.putAwayTaskExecutionStatus === 'Cancelled')
    return false
  return (
    receipt.putAwayTaskExecutionStatus === 'Completed' ||
    (receipt.status === 'Completed' &&
      receipt.items.every((item) => item.remainingPutAwayQuantity <= 0))
  )
}

interface EvidenceFile {
  readonly id: string
  readonly fileName: string
}

// Điền sẵn theo kế hoạch của quản lý (nếu có); dòng chưa có kế hoạch để trống vị trí.
function buildInitialAllocations(receipt: GoodsReceiptDetail): PutawayFormValues['lines'] {
  const lines = receipt.items
    .filter((item) => item.inboundRequestItemId && item.remainingPutAwayQuantity > 0)
    .flatMap(buildPlannedAllocations)
  return lines.length > 0 ? lines : [EMPTY_ALLOCATION]
}

export default function InboundPutawayDetailPage({ receiptId }: { readonly receiptId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const completionTarget = useRef<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [hasUncertainSubmission, setHasUncertainSubmission] = useState(false)
  const [committedReceiptId, setCommittedReceiptId] = useState<string | null>(null)
  const [evidenceFiles, setEvidenceFiles] = useState<readonly EvidenceFile[]>([])
  const [evidenceError, setEvidenceError] = useState<string | null>(null)
  // Máy chủ là nơi quyết định cuối cùng một lần cất có lấn vào phần đang chừa hay không.
  const [heldSlotNotice, setHeldSlotNotice] = useState<string | null>(null)
  // Người cất báo không quét được mã vị trí: thay bằng chứng quét bằng lý do để quản lý kiểm tra.
  const [scanSkipped, setScanSkipped] = useState(false)
  const pendingRequest = useRef<{ receiptId: string; request: PutawayRequest } | null>(null)
  const submitting = useRef(false)
  const savingPlan = useRef(false)
  const [isSavingPlan, setIsSavingPlan] = useState(false)
  const [lastSavedPlan, setLastSavedPlan] = useState<{
    receiptId: string
    version: string
    signature: string
  } | null>(null)
  const meQuery = useMeQuery()
  const canViewRequest = meQuery.data?.permissions.includes(P.INBOUND_REQUESTS_VIEW) === true
  const openCompletedReceipt = useCallback(
    (receipt: GoodsReceiptDetail) => {
      const target =
        canViewRequest && receipt.inboundRequestId
          ? APP_ROUTES.inboundRequestDetail(receipt.inboundRequestId)
          : APP_ROUTES.goodsReceiptDetail(receipt.id)
      if (completionTarget.current === target) return
      completionTarget.current = target
      router.replace(target as Route)
    },
    [canViewRequest, router]
  )
  const receiptQuery = useGoodsReceiptQuery(receiptId)
  const allowedActionsQuery = useInboundAllowedActionsQuery(receiptId)
  const damageIsolation = useReceiptDamageIsolation(
    receiptQuery.data,
    allowedActionsQuery.data?.allowedActions.includes('IsolateDamage') === true
  )
  const heldSlotsQuery = usePutawayHeldSlotsQuery(receiptId)
  const { currentUserId, canAssign } = useWarehouseTaskAssignmentAccess()
  const assignment = useAssignWarehouseTask()
  const savePlanMutation = useSavePutawayPlanMutation()
  const planEditor = usePutawayPlanEditor(receiptQuery.data)
  const layoutQuery = useWarehouseLayoutQuery(
    receiptQuery.data?.warehouseId ?? '',
    Boolean(receiptQuery.data?.warehouseId)
  )
  const mutation = usePutawayMutation(setCommittedReceiptId)
  const uploadEvidenceMutation = useUploadPutawayEvidenceMutation()
  const cancelMutation = useCancelPutawayTaskMutation()
  const reconcileMutation = useReconcilePutawayCancellationMutation()
  const [editingSnapshot, setEditingSnapshot] = useState<GoodsReceiptDetail | null>(null)
  if (receiptQuery.data?.version && editingSnapshot?.id !== receiptId)
    setEditingSnapshot(receiptQuery.data)
  const editingReceipt = editingSnapshot?.id === receiptId ? editingSnapshot : receiptQuery.data
  const form = useForm<PutawayFormValues>({
    resolver: zodResolver(putawaySchema),
    mode: 'onChange',
    defaultValues: { lines: [EMPTY_ALLOCATION] },
    // Keep allocations and their version together; refetch must not reset dirty tracking.
    values: editingReceipt
      ? {
          lines: buildInitialAllocations(editingReceipt),
          overrideReason: '',
          overrideReasonCode: '',
        }
      : undefined,
    resetOptions: { keepDirtyValues: true },
  })
  const fieldArray = useFieldArray({ control: form.control, name: 'lines' })
  const { isDirty } = form.formState
  const draftUser = useAuthStore((state) => state.user)
  const persistenceEnabled =
    !!draftUser &&
    !!receiptQuery.data &&
    !!allowedActionsQuery.data?.allowedActions.some(
      (action) => action === 'PutAway' || action === 'PlanPutAway'
    )
  const contentDraft = useFormDraft({
    form,
    scope: JSON.stringify([
      axiosClient.defaults.baseURL,
      draftUser?.tenantId,
      draftUser?.id,
      'inbound-putaway',
      receiptId,
    ]),
    version: editingSnapshot?.version ?? receiptQuery.data?.version ?? '',
    enabled: persistenceEnabled,
    parse: (value) => putawayContentSchema.parse(value),
  })
  // A clean form can follow server updates; dirty input keeps its original version until reviewed.
  if (
    receiptQuery.data?.version &&
    !receiptQuery.isError &&
    !receiptQuery.isFetching &&
    editingSnapshot?.id === receiptId &&
    editingSnapshot.version !== receiptQuery.data.version &&
    !isDirty &&
    evidenceFiles.length === 0 &&
    !scanSkipped &&
    heldSlotNotice === null &&
    (!persistenceEnabled || contentDraft.phase === 'ready') &&
    !hasUncertainSubmission &&
    !mutation.isPending &&
    !savePlanMutation.isPending &&
    !isSavingPlan
  )
    setEditingSnapshot(receiptQuery.data)
  const staleContent =
    persistenceEnabled &&
    !!editingSnapshot &&
    editingSnapshot.version !== receiptQuery.data?.version
  const journaledCommand = useRef<string | null>(null)
  const cancelForm = useForm<CancelPutawayTaskFormValues>({
    resolver: zodResolver(cancelPutawayTaskSchema),
    defaultValues: { reason: '', hasUnrecordedPhysicalMovement: false },
  })
  const slots: SlotOption[] = getPutawaySlotOptions(
    layoutQuery.data ?? [],
    receiptQuery.data?.receivingSlotId
  )
  const suggestion = usePutawayFormSuggestions({
    autoFill:
      (!persistenceEnabled || (contentDraft.phase === 'ready' && !staleContent)) &&
      allowedActionsQuery.data?.allowedActions.includes('PlanPutAway') === true &&
      !layoutQuery.isFetching &&
      !layoutQuery.isError &&
      receiptQuery.data?.status === 'Approved',
    receipt: receiptQuery.data,
    form,
    append: fieldArray.append,
    slots,
  })
  const watchedLines = useWatch({ control: form.control, name: 'lines' })
  const allocationState = getPutawayAllocationState(
    watchedLines,
    receiptQuery.data?.items ?? [],
    slots
  )
  const planItems = buildPlanRequestFromAllocations(
    watchedLines,
    allocationState.rows.map((row) => row.baseQuantity),
    receiptQuery.data?.items ?? [],
    receiptQuery.data?.version ?? ''
  ).items
  const savedPlanSignature =
    lastSavedPlan?.receiptId === receiptId && lastSavedPlan.version === receiptQuery.data?.version
      ? lastSavedPlan.signature
      : getPutawayPlanSignature(
          (receiptQuery.data?.items ?? [])
            .filter((item) => item.inboundRequestItemId && item.remainingPutAwayQuantity > 0)
            .map((item) => ({ goodsReceiptItemId: item.id, slots: item.putAwayPlan }))
        )
  const hasPlanChanges = getPutawayPlanSignature(planItems) !== savedPlanSignature
  const planDeviation = receiptQuery.data
    ? getPutawayPlanDeviation(
        watchedLines,
        allocationState.rows.map((row) => row.baseQuantity),
        receiptQuery.data.items
      )
    : NO_DEVIATION
  const heldRows = getPutawayHeldRows(
    watchedLines,
    receiptQuery.data?.items ?? [],
    heldSlotsQuery.data
  )
  const scanRows = getRequiredScanRows(watchedLines, receiptQuery.data?.items ?? [])
  const scanReasonNeeded = scanSkipped && scanRows.missing.length > 0
  const requiresReason =
    planDeviation.requiresReason ||
    heldRows.requiresReason ||
    heldSlotNotice !== null ||
    scanReasonNeeded

  useEffect(() => {
    const receipt = receiptQuery.data
    if (
      !receipt ||
      receipt.id !== receiptId ||
      receiptQuery.isError ||
      receiptQuery.isFetching ||
      meQuery.isLoading ||
      mutation.isPending ||
      hasUncertainSubmission ||
      submitting.current ||
      pendingRequest.current
    )
      return
    if (isPutawayFinished(receipt)) openCompletedReceipt(receipt)
  }, [
    receiptQuery.data,
    receiptQuery.isError,
    receiptQuery.isFetching,
    receiptId,
    meQuery.isLoading,
    mutation.isPending,
    hasUncertainSubmission,
    openCompletedReceipt,
  ])

  useEffect(() => {
    if (!hasUncertainSubmission && !mutation.isPending) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [hasUncertainSubmission, mutation.isPending])

  async function submit(values: PutawayFormValues) {
    if (submitting.current) return
    const receipt = receiptQuery.data
    if (!receipt) return
    if (!pendingRequest.current && staleContent) {
      toast.error('Chọn “Đối chiếu bản mới” trước khi cất hàng.')
      return
    }
    if (!pendingRequest.current) {
      const allocation = getPutawayAllocationState(values.lines, receipt.items, slots)
      if (!allocation.canSubmit) {
        toast.error('Phân bổ chưa hợp lệ. Vui lòng kiểm tra lỗi tại từng dòng.')
        return
      }
      const deviation = getPutawayPlanDeviation(
        values.lines,
        allocation.rows.map((row) => row.baseQuantity),
        receipt.items
      )
      const reason = (values.overrideReason ?? '').trim()
      const reasonCode = values.overrideReasonCode || undefined
      const missingScans = getRequiredScanRows(values.lines, receipt.items).missing.length
      if (missingScans > 0 && !scanSkipped) {
        toast.error(`Còn ${missingScans} vị trí được giao chưa quét mã.`)
        return
      }
      const needsReason =
        missingScans > 0 ||
        deviation.requiresReason ||
        getPutawayHeldRows(values.lines, receipt.items, heldSlotsQuery.data).requiresReason ||
        heldSlotNotice !== null
      if (needsReason && !isPutawayDeviationReasonValid(reasonCode, reason)) {
        toast.error(
          'Vui lòng chọn nhóm lý do hoặc mô tả lý do khi cất khác vị trí được khuyến nghị.'
        )
        return
      }
      pendingRequest.current = {
        receiptId,
        request: {
          lines: values.lines.map(
            ({
              goodsReceiptItemId,
              slotId,
              enteredQuantity,
              enteredUnitId,
              confirmedSlotCode,
            }) => ({
              goodsReceiptItemId,
              slotId,
              enteredQuantity,
              enteredUnitId,
              ...(confirmedSlotCode ? { confirmedSlotCode } : {}),
            })
          ),
          expectedVersion: editingSnapshot?.version ?? receipt.version,
          commandId: crypto.randomUUID(),
          ...(needsReason
            ? {
                overrideReason: reason,
                ...(reasonCode ? { overrideReasonCode: reasonCode } : {}),
                ...(evidenceFiles.length > 0
                  ? { evidenceIds: evidenceFiles.map((file) => file.id) }
                  : {}),
              }
            : {}),
        },
      }
    }
    // A lost response is not a failed write. Retry the exact command before validating new stock.
    submitting.current = true
    const command = pendingRequest.current
    try {
      if (persistenceEnabled && journaledCommand.current !== command.request.commandId) {
        await contentDraft.beforeSubmit('PutAwayGoodsReceipt', command)
        journaledCommand.current = command.request.commandId
      }
      await mutation.mutateAsync(command)
      if (persistenceEnabled) await contentDraft.confirmed()
      pendingRequest.current = null
      setHasUncertainSubmission(false)
      toast.success('Đã ghi nhận cất hàng vào vị trí lưu trữ.')
      const refreshedReceipt =
        queryClient.getQueryData<GoodsReceiptDetail>(
          queryKeys.goodsReceipts.detail(command.receiptId)
        ) ?? (receipt.id === command.receiptId ? receipt : undefined)
      if (refreshedReceipt && isPutawayFinished(refreshedReceipt))
        openCompletedReceipt(refreshedReceipt)
      else router.push(APP_ROUTES.goodsReceiptDetail(command.receiptId) as Route)
    } catch (error) {
      logger.warn(getApiErrorMessage(error))
      const rejected =
        !hasUncertainSubmission &&
        isApiErrorResponse(error) &&
        [400, 401, 403, 404, 409, 422].includes(error.statusCode)
      if (rejected) {
        if (persistenceEnabled) await contentDraft.rejected()
        pendingRequest.current = null
      } else setHasUncertainSubmission(true)
      if (rejected && getApiErrorCode(error) === 'PUTAWAY_HELD_SLOT_REASON_REQUIRED')
        setHeldSlotNotice(error.message)
      const message = rejected
        ? getApiErrorMessage(error, 'Không thể cất hàng. Vui lòng tải lại dữ liệu.')
        : 'Chưa xác định kết quả cất hàng. Không cất lại hàng hoặc rời màn hình. Bấm Gửi lại an toàn để kiểm tra đúng thao tác ban đầu; nếu vẫn lỗi, liên hệ quản lý để đối soát.'
      form.setError('root.server', {
        message,
      })
      toast.error(message)
      void receiptQuery.refetch()
      void layoutQuery.refetch()
    } finally {
      submitting.current = false
    }
  }

  function openAssign(receipt: GoodsReceiptDetail) {
    assignment.open({
      kind: 'PutAway',
      id: receipt.id,
      referenceCode: receipt.receiptCode,
      warehouseId: receipt.warehouseId,
      warehouseName: receipt.warehouseName,
      currentAssigneeId: receipt.putAwayAssignedTo,
      currentAssigneeName: receipt.putAwayAssignedToName,
      currentPriority: receipt.putAwayTaskPriority,
      currentDueAt: receipt.putAwayTaskDueAt,
    })
  }

  // Quản lý chốt vị trí ngay trên màn này: lưu thành kế hoạch, hệ thống báo cho người đang giữ
  // nhiệm vụ; chưa có ai giữ thì mở luôn hộp giao việc.
  async function savePlanAndNotify(receipt: GoodsReceiptDetail) {
    if (savingPlan.current || savePlanMutation.isPending || !hasPlanChanges) return
    if (staleContent) {
      toast.error('Chọn “Đối chiếu bản mới” trước khi lưu vị trí.')
      return
    }
    const lines = form.getValues('lines')
    const allocation = getPutawayAllocationState(lines, receipt.items, slots)
    if (!allocation.canSavePlan) {
      toast.error('Vui lòng sửa các dòng phân bổ chưa hợp lệ trước khi lưu vị trí.')
      return
    }
    const overPlanned = receipt.items.find(
      (item) =>
        (allocation.requestedByItem.get(item.id) ?? 0) >
        Math.round(item.remainingPutAwayQuantity * 100)
    )
    if (overPlanned) {
      toast.error(`${overPlanned.productSKU}: số lượng đang phân bổ vượt phần còn phải cất.`)
      return
    }
    const request = buildPlanRequestFromAllocations(
      lines,
      allocation.rows.map((row) => row.baseQuantity),
      receipt.items,
      receipt.version
    )
    if (request.items.every((item) => item.slots.length === 0)) {
      toast.error('Hãy chọn vị trí cho ít nhất một sản phẩm trước khi lưu.')
      return
    }
    savingPlan.current = true
    setIsSavingPlan(true)
    try {
      if (persistenceEnabled)
        await contentDraft.beforeSubmit('SavePutAwayPlan', { receiptId, request })
      await savePlanMutation.mutateAsync({ receiptId, request })
      if (persistenceEnabled) {
        await contentDraft.confirmed()
        contentDraft.retry()
      }
      const savedReceipt = queryClient.getQueryData<GoodsReceiptDetail>(
        queryKeys.goodsReceipts.detail(receiptId)
      )
      form.reset(
        savedReceipt && savedReceipt.version !== receipt.version
          ? {
              lines: buildInitialAllocations(savedReceipt),
              overrideReason: '',
              overrideReasonCode: '',
            }
          : form.getValues(),
        { keepDirtyValues: false, keepDirty: false }
      )
      setLastSavedPlan({
        receiptId,
        version: receipt.version,
        signature: getPutawayPlanSignature(request.items),
      })
      if (receipt.putAwayAssignedToName) {
        toast.success(`Đã lưu vị trí cất và báo cho ${receipt.putAwayAssignedToName}.`)
      } else {
        toast.success('Đã lưu vị trí cất. Hãy chọn nhân viên thực hiện.')
        if (canAssign) openAssign(receipt)
      }
    } catch (error) {
      if (
        persistenceEnabled &&
        isApiErrorResponse(error) &&
        [400, 403, 404, 409, 422, 429].includes(error.statusCode)
      )
        await contentDraft.rejected()
      toast.error(
        getApiErrorMessage(
          error,
          'Không thể lưu vị trí cất. Dữ liệu có thể đã thay đổi, vui lòng tải lại.'
        )
      )
    } finally {
      savingPlan.current = false
      setIsSavingPlan(false)
    }
  }

  async function addEvidence(file: File) {
    const receipt = receiptQuery.data
    if (!receipt) return
    const message = getPutawayEvidenceError(file, evidenceFiles.length)
    setEvidenceError(message)
    if (message) return
    try {
      const response = await uploadEvidenceMutation.mutateAsync({
        warehouseId: receipt.warehouseId,
        file,
      })
      setEvidenceFiles((files) => [
        ...files,
        { id: response.data.id, fileName: response.data.fileName },
      ])
    } catch (error) {
      setEvidenceError(getApiErrorMessage(error, 'Không thể tải ảnh lên. Vui lòng thử lại.'))
    }
  }

  // Dòng mới thuộc sẵn sản phẩm và nhận phần chưa phân bổ, để người dùng chỉ còn chọn vị trí.
  function addAllocation(receipt: GoodsReceiptDetail, itemId?: string) {
    const item = receipt.items.find((candidate) => candidate.id === itemId)
    if (!item) {
      fieldArray.append(EMPTY_ALLOCATION)
      return
    }
    const assigned =
      getPutawayAllocationState(form.getValues('lines'), receipt.items, slots).assignedByItem.get(
        item.id
      ) ?? 0
    const unassigned = Math.max(0, Math.round(item.remainingPutAwayQuantity * 100) - assigned) / 100
    fieldArray.append({
      goodsReceiptItemId: item.id,
      slotId: '',
      ...((unassigned > 0 ? getPutawayRemainingInput(item, unassigned) : null) ?? {
        enteredQuantity: 1,
        enteredUnitId: item.enteredUnitId || item.baseUnitId,
      }),
    })
  }

  function applyPlan(receipt: GoodsReceiptDetail) {
    fieldArray.replace(buildInitialAllocations(receipt))
    form.setValue('overrideReason', '')
    form.setValue('overrideReasonCode', '')
    setHeldSlotNotice(null)
    setScanSkipped(false)
    setEvidenceFiles([])
    setEvidenceError(null)
  }

  async function reloadPutawayVersion() {
    if (
      hasUncertainSubmission ||
      pendingRequest.current ||
      mutation.isPending ||
      savePlanMutation.isPending ||
      isSavingPlan ||
      contentDraft.phase !== 'ready'
    )
      return false
    try {
      const result = await receiptQuery.refetch({ throwOnError: true })
      if (!result.data) return false
      await contentDraft.discard()
      form.reset(
        { lines: buildInitialAllocations(result.data), overrideReason: '', overrideReasonCode: '' },
        { keepDirtyValues: false, keepDirty: false }
      )
      setEditingSnapshot(result.data)
      setHeldSlotNotice(null)
      setScanSkipped(false)
      setEvidenceFiles([])
      setEvidenceError(null)
      return true
    } catch (error) {
      logger.error(error)
      toast.error(
        getApiErrorMessage(error, 'Chưa mở được bản mới. Nội dung đang nhập được giữ lại.')
      )
      return false
    }
  }

  async function cancelPutaway(values: CancelPutawayTaskFormValues) {
    const receipt = receiptQuery.data
    if (!receipt?.version) {
      toast.error('Nhiệm vụ chưa có phiên bản. Vui lòng tải lại dữ liệu.')
      return
    }
    try {
      if (receipt.putAwayTaskRequiresReconciliation) {
        await reconcileMutation.mutateAsync({
          receiptId,
          request: { note: values.reason.trim(), expectedVersion: receipt.version },
        })
        toast.success('Đã hoàn tất đối soát và đóng phần cất hàng còn lại.')
      } else {
        await cancelMutation.mutateAsync({
          receiptId,
          request: {
            reason: values.reason.trim(),
            expectedVersion: receipt.version,
            commandId: crypto.randomUUID(),
            hasUnrecordedPhysicalMovement: values.hasUnrecordedPhysicalMovement,
          },
        })
        toast.success(
          values.hasUnrecordedPhysicalMovement
            ? 'Nhiệm vụ đã tạm dừng để đối soát hàng đã di chuyển vật lý.'
            : 'Đã hủy phần cất hàng còn lại. Phần đã cất được giữ nguyên.'
        )
      }
      setCancelOpen(false)
      cancelForm.reset()
      if (!values.hasUnrecordedPhysicalMovement || receipt.putAwayTaskRequiresReconciliation)
        router.push(APP_ROUTES.inboundPutaway as Route)
    } catch (error) {
      logger.error(error)
      toast.error('Không thể cập nhật nhiệm vụ. Dữ liệu có thể đã thay đổi, vui lòng tải lại.')
    }
  }

  if (mutation.isPending || committedReceiptId === receiptId)
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <p role="status" className="text-primary text-sm font-medium">
          {committedReceiptId === receiptId
            ? 'Đã ghi nhận cất hàng. Đang mở trang chi tiết…'
            : 'Đang xác nhận cất hàng. Vui lòng không cất lại hoặc rời màn hình…'}
        </p>
        <OperationalLoadingState rows={3} />
      </div>
    )
  if (
    !hasUncertainSubmission &&
    !receiptQuery.isError &&
    receiptQuery.data?.id === receiptId &&
    isPutawayFinished(receiptQuery.data)
  )
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <p role="status" className="text-primary text-sm font-medium">
          Đã hoàn tất cất hàng. Đang mở trang chi tiết…
        </p>
        <OperationalLoadingState rows={3} />
      </div>
    )
  if (receiptQuery.isLoading || layoutQuery.isLoading) return <OperationalLoadingState rows={8} />
  if (receiptQuery.isError || layoutQuery.isError || !receiptQuery.data)
    return (
      <OperationalErrorState
        title="Không thể chuẩn bị dữ liệu cất hàng"
        onRetry={() => {
          void receiptQuery.refetch()
          void layoutQuery.refetch()
        }}
      />
    )
  const receipt = receiptQuery.data
  const evidence: PutawayEvidenceState = {
    items: evidenceFiles,
    isUploading: uploadEvidenceMutation.isPending,
    error: evidenceError,
    onAdd: (file) => void addEvidence(file),
    onRemove: (id) => setEvidenceFiles((files) => files.filter((file) => file.id !== id)),
  }
  const canPlan = allowedActionsQuery.data?.allowedActions.includes('PlanPutAway') ?? false
  // Chỉ người được giao mới ghi nhận cất hàng; quản lý xem màn này để chốt vị trí cho họ.
  // Giao việc và lưu vị trí là hai quyền riêng: có một trong hai là đủ để vào chế độ quản lý.
  const isPlanning = (canPlan || canAssign) && receipt.putAwayAssignedTo !== currentUserId
  const lockedReason = getPutawayExecutionLockReason({
    assignedTo: receipt.putAwayAssignedTo,
    assignedToName: receipt.putAwayAssignedToName,
    currentUserId,
    isPlanning,
  })
  const canCancel =
    (meQuery.data?.permissions.includes(P.GOODS_RECEIPTS_APPROVE) ?? false) &&
    receipt.items.some((item) => item.remainingPutAwayQuantity > 0) &&
    !['Completed', 'Cancelled'].includes(receipt.putAwayTaskExecutionStatus)
  return (
    <>
      {persistenceEnabled && <FormDraftNotice draft={contentDraft} />}
      {staleContent && (
        <PutawayVersionDialog
          disabled={
            hasUncertainSubmission ||
            mutation.isPending ||
            savePlanMutation.isPending ||
            isSavingPlan ||
            contentDraft.phase !== 'ready'
          }
          onReload={reloadPutawayVersion}
        />
      )}
      {allowedActionsQuery.data?.allowedActions.includes('IsolateDamage') && (
        <div className="shrink-0 py-3">
          <Button variant="outline" onClick={damageIsolation.open}>
            Xác nhận cách biệt hàng hỏng đã nhập
          </Button>
        </div>
      )}
      <ReceiptDamageIsolationDialog state={damageIsolation} />
      <fieldset
        className="flex min-h-0 min-w-0 flex-1 flex-col border-0 p-0"
        disabled={
          persistenceEnabled &&
          !hasUncertainSubmission &&
          (contentDraft.phase !== 'ready' || staleContent)
        }
      >
        <PutawayForm
          receipt={receipt}
          form={form}
          fields={fieldArray.fields}
          slots={slots}
          isPending={mutation.isPending || cancelMutation.isPending || reconcileMutation.isPending}
          hasUncertainSubmission={hasUncertainSubmission}
          planDeviation={{ offPlanRows: planDeviation.offPlanRows, requiresReason }}
          heldWarnings={heldRows.warnings}
          deviationTitle={
            planDeviation.requiresReason
              ? undefined
              : heldSlotNotice !== null || heldRows.requiresReason
                ? (heldSlotNotice ?? 'Bạn đang cất vào vị trí đang chừa cho hàng sắp về')
                : `Chưa quét mã cho ${scanRows.missing.length} vị trí được giao — chọn lý do để quản lý kiểm tra`
          }
          scan={
            isPlanning || scanRows.required.length === 0
              ? undefined
              : {
                  requiredCount: scanRows.required.length,
                  confirmedCount: scanRows.required.length - scanRows.missing.length,
                  skipRequested: scanSkipped,
                  onSkip: () => setScanSkipped(true),
                }
          }
          evidence={evidence}
          suggestion={suggestion}
          canPlan={canPlan}
          lockedReason={lockedReason}
          planning={
            isPlanning
              ? {
                  assigneeName: receipt.putAwayAssignedToName,
                  isSaving: isSavingPlan || savePlanMutation.isPending,
                  hasChanges: hasPlanChanges,
                  hasSavedPlan: Boolean(
                    receipt.putAwayPlanUpdatedAt ||
                    receipt.items.some((item) => item.putAwayPlan.length > 0) ||
                    lastSavedPlan?.receiptId === receiptId
                  ),
                  canSavePlan: canPlan,
                  canAssign,
                  onSavePlan: () => void savePlanAndNotify(receipt),
                  onAssign: () => openAssign(receipt),
                }
              : undefined
          }
          onPlan={planEditor.open}
          canCancel={canCancel}
          cancelLabel={
            receipt.putAwayTaskRequiresReconciliation ? 'Hoàn tất đối soát hủy' : 'Hủy phần còn lại'
          }
          onCancel={() => setCancelOpen(true)}
          onApplyPlan={() => applyPlan(receipt)}
          onAdd={(itemId) => addAllocation(receipt, itemId)}
          onRemove={fieldArray.remove}
          onSubmit={() =>
            hasUncertainSubmission
              ? void submit(form.getValues())
              : void form.handleSubmit(submit)()
          }
        />
      </fieldset>
      <PutawayPlanSheet
        recovery={planEditor.recovery}
        open={planEditor.isOpen}
        receiptCode={receipt.receiptCode}
        items={planEditor.plannableItems}
        slots={planEditor.slots}
        drafts={planEditor.drafts}
        validation={planEditor.validation}
        suggestions={planEditor.suggestions}
        heldSlots={planEditor.heldSlots}
        isLoadingSlots={planEditor.isLoadingSlots}
        isSlotsError={planEditor.isSlotsError}
        isSuggesting={planEditor.isSuggesting}
        isSaving={planEditor.isSaving}
        onOpenChange={(open) => !open && planEditor.close()}
        onRetrySlots={planEditor.retrySlots}
        onAddLine={planEditor.addLine}
        onChangeLine={planEditor.updateLine}
        onRemoveLine={planEditor.removeLine}
        onFillRemaining={planEditor.fillRemaining}
        onSuggest={() => void planEditor.suggest()}
        onApplySuggestion={planEditor.applySuggestion}
        onApplyBestSuggestions={planEditor.applyBestSuggestions}
        onSave={() => void planEditor.save()}
      />
      <AssignWarehouseTaskDialog
        target={assignment.target}
        form={assignment.form}
        staff={assignment.staff}
        isLoadingStaff={assignment.isLoadingStaff}
        isErrorStaff={assignment.isErrorStaff}
        isFetchingStaff={assignment.isFetchingStaff}
        onRetryStaff={assignment.onRetryStaff}
        isPending={assignment.isPending}
        onOpenChange={(open) => !open && assignment.close()}
        onSubmit={assignment.onSubmit}
      />
      <CancelPutawayDialog
        open={cancelOpen}
        isPending={cancelMutation.isPending || reconcileMutation.isPending}
        form={cancelForm}
        mode={receipt.putAwayTaskRequiresReconciliation ? 'reconcile' : 'cancel'}
        onOpenChange={setCancelOpen}
        onSubmit={() => void cancelForm.handleSubmit(cancelPutaway)()}
      />
    </>
  )
}

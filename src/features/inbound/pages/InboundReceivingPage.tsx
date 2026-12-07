'use client'

import { useInboundWarehouseFilter } from '@/features/inbound/hooks/use-inbound-warehouse-filter'

import { OrderType } from '@/types/api'
import { Button } from '@/components/ui/button'

import { ExcelExportButton } from '@/components/operations/ExcelExportButton'
import { useListExport } from '@/features/list-export/hooks/use-list-export'
import { getRemainingReceiptQuantity } from '../utils/receipt-units'

import { zodResolver } from '@hookform/resolvers/zod'
import type { Route } from 'next'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { useCodeSuggestion } from '@/hooks/use-code-suggestion'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { P } from '@/config/permissionCodes'
import { useMeQuery } from '@/features/auth/hooks/use-auth'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import {
  formatApiError,
  getApiErrorCode,
  getApiErrorMessage,
  isApiErrorResponse,
} from '@/lib/api-error'
import { logger } from '@/lib/logger'
import { axiosClient } from '@/lib/axios'
import { useAuthStore } from '@/stores/auth.store'
import { useFormDraft } from '@/hooks/use-form-draft'
import {
  receivingContentSchema,
  documentReviewContentSchema,
} from '../schemas/receiving-content.schema'
import { APP_ROUTES } from '@/routes/app-routes'
import { UnsavedChangesDialog } from '@/components/operations/UnsavedChangesDialog'
import {
  InboundPageHeader,
  InboundWarehouseFilter,
  InboundMasterDetail,
  InboundStageGoodsPreview,
} from '../components/InboundWorkspace'
import { useInboundGoodsSelection } from '../hooks/use-inbound-goods-selection'
import { receivingStageGoodsRows } from '../utils/inbound-goods-preview'
import {
  InboundDocumentImportDialog,
  ReceiveGoodsDialog,
  ReceivingTaskDirectory,
  ReceivingTaskStatsCards,
  type ReceivingAssignmentFilter,
} from '../components/ReceivingPage'
import { AssignWarehouseTaskDialog } from '../components/TaskAssignment'
import { useAssignWarehouseTask } from '../hooks/use-assign-warehouse-task'
import { useReceivingLocationSelection } from '../hooks/use-receiving-location-selection'
import { ReceivingLocationPicker } from '../components/ReceivingLocationPicker'
import { RefusalEvidencePanel } from '../components/RefusalEvidencePanel'
import { useRefusalEvidence } from '../hooks/use-refusal-evidence'
import type { CreateReceiptInput } from '../types/receipt-commands.types'
import { useWarehouseTaskAssignmentAccess } from '../hooks/use-warehouse-task-assignment-access'
import {
  useCreateDraftFromDocumentMutation,
  useCreateGoodsReceiptMutation,
  useNextGoodsReceiptCodeQuery,
  useInboundDocumentImportQuery,
  useReceivingTasksQuery,
  useReviewInboundDocumentImportMutation,
  useStartInboundDocumentImportMutation,
  useSubmitGoodsReceiptMutation,
} from '../hooks/use-inbound'
import {
  emptyInboundDocumentHeader,
  inboundDocumentFileSchema,
  inboundDocumentReviewSchema,
  type InboundDocumentReviewFormValues,
} from '../schemas/inbound-document-import.schema'
import { goodsReceiptSchema, type GoodsReceiptFormValues } from '../schemas/inbound.schema'
import type { ReceivingTask } from '../types/inbound.types'
import { inboundService } from '../services/inbound.service'
import { startImportErrorMessage } from '../utils/document-import-error'
import {
  toOperationalDateTimeEnd,
  toOperationalDateTimeStart,
} from '@/features/inbound-request/utils/inbound-request-format'

export default function InboundReceivingPage() {
  const meQuery = useMeQuery()
  const warehouseFilter = useInboundWarehouseFilter(meQuery)
  const router = useRouter()
  const searchParams = useSearchParams()
  const { currentUserId, canAssign } = useWarehouseTaskAssignmentAccess()
  const [searchText, setSearchText] = useState(() => searchParams.get('search') ?? '')
  const [createdFrom, setCreatedFrom] = useState('')
  const [createdTo, setCreatedTo] = useState('')
  const [sortDirection, setSortDirection] = useState(OrderType.Descending)
  const [assignmentFilter, setAssignmentFilter] = useState<ReceivingAssignmentFilter>('all')
  const assignment = useAssignWarehouseTask()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [selectedTask, setSelectedTask] = useState<ReceivingTask | null>(null)
  const saveInProgress = useRef(false)
  const [isSaving, setIsSaving] = useState(false)
  const [importTask, setImportTask] = useState<ReceivingTask | null>(null)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importId, setImportId] = useState('')
  const [draftReceiptId, setDraftReceiptId] = useState<string | null>(null)
  const [isDiscardImportOpen, setIsDiscardImportOpen] = useState(false)
  const initializedImportIdRef = useRef('')
  const codeInstanceId = useId()
  const [codeSession, setCodeSession] = useState(0)
  const codeSessionKey = `${codeInstanceId}:${codeSession}`
  const refusal = useRefusalEvidence(
    selectedTask?.warehouseId,
    `${codeSessionKey}:${currentUserId}`
  )
  const debouncedSearchText = useDebouncedValue(searchText, 350)
  const [warehouseContext, setWarehouseContext] = useState(warehouseFilter.contextKey)
  if (warehouseContext !== warehouseFilter.contextKey) {
    setWarehouseContext(warehouseFilter.contextKey)
    setPage(1)
  }
  const exportFilters = {
    ...(warehouseFilter.warehouseId ? { warehouseId: warehouseFilter.warehouseId } : {}),
    sortDirection,
    pageNumber: page,
    pageSize,
    ...(debouncedSearchText ? { searchTerm: debouncedSearchText } : {}),
    ...(createdFrom ? { createdFrom: toOperationalDateTimeStart(createdFrom) } : {}),
    ...(createdTo ? { createdTo: toOperationalDateTimeEnd(createdTo) } : {}),
    ...(canAssign && assignmentFilter === 'unassigned' ? { unassigned: true } : {}),
  }
  const query = useReceivingTasksQuery(
    exportFilters,
    warehouseFilter.ready,
    warehouseFilter.scopeKey
  )
  const listData = warehouseFilter.ready && !query.isError ? query.data : undefined
  function retryList() {
    if (warehouseFilter.ready) void query.refetch()
    else warehouseFilter.onRetry()
  }
  const preview = useInboundGoodsSelection(
    'receiving',
    JSON.stringify([warehouseFilter.contextKey, exportFilters, searchText]),
    (listData?.items ?? []).map((item) => item.inboundRequestId),
    !query.isError &&
      warehouseFilter.ready &&
      !query.isPlaceholderData &&
      searchText.trim() === debouncedSearchText.trim()
  )
  const previewItem = preview.id
    ? listData?.items.find((item) => item.inboundRequestId === preview.id)
    : undefined

  const createMutation = useCreateGoodsReceiptMutation(true)
  const submitMutation = useSubmitGoodsReceiptMutation()
  const importQuery = useInboundDocumentImportQuery(importId)
  const startImportMutation = useStartInboundDocumentImportMutation()
  const reviewImportMutation = useReviewInboundDocumentImportMutation()
  const createDraftMutation = useCreateDraftFromDocumentMutation()
  const form = useForm<GoodsReceiptFormValues>({
    resolver: zodResolver(goodsReceiptSchema),
    defaultValues: { inboundRequestId: '', receiptCode: '', lines: [] },
  })
  const nextCodeQuery = useNextGoodsReceiptCodeQuery(Boolean(selectedTask), codeSessionKey)
  const localReceivingSlotId = useWatch({ control: form.control, name: 'localReceivingSlotId' })
  const receivingLocation = useReceivingLocationSelection(
    selectedTask?.warehouseId,
    codeSessionKey,
    !!selectedTask,
    false,
    undefined,
    localReceivingSlotId
  )
  const codeSuggestion = useCodeSuggestion({
    active: Boolean(selectedTask),
    sessionKey: codeSessionKey,
    suggestedCode: nextCodeQuery.data,
    isFetching: nextCodeQuery.isFetching,
    isError: nextCodeQuery.isError,
    getCurrentCode: () => form.getValues('receiptCode'),
    applyCode: (code) =>
      form.setValue('receiptCode', code, { shouldValidate: form.formState.isSubmitted }),
  })
  const importForm = useForm<InboundDocumentReviewFormValues>({
    resolver: zodResolver(inboundDocumentReviewSchema),
    defaultValues: {
      header: emptyInboundDocumentHeader,
      inboundRequestId: '',
      acknowledgeWarehouseMismatch: false,
      lines: [],
    },
  })
  const draftUser = useAuthStore((state) => state.user)
  const draftIdentity = [axiosClient.defaults.baseURL, draftUser?.tenantId, draftUser?.id]
  const contentDraft = useFormDraft({
    form,
    scope: JSON.stringify([
      ...draftIdentity,
      'goods-receipt-create',
      selectedTask?.warehouseId,
      selectedTask?.inboundRequestId,
    ]),
    version: selectedTask?.version ?? '',
    enabled:
      !!draftUser &&
      !!selectedTask &&
      !!meQuery.data?.permissions.includes(P.GOODS_RECEIPTS_CREATE),
    parse: (value) => receivingContentSchema.parse(value),
  })
  const reviewDraft = useFormDraft({
    form: importForm,
    scope: JSON.stringify([...draftIdentity, 'document-review', importId]),
    version: JSON.stringify([
      importTask?.version,
      importQuery.data?.reviewedAt,
      importQuery.data?.schemaVersion,
    ]),
    enabled:
      !!draftUser &&
      !!importTask &&
      !!importId &&
      !!importQuery.data?.review &&
      !importQuery.data.goodsReceiptId &&
      ['NeedsReview', 'ReadyForDraft'].includes(importQuery.data.status),
    parse: (value) => documentReviewContentSchema.parse(value),
  })

  useEffect(() => {
    const review = importQuery.data?.review
    if (!review?.inboundRequestId || !importId || initializedImportIdRef.current === importId)
      return

    initializedImportIdRef.current = importId
    const { extraction } = review
    importForm.reset({
      header: {
        documentNumber: extraction.documentNumber?.value ?? '',
        inboundRequestCode: extraction.inboundRequestCode?.value ?? '',
        supplierName: extraction.supplierName?.value ?? '',
        documentDate: extraction.documentDate?.value ?? '',
        supplierDeliveryDate: extraction.supplierDeliveryDate?.value ?? '',
        warehouseCode: extraction.warehouseCode?.value ?? '',
        warehouseName: extraction.warehouseName?.value ?? '',
      },
      inboundRequestId: review.inboundRequestId,
      acknowledgeWarehouseMismatch: review.warehouseMismatchAcknowledged,
      lines: review.lines.map((line) => ({
        sourceLineNumber: line.sourceLineNumber,
        inboundRequestItemId: line.inboundRequestItemId ?? '',
        confirmedQuantity: line.confirmedQuantity,
        damagedQuantity: line.damagedQuantity,
        exceptionReason: line.exceptionReason ?? '',
        isLotTracked: line.isLotTracked,
        lotNumber: line.lotNumber ?? '',
        manufacturedDate: line.manufacturedDate ?? '',
        expiryDate: line.expiryDate ?? '',
      })),
    })
  }, [importId, importQuery.data?.review, importForm])

  const receiptLines = useWatch({ control: form.control, name: 'lines' })
  function openReceive(task: ReceivingTask) {
    if (task.activeGoodsReceiptId) {
      router.push(APP_ROUTES.goodsReceiptDetail(task.activeGoodsReceiptId) as Route)
      return
    }
    setSelectedTask(task)
    codeSuggestion.resetSession()
    setCodeSession((value) => value + 1)
    form.reset({
      inboundRequestId: task.inboundRequestId,
      receiptCode: '',
      lines: task.lines
        .filter((line) => line.remainingQuantity > 0)
        .map((line) => ({
          inboundRequestItemId: line.inboundRequestItemId,
          enteredUnitId: getRemainingReceiptQuantity(line, line.enteredUnitId).unitId,
          receivedQty: 0,
          damagedQty: 0,
          exceptionReason: '',
          isLotTracked: line.isLotTracked,
          lotNumber: '',
          manufacturedDate: '',
          expiryDate: '',
        })),
    })
  }

  function resetImport() {
    setImportTask(null)
    setImportFile(null)
    setImportId('')
    initializedImportIdRef.current = ''
    setDraftReceiptId(null)
    importForm.reset({
      header: emptyInboundDocumentHeader,
      inboundRequestId: '',
      acknowledgeWarehouseMismatch: false,
      lines: [],
    })
    importForm.clearErrors()
  }

  function cancelImport() {
    setImportFile(null)
    setImportId('')
    initializedImportIdRef.current = ''
    setDraftReceiptId(null)
    importForm.reset({
      header: emptyInboundDocumentHeader,
      inboundRequestId: '',
      acknowledgeWarehouseMismatch: false,
      lines: [],
    })
    importForm.clearErrors()
  }

  function retryImport() {
    // An import resumed from a task has no local file to resend; let the user pick it again.
    if (!importFile) {
      cancelImport()
      return
    }
    setImportId('')
    initializedImportIdRef.current = ''
    void analyzeDocument()
  }

  function openDocumentImport(task: ReceivingTask) {
    resetImport()
    setImportTask(task)
    if (task.activeDocumentImportId) setImportId(task.activeDocumentImportId)
  }

  function selectImportFile(file: File | null) {
    setImportFile(file)
    importForm.clearErrors('root')
    if (!file) return

    const result = inboundDocumentFileSchema.safeParse(file)
    if (!result.success) {
      importForm.setError('root', { message: result.error.issues[0]?.message })
    }
  }

  async function analyzeDocument() {
    if (!importTask || !importFile) {
      importForm.setError('root', { message: 'Vui lòng chọn chứng từ cần phân tích.' })
      return
    }

    const result = inboundDocumentFileSchema.safeParse(importFile)
    if (!result.success) {
      importForm.setError('root', { message: result.error.issues[0]?.message })
      return
    }

    try {
      const response = await startImportMutation.mutateAsync({
        file: importFile,
        inboundRequestId: importTask.inboundRequestId,
        warehouseId: importTask.warehouseId,
      })
      setImportId(response.data)
    } catch (error) {
      if (isApiErrorResponse(error)) logger.warn(formatApiError(error))
      else logger.error(error)
      toast.error(startImportErrorMessage(error))
    }
  }

  async function saveDocumentReview(values: InboundDocumentReviewFormValues) {
    if (!importId) return

    try {
      await reviewDraft.beforeSubmit('ReviewInboundDocument')
      const header = {
        documentNumber: values.header.documentNumber.trim(),
        inboundRequestCode: values.header.inboundRequestCode.trim(),
        supplierName: values.header.supplierName.trim(),
        documentDate: values.header.documentDate,
        supplierDeliveryDate: values.header.supplierDeliveryDate,
        warehouseCode: values.header.warehouseCode.trim(),
        warehouseName: values.header.warehouseName.trim(),
      }
      const normalizedValues = {
        header,
        inboundRequestId: values.inboundRequestId,
        acknowledgeWarehouseMismatch: values.acknowledgeWarehouseMismatch,
        lines: values.lines.map((line) => ({
          sourceLineNumber: line.sourceLineNumber,
          inboundRequestItemId: line.inboundRequestItemId,
          confirmedQuantity: line.confirmedQuantity,
          damagedQuantity: line.damagedQuantity,
          exceptionReason: line.exceptionReason.trim(),
          isLotTracked: line.isLotTracked,
          lotNumber: line.isLotTracked ? line.lotNumber.trim() : '',
          manufacturedDate: line.isLotTracked ? line.manufacturedDate : '',
          expiryDate: line.isLotTracked ? line.expiryDate : '',
        })),
      }
      await reviewImportMutation.mutateAsync({
        id: importId,
        inboundRequestId: normalizedValues.inboundRequestId,
        acknowledgeWarehouseMismatch: normalizedValues.acknowledgeWarehouseMismatch,
        header: {
          documentNumber: header.documentNumber || null,
          inboundRequestCode: header.inboundRequestCode || null,
          supplierName: header.supplierName || null,
          documentDate: header.documentDate || null,
          supplierDeliveryDate: header.supplierDeliveryDate || null,
          warehouseCode: header.warehouseCode || null,
          warehouseName: header.warehouseName || null,
        },
        lines: normalizedValues.lines.map((line) => ({
          sourceLineNumber: line.sourceLineNumber,
          inboundRequestItemId: line.inboundRequestItemId,
          confirmedQuantity: line.confirmedQuantity,
          damagedQuantity: line.damagedQuantity,
          exceptionReason: line.exceptionReason || null,
          lotNumber: line.isLotTracked ? line.lotNumber || null : null,
          manufacturedDate: line.isLotTracked ? line.manufacturedDate || null : null,
          expiryDate: line.isLotTracked ? line.expiryDate || null : null,
        })),
      })
      importForm.reset(normalizedValues)
      await reviewDraft.confirmed()
      reviewDraft.retry()
      toast.success('Đã lưu điều chỉnh và kiểm tra lại chứng từ.')
    } catch (error) {
      if (isApiErrorResponse(error) && [400, 403, 404, 409, 422, 429].includes(error.statusCode))
        await reviewDraft.rejected()
      logger.error(error)
      toast.error('Không thể lưu phần đối chiếu. Vui lòng kiểm tra dữ liệu và thử lại.')
    }
  }

  async function createDraftFromDocument() {
    if (!importId) return

    try {
      await reviewDraft.beforeSubmit('CreateReceiptFromDocument')
      const response = await createDraftMutation.mutateAsync(importId)
      await reviewDraft.confirmed()
      setDraftReceiptId(response.data)
      toast.success('Đã tạo phiếu nhận hàng nháp. Mở phiếu để gửi duyệt hoặc xác nhận hàng đến.')
    } catch (error) {
      if (isApiErrorResponse(error) && [400, 403, 404, 409, 422, 429].includes(error.statusCode))
        await reviewDraft.rejected()
      logger.error(error)
      toast.error('Không thể tạo phiếu nhận hàng nháp. Vui lòng kiểm tra lại dữ liệu mới nhất.')
    }
  }

  async function save(values: GoodsReceiptFormValues, shouldSubmit: boolean) {
    if (saveInProgress.current) return
    if (!selectedTask?.version) {
      toast.error(
        'Dữ liệu đã được người dùng khác cập nhật. Vui lòng tải lại trang trước khi tiếp tục.'
      )
      return
    }
    if (
      shouldSubmit &&
      values.lines.some((line) => line.receivedQty > 0) &&
      (!receivingLocation.selected ||
        receivingLocation.query.isError ||
        receivingLocation.query.isFetching)
    ) {
      toast.error('Vui lòng chọn vị trí thực tế nhận hàng trước khi xác nhận.')
      return
    }
    const refusalPayload = shouldSubmit
      ? refusal.payload(values.lines.some((line) => (line.rejectedQty ?? 0) > 0))
      : {}
    if (!refusalPayload) return
    saveInProgress.current = true
    setIsSaving(true)
    try {
      const request: CreateReceiptInput = {
        inboundRequestId: values.inboundRequestId,
        expectedInboundVersion: selectedTask.version,
        receiptCode: values.receiptCode,
        lines: values.lines.map((line) => ({
          inboundRequestItemId: line.inboundRequestItemId,
          receivedQty: line.receivedQty,
          enteredUnitId: line.enteredUnitId,
          damagedQty: line.damagedQty,
          rejectedQty: line.rejectedQty ?? 0,
          exceptionReason: line.exceptionReason.trim() || null,
          lotNumber: line.isLotTracked ? line.lotNumber.trim() || null : null,
          manufacturedDate: line.isLotTracked ? line.manufacturedDate || null : null,
          expiryDate: line.isLotTracked ? line.expiryDate || null : null,
        })),
      }
      await contentDraft.beforeSubmit('CreateGoodsReceipt')
      const response = await createMutation.mutateAsync(request)
      await contentDraft.confirmed()
      if (shouldSubmit) {
        try {
          // Missing version is only a compatibility fallback; current BE returns it from creation.
          const version =
            response.version || (await inboundService.getReceipt(response.data)).data.version
          await contentDraft.beforeSubmit('SubmitGoodsReceipt')
          await submitMutation.mutateAsync({
            receiptId: response.data,
            expectedVersion: version,
            receivingSlotId: values.lines.some((line) => line.receivedQty > 0)
              ? receivingLocation.selected?.id
              : null,
            ...refusalPayload,
          })
          await contentDraft.confirmed()
        } catch (error) {
          if (isApiErrorResponse(error)) logger.warn(formatApiError(error))
          else logger.error(error)
          toast.error(
            'Phiếu nhận hàng đã được lưu nháp nhưng chưa gửi duyệt. Bạn có thể thử lại từ trang chi tiết.'
          )
          setSelectedTask(null)
          form.reset()
          await createMutation.refresh()
          router.push(APP_ROUTES.goodsReceiptDetail(response.data) as Route)
          return
        }
      } else await createMutation.refresh()
      toast.success(
        shouldSubmit
          ? 'Đã tạo và gửi phiếu nhận hàng để duyệt.'
          : 'Đã lưu bản nháp phiếu nhận hàng.'
      )
      setSelectedTask(null)
      form.reset()
    } catch (error) {
      if (isApiErrorResponse(error) && [400, 403, 404, 409, 422, 429].includes(error.statusCode))
        await contentDraft.rejected()
      if (isApiErrorResponse(error)) logger.warn(formatApiError(error))
      else logger.error(error)
      const message = getApiErrorMessage(
        error,
        'Không thể lưu phiếu nhận hàng. Kiểm tra số lượng và thử lại.'
      )
      if (getApiErrorCode(error) === 'GOODS_RECEIPT_CODE_CONFLICT') {
        form.setError('receiptCode', { type: 'server', message }, { shouldFocus: true })
      }
      toast.error(message)
    } finally {
      saveInProgress.current = false
      setIsSaving(false)
    }
  }

  function openAssign(task: ReceivingTask) {
    assignment.open({
      kind: 'Receiving',
      id: task.inboundRequestId,
      referenceCode: task.inboundRequestCode,
      warehouseId: task.warehouseId,
      warehouseName: task.warehouseName,
      currentAssigneeId: task.assignedTo,
      currentAssigneeName: task.assignedToName,
      currentPriority: task.priority,
      currentDueAt: task.dueAt,
    })
  }

  const isPending = isSaving || createMutation.isPending || submitMutation.isPending || refusal.busy
  const listExport = useListExport({
    dataset: 'receiving',
    filters: exportFilters,
    permissions: meQuery.data?.permissions ?? [],
    viewPermission: P.GOODS_RECEIPTS_VIEW,
    totalCount: listData?.totalCount ?? 0,
    isFetching: query.isFetching,
    isError: query.isError,
    blocked: !warehouseFilter.ready || searchText !== debouncedSearchText,
  })
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <InboundPageHeader
        title="Nhập kho"
        canViewRequests={meQuery.data?.permissions.includes(P.INBOUND_REQUESTS_VIEW) ?? false}
        canViewReceipts={meQuery.data?.permissions.includes(P.GOODS_RECEIPTS_VIEW) ?? false}
      />
      <ReceivingTaskStatsCards
        taskStats={listData?.taskStats ?? null}
        isLoading={warehouseFilter.isLoading || query.isFetching}
        isError={warehouseFilter.isError || warehouseFilter.invalid || query.isError}
      />
      <InboundMasterDetail
        title="Hàng hóa còn chờ nhận"
        detailAnchorId={preview.anchorId}
        expanded={preview.expanded}
        onExpandedChange={preview.setExpanded}
        referenceCode={previewItem?.inboundRequestCode}
        detail={
          <InboundStageGoodsPreview
            key={preview.id || 'empty'}
            stage="receiving"
            rows={receivingStageGoodsRows(previewItem?.lines ?? [])}
            selected={Boolean(previewItem)}
            isLoading={warehouseFilter.isLoading || (warehouseFilter.ready && query.isLoading)}
            isError={warehouseFilter.isError || warehouseFilter.invalid || query.isError}
            onRetry={retryList}
          />
        }
      >
        <ReceivingTaskDirectory
          warehouseFilter={<InboundWarehouseFilter filter={warehouseFilter} />}
          previewId={preview.id}
          onPreview={(item, open) => preview.select(item.inboundRequestId, open)}
          previewAction={
            <Button
              type="button"
              variant="outline"
              disabled={!previewItem}
              aria-label={
                previewItem ? `Xem hàng hóa ${previewItem.inboundRequestCode}` : 'Xem hàng hóa'
              }
              onClick={() => preview.select(preview.id, true)}
            >
              Xem hàng hóa
            </Button>
          }
          exportAction={
            listExport.canExport ? <ExcelExportButton {...listExport.buttonProps} /> : undefined
          }
          canViewRequest={meQuery.data?.permissions.includes(P.INBOUND_REQUESTS_VIEW) ?? false}
          items={listData?.items ?? []}
          totalCount={listData?.totalCount ?? 0}
          page={page}
          pageSize={pageSize}
          searchText={searchText}
          createdFrom={createdFrom}
          createdTo={createdTo}
          sortDirection={sortDirection}
          onSortDirectionChange={(value) => {
            setSortDirection(value)
            setPage(1)
          }}
          isLoading={warehouseFilter.isLoading || query.isFetching}
          isFetching={warehouseFilter.isLoading || query.isFetching}
          isError={warehouseFilter.isError || warehouseFilter.invalid || query.isError}
          onSearchChange={(value) => {
            setSearchText(value)
            setPage(1)
          }}
          onCreatedFromChange={(value) => {
            setCreatedFrom(value)
            setPage(1)
          }}
          onCreatedToChange={(value) => {
            setCreatedTo(value)
            setPage(1)
          }}
          onPageChange={setPage}
          onPageSizeChange={(value) => {
            setPageSize(value)
            setPage(1)
          }}
          onReceive={openReceive}
          onImportDocument={openDocumentImport}
          onRetry={retryList}
          currentUserId={currentUserId}
          canAssign={canAssign}
          assignmentFilter={assignmentFilter}
          onAssignmentFilterChange={(value) => {
            setAssignmentFilter(value)
            setPage(1)
          }}
          onAssign={openAssign}
        />
      </InboundMasterDetail>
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
        onUnassign={assignment.onUnassign}
      />
      <ReceiveGoodsDialog
        recovery={contentDraft}
        receivingLocationField={
          <>
            <ReceivingLocationPicker
              state={{
                ...receivingLocation,
                choose: (id) => {
                  receivingLocation.choose(id)
                  form.setValue('localReceivingSlotId', id, { shouldDirty: true })
                },
              }}
              disabled={createMutation.isPending || submitMutation.isPending}
            />
            {receiptLines.some((line) => (line.rejectedQty ?? 0) > 0) && (
              <RefusalEvidencePanel state={refusal} />
            )}
          </>
        }
        isLoadingCode={nextCodeQuery.isFetching}
        isCodeSuggestionError={nextCodeQuery.isError}
        onReceiptCodeChange={codeSuggestion.markEdited}
        task={selectedTask}
        form={form}
        isPending={isPending}
        onOpenChange={(open) => {
          if (!open && !isPending) {
            const close = () => setSelectedTask(null)
            if (contentDraft.phase === 'ready' && form.formState.isDirty)
              void contentDraft
                .keep()
                .then(close)
                .catch((error) => {
                  logger.error(error)
                  toast.error('Chưa lưu được nội dung nhập dở.')
                })
            else close()
          }
        }}
        onSaveDraft={() => void form.handleSubmit((values) => save(values, false))()}
        onSaveAndSubmit={() => void form.handleSubmit((values) => save(values, true))()}
      />
      <InboundDocumentImportDialog
        recovery={reviewDraft}
        task={importTask}
        file={importFile}
        importData={importQuery.data ?? null}
        draftReceiptId={draftReceiptId ?? importQuery.data?.goodsReceiptId ?? null}
        form={importForm}
        isStarting={startImportMutation.isPending}
        isLoadingImport={Boolean(importId) && importQuery.isLoading}
        isSavingReview={reviewImportMutation.isPending}
        isCreatingDraft={createDraftMutation.isPending}
        onFileChange={selectImportFile}
        onAnalyze={() => void analyzeDocument()}
        onSaveReview={() => void importForm.handleSubmit(saveDocumentReview)()}
        onCreateDraft={() => void createDraftFromDocument()}
        onRetryImport={retryImport}
        onCancelImport={cancelImport}
        onManualFallback={() => {
          if (!importTask) return
          const task = importTask
          resetImport()
          openReceive(task)
        }}
        onOpenChange={(open) => {
          if (
            !open &&
            !startImportMutation.isPending &&
            !reviewImportMutation.isPending &&
            !createDraftMutation.isPending
          ) {
            if (importForm.formState.isDirty) {
              setIsDiscardImportOpen(true)
              return
            }
            resetImport()
          }
        }}
      />
      <UnsavedChangesDialog
        open={isDiscardImportOpen}
        onOpenChange={setIsDiscardImportOpen}
        onKeep={
          reviewDraft.phase === 'ready'
            ? () => {
                void reviewDraft
                  .keep()
                  .then(() => {
                    resetImport()
                    setIsDiscardImportOpen(false)
                  })
                  .catch((error) => {
                    logger.error(error)
                    toast.error('Chưa lưu được nội dung rà soát.')
                  })
              }
            : undefined
        }
        onDiscard={() => {
          void reviewDraft
            .discard()
            .then(() => {
              resetImport()
              setIsDiscardImportOpen(false)
            })
            .catch((error) => {
              logger.error(error)
              toast.error('Chưa bỏ được bản lưu. Không thay đổi dữ liệu.')
            })
        }}
      />
    </div>
  )
}

'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo, useReducer, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { axiosClient } from '@/lib/axios'
import { useAuthStore } from '@/stores/auth.store'
import { useFormDraft } from '@/hooks/use-form-draft'
import {
  transferPickContentSchema,
  transferSwitchContentSchema,
  transferEscalateContentSchema,
  transferReturnPickContentSchema,
} from '../schemas/transfer-pick-content.schema'
import { queryKeys } from '@/lib/query-keys'
import { transferService } from '../services/transfer.service'
import { describeTransferError, logTransferError } from '../utils/transfer-errors'
import {
  transferPickEscalateSchema,
  transferPickReturnSchema,
  transferPickSwitchSchema,
  type TransferPickEscalateFormValues,
  type TransferPickReturnFormValues,
  type TransferPickSwitchFormValues,
} from '../schemas/transfer-fulfillment.schema'
import type {
  TransferPickAlternative,
  TransferPickDetail,
  TransferPickSheet,
  TransferPickSheetLine,
  RecordTransferPickRequest,
} from '../types/transfer.types'
import { useScanPreferences } from '../utils/scan-preferences'
import { newCommandId } from '../utils/transfer-command-id'
import {
  INITIAL_PICK_SCAN_STATE,
  getDefaultPickQuantity,
  isNonFefoChoice,
  nextEachUnitQuantity,
  pickScanReducer,
  validatePickQuantity,
} from '../utils/transfer-scan'
import { useTransferActionRunner } from './use-transfer-action-runner'
import {
  useCompleteTransferPickingMutation,
  useEscalateTransferPickMutation,
  useRecordTransferPickMutation,
  useReturnTransferPickMutation,
  useSwitchTransferPickMutation,
  useTransferPickAlternativesQuery,
} from './use-transfer-fulfillment'

const EMPTY_SWITCH: TransferPickSwitchFormValues = {
  toInventoryStockId: '',
  quantity: 1,
  reasonCode: 'InsufficientAtLocation',
  note: '',
}

const EMPTY_ESCALATE: TransferPickEscalateFormValues = { reasonCode: 'NotFound', note: '' }

function outstandingOf(pick: TransferPickDetail) {
  return pick.pickedQuantity - pick.returnedQuantity - pick.dispatchedQuantity
}

/** Toàn bộ trạng thái thao tác của màn lấy hàng: quét mã, đổi vị trí/lô, báo quản lý, trả hàng, xuất đợt. */
export function useTransferPickActions(
  transferId: string,
  shipmentId: string,
  sheet: TransferPickSheet | undefined,
  outboundStagingSlotId?: string,
  canAct = true
) {
  const run = useTransferActionRunner()
  const queryClient = useQueryClient()
  const pickLock = useRef(false)
  const completeLock = useRef(false)
  const completeIntent = useRef<{ key: string; commandId: string } | null>(null)
  const pickIntent = useRef<RecordTransferPickRequest | null>(null)
  const [isAdvancing, setIsAdvancing] = useState(false)
  const [pickUncertain, setPickUncertain] = useState(false)
  const [needsPickRefresh, setNeedsPickRefresh] = useState(false)
  const [scanPreferences] = useScanPreferences()
  const eachUnit = scanPreferences.eachUnit

  const entryForm = useForm<{
    lineId: string | null
    quantity: number | null
    stagingSlotId: string
  }>({
    defaultValues: { lineId: null, quantity: null, stagingSlotId: '' },
  })
  const stagingChoice = useWatch({ control: entryForm.control, name: 'stagingSlotId' })
  const selectedStagingSlotId =
    sheet?.outboundStagingSlotId || stagingChoice || outboundStagingSlotId
  const entryLineId = useWatch({ control: entryForm.control, name: 'lineId' })
  const entryLine = sheet?.lines.find((line) => line.lineId === entryLineId) ?? null
  const setEntryLine = (line: TransferPickSheetLine | null) =>
    entryForm.setValue('lineId', line?.lineId ?? null, { shouldDirty: true })
  const [scan, dispatchScan] = useReducer(pickScanReducer, INITIAL_PICK_SCAN_STATE)
  const quantityOverride = useWatch({ control: entryForm.control, name: 'quantity' })
  const setQuantityOverride = (quantity: number | null) =>
    entryForm.setValue('quantity', Number.isFinite(quantity) ? quantity : null, {
      shouldDirty: true,
    })
  const draftUser = useAuthStore((state) => state.user)
  const persists = !!draftUser
  const journaledPick = useRef<string | null>(null)
  const entryDraft = useFormDraft({
    form: entryForm,
    scope: JSON.stringify([
      axiosClient.defaults.baseURL,
      draftUser?.tenantId,
      draftUser?.id,
      'transfer-pick',
      transferId,
      shipmentId,
    ]),
    version: sheet?.version ?? '',
    enabled: persists && canAct && !!sheet?.version,
    parse: (value) => transferPickContentSchema.parse(value),
  })
  const contentBlocked = persists && entryDraft.phase !== 'ready'
  const [quantityError, setQuantityError] = useState<string | null>(null)
  const [switchLine, setSwitchLine] = useState<TransferPickSheetLine | null>(null)
  const [escalateLine, setEscalateLine] = useState<TransferPickSheetLine | null>(null)
  const [returnLine, setReturnLine] = useState<TransferPickSheetLine | null>(null)
  const [returnScanError, setReturnScanError] = useState<string | null>(null)
  const [isCompleteOpen, setIsCompleteOpen] = useState(false)
  // Một mã cho mỗi lần mở hộp thoại: bấm lại khi mạng chậm gửi cùng mã nên BE không ghi hai lần.
  const commandIds = useRef({ pick: '', switch: '', escalate: '', return: '' })

  const switchForm = useForm<TransferPickSwitchFormValues>({
    resolver: zodResolver(transferPickSwitchSchema),
    defaultValues: EMPTY_SWITCH,
  })
  const escalateForm = useForm<TransferPickEscalateFormValues>({
    resolver: zodResolver(transferPickEscalateSchema),
    defaultValues: EMPTY_ESCALATE,
  })
  const returnForm = useForm<TransferPickReturnFormValues>({
    resolver: zodResolver(transferPickReturnSchema),
    defaultValues: { pickDetailId: '', quantity: 1, scannedSlotCode: '' },
  })
  const [dialogVersion, setDialogVersion] = useState('')
  const dialogScope = [
    axiosClient.defaults.baseURL,
    draftUser?.tenantId,
    draftUser?.id,
    transferId,
    shipmentId,
  ]
  const switchDraft = useFormDraft({
    form: switchForm,
    scope: JSON.stringify([...dialogScope, 'switch', switchLine?.lineId]),
    version: dialogVersion,
    enabled: persists && canAct && !!switchLine && !!dialogVersion,
    parse: (value) => transferSwitchContentSchema.parse(value),
  })
  const escalateDraft = useFormDraft({
    form: escalateForm,
    scope: JSON.stringify([...dialogScope, 'escalate', escalateLine?.lineId]),
    version: dialogVersion,
    enabled: persists && canAct && !!escalateLine && !!dialogVersion,
    parse: (value) => transferEscalateContentSchema.parse(value),
  })
  const returnDraft = useFormDraft({
    form: returnForm,
    scope: JSON.stringify([...dialogScope, 'return', returnLine?.lineId]),
    version: dialogVersion,
    enabled: persists && canAct && !!returnLine && !!dialogVersion,
    parse: (value) => transferReturnPickContentSchema.parse(value),
  })

  async function closeDialog(recovery: typeof switchDraft, dirty: boolean, close: () => void) {
    try {
      if (persists && dirty && recovery.phase === 'ready') await recovery.keep()
      close()
    } catch (error) {
      logTransferError(error)
      toast.error('Chưa lưu được nội dung. Giữ form mở và thử lại.')
    }
  }
  async function sendDialog(
    recovery: typeof switchDraft,
    operation: string,
    request: unknown,
    send: () => Promise<unknown>
  ) {
    if (!canAct) throw new Error('Bạn không còn quyền thực hiện công việc này.')
    if (!sheet?.version || sheet.version !== dialogVersion)
      throw new Error('Phiếu đã thay đổi. Đóng và mở lại form để đối chiếu trước khi gửi.')
    if (persists) await recovery.beforeSubmit(operation, request)
    try {
      const result = await send()
      if (persists) await recovery.confirmed()
      return result
    } catch (error) {
      if (persists && describeTransferError(error, '').kind === 'rejected')
        await recovery.rejected()
      throw error
    }
  }

  const alternativeLine = entryLine ?? switchLine
  const alternativesQuery = useTransferPickAlternativesQuery(
    transferId,
    shipmentId,
    alternativeLine?.lineId ?? null
  )
  const alternatives = useMemo(() => alternativesQuery.data ?? [], [alternativesQuery.data])

  const recordMutation = useRecordTransferPickMutation()
  const switchMutation = useSwitchTransferPickMutation()
  const escalateMutation = useEscalateTransferPickMutation()
  const returnMutation = useReturnTransferPickMutation()
  const completeMutation = useCompleteTransferPickingMutation()

  const suggestion = scan.suggestion
  const maximumQuantity =
    suggestion && entryLine
      ? Math.min(suggestion.suggestedQuantity, entryLine.remainingQuantity)
      : 0
  const quantity =
    quantityOverride ??
    (suggestion && entryLine ? getDefaultPickQuantity(suggestion, entryLine) : 0)

  const watchedSwitchTarget = useWatch({ control: switchForm.control, name: 'toInventoryStockId' })
  const chosenAlternative = alternatives.find(
    (alternative) => alternative.inventoryStockId === watchedSwitchTarget
  )
  const isNonFefo = chosenAlternative ? isNonFefoChoice(chosenAlternative, alternatives) : false

  function openSwitch(line: TransferPickSheetLine, preset?: TransferPickAlternative) {
    if (pickLock.current || pickUncertain || needsPickRefresh || contentBlocked || !canAct) return
    setEntryLine(null)
    const from = line.suggestions[0]
    switchForm.reset({
      ...EMPTY_SWITCH,
      toInventoryStockId: preset?.inventoryStockId ?? '',
      quantity: Math.max(
        0,
        Math.min(line.remainingQuantity, from?.suggestedQuantity ?? line.remainingQuantity)
      ),
      reasonCode: preset ? 'InsufficientAtLocation' : EMPTY_SWITCH.reasonCode,
    })
    commandIds.current.switch = newCommandId()
    setDialogVersion(sheet?.version ?? '')
    setSwitchLine(line)
  }

  return {
    staging: {
      slotId: selectedStagingSlotId ?? '',
      choose: (slotId: string) => {
        if (!canAct || contentBlocked) return
        entryForm.setValue('stagingSlotId', slotId, { shouldDirty: true })
      },
    },
    contentDraft: persists && canAct ? entryDraft : undefined,
    alternativesLoading: alternativesQuery.isLoading,
    entry: {
      line: entryLine,
      scan,
      quantity,
      maximumQuantity,
      quantityError,
      isPending: recordMutation.isPending || isAdvancing,
      uncertain: pickUncertain,
      needsRefresh: needsPickRefresh,
      acceptFresh: () => {
        if (!pickLock.current) {
          setNeedsPickRefresh(false)
          if (!pickUncertain) setEntryLine(null)
        }
      },
      open: (line: TransferPickSheetLine) => {
        if (pickLock.current || pickUncertain || needsPickRefresh || contentBlocked) return
        dispatchScan({ type: 'reset' })
        setQuantityOverride(null)
        setQuantityError(null)
        commandIds.current.pick = newCommandId()
        setEntryLine(line)
      },
      onOpenChange: (open: boolean) => !open && setEntryLine(null),
      eachUnit,
      scanSlot: (code: string) => {
        if (!entryLine || pickLock.current || pickUncertain || contentBlocked) return false
        // Quét từng đơn vị: số lượng bắt đầu từ 0 và tăng 1 sau mỗi lần quét mã hàng.
        setQuantityOverride(eachUnit ? 0 : null)
        setQuantityError(null)
        const action = {
          type: 'scan-slot' as const,
          code,
          suggestions: entryLine.suggestions,
          alternatives,
          line: entryLine,
        }
        const next = pickScanReducer(scan, action)
        dispatchScan(action)
        return !next.error
      },
      scanProduct: (code: string) => {
        if (!entryLine || pickLock.current || pickUncertain || contentBlocked) return false
        const action = { type: 'scan-product' as const, code, line: entryLine }
        const next = pickScanReducer(scan, action)
        if (next.error) {
          dispatchScan(action)
          return false
        }
        if (eachUnit) {
          const nextQuantity = nextEachUnitQuantity(scan.step, quantity, maximumQuantity)
          if (nextQuantity === null) {
            setQuantityError(`Đã đủ ${maximumQuantity} ${entryLine.baseUnitName} tại vị trí này.`)
            return false
          }
          setQuantityOverride(nextQuantity)
          setQuantityError(null)
        }
        dispatchScan(action)
        return true
      },
      changeQuantity: (value: number) => {
        if (pickLock.current || pickUncertain || contentBlocked) return
        setQuantityOverride(value)
        setQuantityError(
          validatePickQuantity(value, maximumQuantity, entryLine?.baseQuantityPrecision ?? 2)
        )
      },
      rescan: () => {
        if (pickLock.current || pickUncertain) return
        dispatchScan({ type: 'reset' })
        setQuantityOverride(null)
        setQuantityError(null)
      },
      useAlternative: (alternative: TransferPickAlternative) => {
        if (pickLock.current || pickUncertain) return
        const line = entryLine
        setEntryLine(null)
        if (line) openSwitch(line, alternative)
      },
      confirm: async () => {
        if (!entryLine || !suggestion || pickLock.current) return
        if (!pickUncertain && (contentBlocked || scan.step !== 'ready')) return
        const problem = validatePickQuantity(
          quantity,
          maximumQuantity,
          entryLine.baseQuantityPrecision ?? 2
        )
        if (problem) return setQuantityError(problem)
        pickLock.current = true
        const request = pickIntent.current ?? {
          commandId: commandIds.current.pick || newCommandId(),
          lineId: entryLine.lineId,
          inventoryStockId: suggestion.inventoryStockId,
          quantity,
          scannedSlotCode: scan.slotCode,
          scannedProductCode: scan.productCode || null,
        }
        pickIntent.current = request
        const wasUncertain = pickUncertain
        let dispatched = false
        const done = await run(
          async () => {
            try {
              if (persists && journaledPick.current !== request.commandId) {
                await entryDraft.beforeSubmit('RecordTransferPick', {
                  transferId,
                  shipmentId,
                  request,
                })
                journaledPick.current = request.commandId
              }
              dispatched = true
              await recordMutation.mutateAsync({ transferId, shipmentId, request })
              if (persists) await entryDraft.confirmed()
            } catch (error) {
              const uncertain =
                wasUncertain || describeTransferError(error, '').kind === 'unknown-result'
              setPickUncertain(uncertain)
              if (persists && dispatched && !uncertain) {
                await entryDraft.rejected()
                journaledPick.current = null
                commandIds.current.pick = newCommandId()
              }
              if (!uncertain) pickIntent.current = null
              throw error
            }
          },
          `Đã ghi nhận lấy ${quantity} ${entryLine.baseUnitName} ${entryLine.sku}.`,
          'Không thể ghi nhận lấy hàng.'
        )
        if (done) {
          setEntryLine(null)
          pickIntent.current = null
          setPickUncertain(false)
          setIsAdvancing(true)
          setNeedsPickRefresh(true)
          try {
            // A focus/manual read may have started before the write committed.
            // Do not advance the scanner using that pre-write request.
            await queryClient.cancelQueries({
              queryKey: queryKeys.transfers.pickSheet(transferId, shipmentId),
              exact: true,
            })
            const fresh = await queryClient.fetchQuery({
              queryKey: queryKeys.transfers.pickSheet(transferId, shipmentId),
              queryFn: () =>
                transferService
                  .getPickSheet(transferId, shipmentId)
                  .then((response) => response.data),
              staleTime: 0,
            })
            const pending = fresh.lines.filter(
              (line) => line.remainingQuantity > 0 && line.status !== 'PendingManager'
            )
            const next =
              fresh.shipmentStatus === 'Picking'
                ? (pending.find((line) => line.lineId === entryLine.lineId) ?? pending[0])
                : undefined
            dispatchScan({ type: 'reset' })
            setQuantityOverride(null)
            setQuantityError(null)
            commandIds.current.pick = newCommandId()
            setNeedsPickRefresh(false)
            setEntryLine(next ?? null)
            if (persists) entryDraft.retry()
          } catch (error) {
            logTransferError(error)
            toast.error(
              'Đã ghi nhận lấy hàng nhưng chưa tải được dòng tiếp theo. Hãy tải lại phiếu.'
            )
          } finally {
            setIsAdvancing(false)
          }
        }
        pickLock.current = false
      },
    },
    switch: {
      recovery: persists && canAct ? switchDraft : undefined,
      line: switchLine,
      form: switchForm,
      alternatives: alternatives.filter(
        (alternative) =>
          alternative.inventoryStockId !== switchLine?.suggestions[0]?.inventoryStockId
      ),
      isNonFefo,
      isPending: switchMutation.isPending,
      open: openSwitch,
      onOpenChange: (open: boolean) => {
        if (!open)
          void closeDialog(switchDraft, switchForm.formState.isDirty, () => setSwitchLine(null))
      },
      submit: async (values: TransferPickSwitchFormValues) => {
        const from = switchLine?.suggestions[0]
        if (!switchLine || !from) return
        const request = {
          commandId: commandIds.current.switch,
          fromInventoryStockId: from.inventoryStockId,
          toInventoryStockId: values.toInventoryStockId,
          quantity: values.quantity,
          reasonCode: values.reasonCode,
          note: values.note || null,
        }
        const done = await run(
          () =>
            sendDialog(switchDraft, 'SwitchTransferPick', request, () =>
              switchMutation.mutateAsync({
                transferId,
                shipmentId,
                lineId: switchLine.lineId,
                request,
              })
            ),
          'Đã đổi vị trí/lô lấy hàng; giữ chỗ được chuyển sang vị trí mới.',
          'Không thể đổi vị trí/lô.'
        )
        if (done) setSwitchLine(null)
      },
    },
    escalate: {
      recovery: persists && canAct ? escalateDraft : undefined,
      line: escalateLine,
      form: escalateForm,
      isPending: escalateMutation.isPending,
      open: (line: TransferPickSheetLine) => {
        if (pickLock.current || pickUncertain || needsPickRefresh || contentBlocked || !canAct)
          return
        setEntryLine(null)
        escalateForm.reset(EMPTY_ESCALATE)
        commandIds.current.escalate = newCommandId()
        setDialogVersion(sheet?.version ?? '')
        setEscalateLine(line)
      },
      onOpenChange: (open: boolean) => {
        if (!open)
          void closeDialog(escalateDraft, escalateForm.formState.isDirty, () =>
            setEscalateLine(null)
          )
      },
      submit: async (values: TransferPickEscalateFormValues) => {
        if (!escalateLine) return
        const request = {
          commandId: commandIds.current.escalate,
          reasonCode: values.reasonCode,
          note: values.note,
        }
        const done = await run(
          () =>
            sendDialog(escalateDraft, 'EscalateTransferPick', request, () =>
              escalateMutation.mutateAsync({
                transferId,
                shipmentId,
                lineId: escalateLine.lineId,
                request,
              })
            ),
          'Đã báo quản lý. Bạn có thể tiếp tục các dòng khác.',
          'Không thể báo quản lý.'
        )
        if (done) setEscalateLine(null)
      },
    },
    returnPick: {
      recovery: persists && canAct ? returnDraft : undefined,
      line: returnLine,
      form: returnForm,
      picks: (returnLine?.picks ?? []).filter((pick) => outstandingOf(pick) > 0),
      scanError: returnScanError,
      isPending: returnMutation.isPending,
      open: (line: TransferPickSheetLine) => {
        if (pickLock.current || pickUncertain || needsPickRefresh || contentBlocked || !canAct)
          return
        setEntryLine(null)
        const picks = line.picks.filter((pick) => outstandingOf(pick) > 0)
        const first = picks[0]
        returnForm.reset({
          pickDetailId: first?.id ?? '',
          quantity: first
            ? Math.min(outstandingOf(first), line.pendingReturnQuantity || outstandingOf(first))
            : 1,
          scannedSlotCode: '',
        })
        setReturnScanError(null)
        commandIds.current.return = newCommandId()
        setDialogVersion(sheet?.version ?? '')
        setReturnLine(line)
      },
      onOpenChange: (open: boolean) => {
        if (!open)
          void closeDialog(returnDraft, returnForm.formState.isDirty, () => setReturnLine(null))
      },
      scanSlot: (code: string) => {
        if (persists && returnDraft.phase !== 'ready') return
        setReturnScanError(null)
        returnForm.setValue('scannedSlotCode', code.trim(), { shouldValidate: true })
      },
      submit: async (values: TransferPickReturnFormValues) => {
        const request = {
          commandId: commandIds.current.return,
          pickDetailId: values.pickDetailId,
          quantity: values.quantity,
          scannedSlotCode: values.scannedSlotCode,
        }
        const done = await run(
          () =>
            sendDialog(returnDraft, 'ReturnTransferPick', request, () =>
              returnMutation.mutateAsync({
                transferId,
                shipmentId,
                request,
              })
            ),
          'Đã trả hàng về vị trí.',
          'Không thể trả hàng về vị trí.'
        )
        if (done) setReturnLine(null)
      },
    },
    complete: {
      isOpen: isCompleteOpen,
      isPending: completeMutation.isPending,
      open: () => setIsCompleteOpen(true),
      onOpenChange: setIsCompleteOpen,
      confirm: async () => {
        if (
          !sheet?.version ||
          pickLock.current ||
          completeLock.current ||
          pickUncertain ||
          needsPickRefresh ||
          contentBlocked ||
          !canAct
        )
          return
        const staged = (sheet.outboundStagingFlowVersion ?? 0) > 0
        if (
          staged &&
          !sheet.stagingPoints?.items.some((point) => point.slotId === selectedStagingSlotId)
        )
          return
        const key = `${sheet.version}:${selectedStagingSlotId ?? ''}`
        if (completeIntent.current?.key !== key)
          completeIntent.current = { key, commandId: newCommandId() }
        const commandId = completeIntent.current.commandId
        const request = {
          expectedVersion: sheet.version,
          ...(staged ? { outboundStagingSlotId: selectedStagingSlotId, commandId } : {}),
        }
        completeLock.current = true
        try {
          const done = await run(
            async () => {
              if (persists) await entryDraft.beforeSubmit('CompleteTransferPicking', request)
              try {
                const result = await completeMutation.mutateAsync({
                  transferId,
                  shipmentId,
                  request,
                })
                if (persists) await entryDraft.confirmed()
                return result
              } catch (error) {
                if (persists && describeTransferError(error, '').kind === 'rejected')
                  await entryDraft.rejected()
                throw error
              }
            },
            'Đã báo lấy xong; chờ quản lý xác nhận xe rời kho.',
            'Không thể hoàn tất lấy hàng.'
          )
          if (done) {
            setIsCompleteOpen(false)
            completeIntent.current = null
          }
        } finally {
          completeLock.current = false
        }
      },
    },
  }
}

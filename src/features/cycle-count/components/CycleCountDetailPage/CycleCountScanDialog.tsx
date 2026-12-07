'use client'

import { CircleCheck, LockKeyhole } from 'lucide-react'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { FormDraftNotice } from '@/components/forms/FormDraftNotice'
import { useFormDraft } from '@/hooks/use-form-draft'
import { useAuthStore } from '@/stores/auth.store'
import { axiosClient } from '@/lib/axios'
import { isApiErrorResponse } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import { cycleCountScanContentSchema } from '../../schemas/cycle-count-scan-content.schema'
import { EACH_UNIT_REPEAT_GUARD_MS } from '@/lib/camera-scan'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ScanInput } from '@/features/transfer/components/TransferWork/ScanInput'
import { CameraScanPanel } from '@/features/transfer/components/TransferWork/CameraScanPanel'
import { transferLocationScanCodes } from '@/features/transfer/utils/transfer-location'
import { codesMatch } from '@/features/transfer/utils/transfer-scan'
import {
  useDamageEvidenceUpload,
  type DamageEvidenceFile,
} from '../../hooks/use-damage-evidence-upload'
import { countQuantityIssue, parseCountQuantity } from '../../schemas/cycle-count.schema'
import type { CycleCountItem } from '../../types/cycle-count.types'
import { isDamageDetailComplete } from '../../utils/cycle-count-damage'
import { formatCount } from '../../utils/cycle-count-format'
import { formatStockLocation } from '../../utils/cycle-count-scope'
import { CycleCountDamageFields } from './CycleCountDamageFields'
import type { CycleCountEvidenceActions, CycleCountRecordEntry } from './types'

interface CycleCountScanDialogProps {
  readonly recoveryScope?: string
  readonly recoveryVersion?: string
  readonly open: boolean
  readonly items: readonly CycleCountItem[]
  readonly isPending: boolean
  readonly evidenceActions: CycleCountEvidenceActions
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (entries: readonly CycleCountRecordEntry[]) => Promise<boolean>
}

interface ScanMessage {
  readonly ok: boolean
  readonly text: string
}

const normalize = (value: string) => value.trim().toLocaleLowerCase('vi')

function matchesSlot(item: CycleCountItem, code: string): boolean {
  return codesMatch(
    code,
    ...transferLocationScanCodes(item).filter((value) => value !== '__SYSTEM_DEFAULT__')
  )
}

function matchesProduct(item: CycleCountItem, code: string): boolean {
  return [item.productSku, item.productBarcode].some(
    (candidate) => candidate && normalize(candidate) === code
  )
}

function describeItem(item: CycleCountItem): string {
  return `${item.productSku} · ${item.lotNumber ?? 'Theo số lượng'}`
}

export function CycleCountScanDialog({
  recoveryScope,
  recoveryVersion,
  open,
  items,
  isPending,
  evidenceActions,
  onOpenChange,
  onSave,
}: CycleCountScanDialogProps) {
  const saving = useRef(false)
  const [isSaving, setIsSaving] = useState(false)
  const busy = isPending || isSaving

  async function save(entries: readonly CycleCountRecordEntry[]) {
    if (saving.current || isPending) return false
    saving.current = true
    setIsSaving(true)
    try {
      return await onSave(entries)
    } finally {
      saving.current = false
      setIsSaving(false)
    }
  }

  function changeOpen(next: boolean) {
    if (!busy && !saving.current) onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-lg" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Quét mã kiểm kê</DialogTitle>
          <DialogDescription>
            Quét mã vị trí, sau đó quét mã hàng để nhập số đếm. Hàng không có mã vạch thì chọn thẳng
            trong danh sách.
          </DialogDescription>
        </DialogHeader>
        {/* Gắn khi mở để mỗi lần quét bắt đầu lại từ bước chọn vị trí. */}
        {open ? (
          <ScanSession
            recoveryScope={recoveryScope}
            recoveryVersion={recoveryVersion}
            items={items}
            isPending={busy}
            evidenceActions={evidenceActions}
            onSave={save}
          />
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => changeOpen(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface ScanSessionProps {
  readonly recoveryScope?: string
  readonly recoveryVersion?: string
  readonly items: readonly CycleCountItem[]
  readonly isPending: boolean
  readonly evidenceActions: CycleCountEvidenceActions
  readonly onSave: (entries: readonly CycleCountRecordEntry[]) => Promise<boolean>
}

function ScanSession({
  items,
  isPending: serverPending,
  evidenceActions,
  onSave,
  recoveryScope,
  recoveryVersion,
}: ScanSessionProps) {
  const user = useAuthStore((state) => state.user)
  const contentForm = useForm<{
    activeItemId: string | null
    quantity: string
    damaged: string
    damageReason: string
  }>({
    defaultValues: { activeItemId: null, quantity: '', damaged: '', damageReason: '' },
  })
  const activeItemId = useWatch({ control: contentForm.control, name: 'activeItemId' })
  const quantity = useWatch({ control: contentForm.control, name: 'quantity' })
  const damaged = useWatch({ control: contentForm.control, name: 'damaged' })
  const damageReason = useWatch({ control: contentForm.control, name: 'damageReason' })
  const setActiveItemId = (value: string | null) =>
    contentForm.setValue('activeItemId', value, { shouldDirty: true })
  const setQuantity = (value: string) =>
    contentForm.setValue('quantity', value, { shouldDirty: true })
  const setDamaged = (value: string) =>
    contentForm.setValue('damaged', value, { shouldDirty: true })
  const setDamageReason = (value: string) =>
    contentForm.setValue('damageReason', value, { shouldDirty: true })
  const recoveryEnabled = !!user && !!recoveryScope && !!recoveryVersion
  const recovery = useFormDraft({
    form: contentForm,
    scope: JSON.stringify([
      axiosClient.defaults.baseURL,
      user?.tenantId,
      user?.id,
      'cycle-count-scanner',
      recoveryScope,
    ]),
    version: recoveryVersion ?? '',
    enabled: recoveryEnabled,
    parse: (value) => cycleCountScanContentSchema.parse(value),
  })
  const isPending = serverPending || (recoveryEnabled && recovery.phase !== 'ready')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [slotId, setSlotId] = useState<string | null>(null)
  const [scannedCode, setScannedCode] = useState<string | null>(null)
  const [candidateIds, setCandidateIds] = useState<readonly string[]>([])
  const [message, setMessage] = useState<ScanMessage | null>(null)
  const [isIncrementMode, setIsIncrementMode] = useState(false)
  const [addedEvidence, setAddedEvidence] = useState<readonly DamageEvidenceFile[]>([])
  const evidenceUpload = useDamageEvidenceUpload(evidenceActions.onUpload)

  const slotItems = slotId === null ? [] : items.filter((item) => item.slotId === slotId)
  const activeItem = items.find((item) => item.id === activeItemId) ?? null
  const countedInSlot = slotItems.filter((item) => item.countedQuantity !== null).length
  const selectableItems =
    candidateIds.length > 0 ? slotItems.filter((item) => candidateIds.includes(item.id)) : slotItems
  const quantityError =
    quantity === '' ? null : countQuantityIssue(quantity, activeItem ?? undefined)
  const damagedError =
    damaged !== '' &&
    (parseCountQuantity(damaged, activeItem ?? undefined) === null ||
      (quantityError === null && quantity !== '' && Number(damaged) > Number(quantity)))
      ? 'Số hỏng phải từ 0 và không vượt số đếm.'
      : null
  const hasDamage = damaged !== '' && damagedError === null && Number(damaged) > 0
  // Ảnh đã lưu chỉ còn hiệu lực khi dòng đã lưu với số hỏng > 0 (BE trả theo vòng đếm hiện tại).
  const savedEvidence =
    (activeItem?.countedDamagedQuantity ?? 0) > 0 ? (activeItem?.damageEvidence ?? []) : []
  const isDamageComplete =
    !hasDamage || isDamageDetailComplete(damageReason, savedEvidence.length + addedEvidence.length)

  function selectItem(item: CycleCountItem, code: string | null) {
    const keepContent = activeItemId === item.id
    setActiveItemId(item.id)
    setScannedCode(code)
    setCandidateIds([])
    if (!keepContent) {
      setQuantity(item.countedQuantity === null ? '' : String(item.countedQuantity))
      setDamaged(item.countedDamagedQuantity === null ? '' : String(item.countedDamagedQuantity))
      setDamageReason(item.damageReason ?? '')
    }
    setAddedEvidence([])
  }

  async function addEvidence(file: File) {
    const uploaded = await evidenceUpload.upload(file, savedEvidence.length + addedEvidence.length)
    if (uploaded) setAddedEvidence((current) => [...current, uploaded])
  }

  function handleSlotScan(raw: string): boolean {
    if (isPending) return false
    const code = normalize(raw)
    const matches = items.filter((item) => matchesSlot(item, code))
    if (new Set(matches.map((item) => item.slotId)).size > 1) {
      setMessage({
        ok: false,
        text: 'Mã này trùng ở nhiều vị trí. Hãy quét nhãn QR đầy đủ khu vực/kệ.',
      })
      return false
    }
    const matched = matches[0]
    if (!matched) {
      setMessage({ ok: false, text: `Vị trí "${raw}" không nằm trong phiếu kiểm kê này.` })
      return false
    }
    setSlotId(matched.slotId)
    if (activeItem?.slotId !== matched.slotId) setActiveItemId(null)
    setScannedCode(null)
    setCandidateIds([])
    setMessage({ ok: true, text: `Đã chọn vị trí ${formatStockLocation(matched)}.` })
    return true
  }

  function handleProductScan(raw: string): boolean {
    if (isPending) return false
    const code = normalize(raw)
    const matches = slotItems.filter((item) => matchesProduct(item, code))
    const [matched] = matches
    if (!matched) {
      const elsewhere = items.filter((item) => matchesProduct(item, code))
      setMessage({
        ok: false,
        text:
          elsewhere.length > 0
            ? `Hàng "${raw}" không thuộc vị trí này, mà thuộc ${[...new Set(elsewhere.map(formatStockLocation))].join(', ')}.`
            : `Mã "${raw}" không có trong phiếu. Hàng ngoài phiếu hãy ghi chú để xử lý bằng phiếu điều chỉnh.`,
      })
      return false
    }
    if (matches.length > 1) {
      setActiveItemId(null)
      setScannedCode(raw.trim())
      setCandidateIds(matches.map((item) => item.id))
      setMessage({ ok: true, text: 'Hàng có nhiều lô ở vị trí này, hãy chọn lô đang đếm.' })
      return true
    }
    if (isIncrementMode) {
      // Quét lại chính dòng đang đếm thì cộng dồn; dòng khác bắt đầu lại từ 1 (ghi đè số cũ).
      const nextQuantity = activeItemId === matched.id ? Number(quantity || 0) + 1 : 1
      const keptDamaged = activeItemId === matched.id ? damaged : ''
      selectItem(matched, raw.trim())
      setQuantity(String(nextQuantity))
      setDamaged(keptDamaged)
      setMessage({ ok: true, text: `${describeItem(matched)}: ${nextQuantity}.` })
      return true
    }
    selectItem(matched, raw.trim())
    setMessage({ ok: true, text: `Khớp ${describeItem(matched)}.` })
    return true
  }

  async function handleSave() {
    if (
      isPending ||
      evidenceUpload.isUploading ||
      !activeItem ||
      slotId !== activeItem.slotId ||
      quantity === '' ||
      quantityError ||
      damagedError ||
      !isDamageComplete
    )
      return
    const entries: readonly CycleCountRecordEntry[] = [
      {
        itemId: activeItem.id,
        quantity: Number(quantity),
        damagedQuantity: damaged === '' ? null : Number(damaged),
        note: activeItem.note,
        countMethod: scannedCode === null ? 'Manual' : 'Scanned',
        scannedBarcode: scannedCode,
        damageReason: hasDamage ? damageReason.trim() : null,
        damageEvidenceIds: hasDamage ? addedEvidence.map((file) => file.id) : [],
      },
    ]
    let saved = false
    try {
      if (recoveryEnabled)
        await recovery.beforeSubmit('RecordScannedCycleCount', { recoveryScope, entries })
      saved = await onSave(entries)
      if (saved && recoveryEnabled) await recovery.confirmed()
    } catch (error) {
      if (
        recoveryEnabled &&
        isApiErrorResponse(error) &&
        [400, 403, 404, 409, 422, 429].includes(error.statusCode)
      )
        await recovery.rejected()
      logger.error(error)
      setMessage({
        ok: false,
        text: 'Chưa xác nhận được kết quả lưu. Giữ nội dung và đối chiếu phiếu trước khi gửi tiếp.',
      })
    }
    if (!saved) return
    setMessage({ ok: true, text: `Đã lưu ${describeItem(activeItem)}.` })
    setScannedCode(null)
    contentForm.reset({ activeItemId: null, quantity: '', damaged: '', damageReason: '' })
    if (recoveryEnabled) recovery.retry()
    setAddedEvidence([])
  }

  return (
    <>
      {recoveryEnabled ? <FormDraftNotice draft={recovery} /> : null}
      {recoveryEnabled && activeItemId && slotId === null ? (
        <p className="text-muted-foreground text-sm">
          Số đang nhập đã được giữ lại. Quét lại vị trí để tiếp tục; ảnh bằng chứng cần đính kèm
          lại.
        </p>
      ) : null}
      <fieldset disabled={isPending} className="flex min-w-0 flex-col gap-4" aria-busy={isPending}>
        <legend className="sr-only">Quét và nhập số kiểm kê</legend>
        <CameraScanPanel
          label={slotId === null ? 'Quét mã vị trí kiểm kê' : 'Quét mã hàng kiểm kê'}
          open={cameraOpen}
          onOpenChange={setCameraOpen}
          disabled={isPending || Boolean(slotId !== null && activeItem && !isIncrementMode)}
          onCode={(code) => (slotId === null ? handleSlotScan(code) : handleProductScan(code))}
          repeatGuardMs={isIncrementMode ? EACH_UNIT_REPEAT_GUARD_MS : undefined}
        />
        <ScanInput
          id="cycle-count-scan-slot"
          label="Vị trí"
          confirmedValue={slotItems[0] ? formatStockLocation(slotItems[0]) : undefined}
          hideCamera
          autoFocus={!cameraOpen}
          pending={isPending}
          disabled={isPending}
          onScan={handleSlotScan}
        />
        {slotId !== null ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => {
                setSlotId(null)
                setActiveItemId(null)
                setCandidateIds([])
                setScannedCode(null)
                setMessage(null)
              }}
            >
              Quét vị trí khác
            </Button>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="cycle-count-scan-increment" className="text-sm">
                Mỗi lần quét hàng cộng 1
              </label>
              <Switch
                id="cycle-count-scan-increment"
                checked={isIncrementMode}
                onCheckedChange={setIsIncrementMode}
                disabled={isPending}
              />
            </div>
            <ScanInput
              id="cycle-count-scan-product"
              label="Mã hàng"
              hideCamera
              confirmedValue={activeItem ? describeItem(activeItem) : undefined}
              focusWhen={!cameraOpen && (activeItem === null || isIncrementMode)}
              pending={isPending}
              disabled={isPending}
              onScan={handleProductScan}
            />
            <p className="text-muted-foreground text-xs">
              Vị trí này: đã đếm {countedInSlot}/{slotItems.length} dòng.
            </p>
          </>
        ) : null}
        {message ? (
          <p
            role={message.ok ? 'status' : 'alert'}
            className={message.ok ? 'text-primary text-sm' : 'text-destructive text-sm'}
          >
            {message.text}
          </p>
        ) : null}
        {activeItem ? (
          <div className="flex flex-col gap-3 border p-3">
            <div>
              <p className="font-medium">{activeItem.productName}</p>
              <p className="text-muted-foreground font-mono text-xs">{describeItem(activeItem)}</p>
              {activeItem.systemQuantity === null ? (
                <p className="text-muted-foreground mt-1 inline-flex items-center gap-1 text-xs">
                  <LockKeyhole className="size-3" aria-hidden="true" />
                  Phiếu kiểm kê mù: số sổ sách được ẩn.
                </p>
              ) : (
                <p className="text-muted-foreground mt-1 text-xs">
                  Sổ sách: {formatCount(activeItem.systemQuantity)} {activeItem.unitName ?? ''}
                </p>
              )}
            </div>
            <Field data-invalid={Boolean(quantityError)}>
              <FieldLabel htmlFor="cycle-count-scan-quantity">Số đếm thực tế</FieldLabel>
              <Input
                id="cycle-count-scan-quantity"
                autoFocus={!isIncrementMode}
                className="h-11 text-right font-mono text-base"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={quantity}
                disabled={isPending}
                aria-invalid={Boolean(quantityError)}
                onChange={(event) => setQuantity(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleSave()
                }}
              />
              {quantityError ? <FieldError>{quantityError}</FieldError> : null}
              {isIncrementMode ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={quantity === '' || Number(quantity) <= 0}
                  onClick={() => setQuantity(String(Math.max(0, Number(quantity) - 1)))}
                >
                  Quét nhầm, trừ 1
                </Button>
              ) : null}
            </Field>
            <Field data-invalid={Boolean(damagedError)}>
              <FieldLabel htmlFor="cycle-count-scan-damaged">Trong đó hỏng</FieldLabel>
              <Input
                id="cycle-count-scan-damaged"
                className="h-11 text-right font-mono text-base"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                placeholder="0"
                value={damaged}
                disabled={isPending || quantity === ''}
                aria-invalid={Boolean(damagedError)}
                onChange={(event) => setDamaged(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleSave()
                }}
              />
              {damagedError ? <FieldError>{damagedError}</FieldError> : null}
            </Field>
            {hasDamage ? (
              <CycleCountDamageFields
                reason={damageReason}
                savedEvidence={savedEvidence}
                addedEvidence={addedEvidence}
                isUploading={evidenceUpload.isUploading}
                error={evidenceUpload.error}
                disabled={isPending}
                onReasonChange={setDamageReason}
                onAddFile={(file) => void addEvidence(file)}
                onRemoveAdded={(id) =>
                  setAddedEvidence((current) => current.filter((file) => file.id !== id))
                }
                onDownload={evidenceActions.onDownload}
              />
            ) : null}
            <Button
              type="button"
              className="h-11"
              disabled={
                isPending ||
                slotId !== activeItem.slotId ||
                quantity === '' ||
                Boolean(quantityError || damagedError) ||
                !isDamageComplete ||
                evidenceUpload.isUploading
              }
              onClick={() => void handleSave()}
            >
              Lưu và quét tiếp
            </Button>
          </div>
        ) : null}
        {slotId !== null && !activeItem ? (
          <ul className="flex flex-col gap-1" aria-label="Dòng kiểm kê tại vị trí này">
            {selectableItems.map((item) => (
              <li key={item.id}>
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-between gap-2 py-2 text-left"
                  disabled={isPending}
                  onClick={() => selectItem(item, scannedCode)}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{item.productName}</span>
                    <span className="text-muted-foreground block font-mono text-xs">
                      {describeItem(item)}
                    </span>
                  </span>
                  {item.countedQuantity === null ? (
                    <Badge variant="outline">Chưa đếm</Badge>
                  ) : (
                    <Badge variant="secondary">
                      <CircleCheck aria-hidden="true" />
                      {formatCount(item.countedQuantity)}
                    </Badge>
                  )}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </fieldset>
    </>
  )
}

'use client'

import {
  ArrowLeft,
  Check,
  FileDown,
  MapPinned,
  PackageCheck,
  Pencil,
  Send,
  Undo2,
  UserCheck,
  UserRoundCog,
} from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { OperationalListPanel } from '@/components/operations/OperationalListPanel'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatQuantity } from '@/features/inbound-request/utils/inbound-request-format'
import { APP_ROUTES } from '@/routes/app-routes'
import type { InventoryEvidence } from '@/features/inventory/types/inventory.types'
import type {
  GoodsReceiptAction,
  GoodsReceiptDetail as ReceiptDetailType,
} from '../../types/inbound.types'
import { InboundStatusBadge } from '../InboundWorkspace'
import { ReceiptActionDialogs } from './ReceiptActionDialogs'
import { ReceiptHistorySheet } from './ReceiptHistorySheet'
import { ReceiptItemsTable } from './ReceiptItemsTable'
import { ReceiptOverview } from './ReceiptOverview'
import { ReceiptPlanTable } from './ReceiptPlanTable'
import { ReceiptPutAwayTable } from './ReceiptPutAwayTable'

interface ReceiptDetailProps {
  readonly receipt: ReceiptDetailType
  readonly allowedActions: readonly GoodsReceiptAction[]
  readonly isPending: boolean
  readonly selfApprovalRequired: boolean
  readonly onUpdate: () => void
  readonly onSubmit: () => Promise<boolean>
  readonly onApprove: (keepAtReceiving?: boolean) => Promise<boolean>
  readonly onReject: (reason: string) => Promise<boolean>
  readonly onAssignPutAway?: () => void
  readonly onPlanPutAway?: () => void
  readonly onDownloadEvidence?: (evidence: InventoryEvidence) => void
}

export function ReceiptDetail({
  receipt,
  allowedActions,
  isPending,
  selfApprovalRequired,
  onUpdate,
  onSubmit,
  onApprove,
  onReject,
  onAssignPutAway,
  onPlanPutAway,
  onDownloadEvidence,
}: ReceiptDetailProps) {
  const [confirmationAction, setConfirmationAction] = useState<
    'Submit' | 'Approve' | 'ApproveKeep' | null
  >(null)
  const [confirmationVersion, setConfirmationVersion] = useState('')
  const canKeepAtReceiving =
    (receipt.receivingFlowVersion ?? 0) > 0 &&
    !!receipt.receivingSlotId &&
    receipt.items.some((item) => item.usableQuantity > 0) &&
    receipt.items.every((item) => item.damagedQuantity === 0)
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)

  async function exportPdf() {
    setIsExportingPdf(true)
    try {
      const [{ pdf }, { ReceiptPdfDocument }] = await Promise.all([
        import('@react-pdf/renderer'),
        import('./ReceiptPdfDocument'),
      ])
      const blob = await pdf(<ReceiptPdfDocument receipt={receipt} />).toBlob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download =
        `Phiếu nhập kho - ${(receipt.tenantName?.trim() || 'Kovia').slice(0, 80)} - ${receipt.receiptCode}`
          .replace(/[<>:"/\\|?*]/g, '-')
          .replace(/\p{Cc}/gu, '-') + '.pdf'
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error('Không thể xuất PDF phiếu nhập kho.')
    } finally {
      setIsExportingPdf(false)
    }
  }

  const hasPutAwayDetails = receipt.items.some((item) => item.putAwayDetails.length > 0)
  const hasPutAwayPlan = receipt.items.some((item) => item.putAwayPlan.length > 0)
  const usableQuantity = receipt.items.reduce((sum, item) => sum + item.usableQuantity, 0)
  const putAwayQuantity = receipt.items.reduce((sum, item) => sum + item.putAwayQuantity, 0)
  const putAwayPercent =
    usableQuantity > 0 ? Math.min(100, (putAwayQuantity / usableQuantity) * 100) : 0
  const showPutAwayProgress =
    usableQuantity > 0 && (hasPutAwayDetails || receipt.status === 'Approved')

  async function confirm() {
    if (!confirmationAction) return
    const allowed = confirmationAction === 'Submit' ? 'Submit' : 'Approve'
    if (receipt.version !== confirmationVersion || !allowedActions.includes(allowed)) {
      toast.error('Phiếu hoặc quyền đã thay đổi. Vui lòng tải lại và xác nhận lại.')
      setConfirmationAction(null)
      return
    }
    const succeeded =
      confirmationAction === 'Submit'
        ? await onSubmit()
        : await onApprove(confirmationAction === 'ApproveKeep')
    if (succeeded) setConfirmationAction(null)
  }

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col">
      <header className="shrink-0 border-b pb-4">
        <div className="flex w-full min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Button asChild variant="outline" size="icon">
              <Link href={APP_ROUTES.goodsReceipts as Route} aria-label="Quay lại danh sách">
                <ArrowLeft aria-hidden="true" />
              </Link>
            </Button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 font-mono text-xl font-semibold break-words">
                  {receipt.receiptCode}
                </h1>
                <InboundStatusBadge status={receipt.status} />
              </div>
              <p className="text-muted-foreground mt-0.5 text-xs break-words sm:text-sm">
                {receipt.inboundRequestId
                  ? `Yêu cầu nhập kho ${receipt.inboundRequestCode ?? '(không đọc được mã)'}`
                  : 'Nhận hàng trực tiếp'}{' '}
                · {receipt.warehouseName}
              </p>
            </div>
          </div>
          <div className="[&_[data-variant=outline]]:bg-card grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
            <ReceiptHistorySheet events={receipt.history} receiptCode={receipt.receiptCode} />
            <Button
              type="button"
              variant="outline"
              disabled={isExportingPdf}
              onClick={() => void exportPdf()}
            >
              <FileDown aria-hidden="true" />
              {isExportingPdf ? 'Đang xuất...' : 'Xuất PDF'}
            </Button>
            {allowedActions.includes('Update') ? (
              <Button type="button" variant="outline" disabled={isPending} onClick={onUpdate}>
                <Pencil aria-hidden="true" />
                Chỉnh sửa
              </Button>
            ) : null}
            {allowedActions.includes('Submit') ? (
              <Button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setConfirmationVersion(receipt.version)
                  setConfirmationAction('Submit')
                }}
              >
                <Send aria-hidden="true" />
                Gửi duyệt
              </Button>
            ) : null}
            {allowedActions.includes('Reject') ? (
              <Button
                type="button"
                variant="destructive"
                disabled={isPending}
                onClick={() => setIsRejectOpen(true)}
              >
                <Undo2 aria-hidden="true" />
                Từ chối
              </Button>
            ) : null}
            {allowedActions.includes('Approve') ? (
              <Button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setConfirmationVersion(receipt.version)
                  setConfirmationAction('Approve')
                }}
              >
                <Check aria-hidden="true" />
                Duyệt kiểm hàng
              </Button>
            ) : null}
            {allowedActions.includes('Approve') && canKeepAtReceiving && (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => {
                  setConfirmationVersion(receipt.version)
                  setConfirmationAction('ApproveKeep')
                }}
              >
                Duyệt &amp; giữ tại khu nhận
              </Button>
            )}
            {allowedActions.includes('AssignPutAway') && onAssignPutAway ? (
              <Button
                type="button"
                variant={receipt.putAwayAssignedTo ? 'outline' : 'default'}
                onClick={onAssignPutAway}
              >
                {receipt.putAwayAssignedTo ? (
                  <UserRoundCog aria-hidden="true" />
                ) : (
                  <UserCheck aria-hidden="true" />
                )}
                {receipt.putAwayAssignedTo ? 'Giao lại cất hàng' : 'Giao việc cất hàng'}
              </Button>
            ) : null}
            {allowedActions.includes('PlanPutAway') && onPlanPutAway ? (
              <Button type="button" variant="outline" onClick={onPlanPutAway}>
                <MapPinned aria-hidden="true" />
                Cấu hình vị trí cất
              </Button>
            ) : null}
            {allowedActions.includes('PutAway') ? (
              <Button asChild>
                <Link href={APP_ROUTES.inboundPutawayDetail(receipt.id) as Route}>
                  <PackageCheck aria-hidden="true" />
                  Cất hàng
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-4">
        <ReceiptOverview receipt={receipt} />

        {showPutAwayProgress ? (
          <section
            className="bg-card flex shrink-0 flex-col gap-2 border px-4 py-3"
            aria-label="Tiến độ cất hàng"
          >
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <h2 className="font-medium">Tiến độ cất hàng</h2>
              <p className="text-muted-foreground text-xs tabular-nums">
                {formatQuantity(putAwayQuantity)} / {formatQuantity(usableQuantity)}
                {putAwayQuantity < usableQuantity
                  ? ` · còn ${formatQuantity(usableQuantity - putAwayQuantity)}`
                  : ' · đã cất đủ'}
              </p>
            </div>
            <Progress
              value={putAwayPercent}
              aria-label={`Đã cất ${Math.round(putAwayPercent)}% số lượng dùng được`}
            />
          </section>
        ) : null}

        {/* Keep a usable data viewport at high zoom; the workspace scrolls when metadata exceeds the screen. */}
        <Tabs defaultValue="items" className="flex min-h-64 min-w-0 flex-1 flex-col">
          <TabsList
            variant="line"
            className="w-full shrink-0 justify-start overflow-x-auto overflow-y-hidden"
          >
            <TabsTrigger value="items">
              Hàng hóa thực nhận
              <span className="bg-muted text-muted-foreground ml-1.5 rounded px-1.5 py-0.5 text-xs tabular-nums">
                {receipt.items.length}
              </span>
            </TabsTrigger>
            {hasPutAwayPlan ? <TabsTrigger value="plan">Vị trí cất đã cấu hình</TabsTrigger> : null}
            {hasPutAwayDetails ? <TabsTrigger value="putaway">Lịch sử cất hàng</TabsTrigger> : null}
          </TabsList>

          <OperationalListPanel
            className="rounded-none max-md:min-h-0"
            aria-label="Chi tiết hàng hóa trên phiếu nhận"
          >
            <div className="shrink-0 border-b px-4 py-3">
              <p className="text-muted-foreground text-xs">
                Số lượng hỏng không được đưa vào cất hàng.
              </p>
            </div>
            <TabsContent
              value="items"
              className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
            >
              <ReceiptItemsTable items={receipt.items} />
            </TabsContent>
            {hasPutAwayPlan ? (
              <TabsContent
                value="plan"
                className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
              >
                <ReceiptPlanTable items={receipt.items} />
              </TabsContent>
            ) : null}
            {hasPutAwayDetails ? (
              <TabsContent
                value="putaway"
                className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
              >
                <ReceiptPutAwayTable
                  items={receipt.items}
                  onDownloadEvidence={onDownloadEvidence}
                />
              </TabsContent>
            ) : null}
          </OperationalListPanel>
        </Tabs>
      </div>

      <ReceiptActionDialogs
        isRefusalOnly={
          receipt.items.length > 0 && receipt.items.every((item) => item.receivedQuantity === 0)
        }
        confirmationAction={confirmationAction}
        isRejectOpen={isRejectOpen}
        isPending={isPending}
        selfApprovalRequired={selfApprovalRequired}
        onConfirm={confirm}
        onCancelConfirmation={() => setConfirmationAction(null)}
        onReject={onReject}
        onRejectOpenChange={setIsRejectOpen}
      />
    </div>
  )
}

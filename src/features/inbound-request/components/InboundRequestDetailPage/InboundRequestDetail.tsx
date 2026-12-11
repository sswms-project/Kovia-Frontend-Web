'use client'

import { ArrowLeft, CalendarCheck, Check, Edit3, Mail, Send, UserPlus, X } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useState } from 'react'
import { LifecycleTimeline } from '@/components/operations/LifecycleTimeline'
import { OperationalPagination } from '@/components/operations/OperationalPagination'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { APP_ROUTES } from '@/routes/app-routes'
import type {
  InboundRequestAction,
  InboundRequestDetail as InboundRequestDetailType,
} from '../../types/inbound-request.types'
import { INBOUND_REQUEST_ACTION } from '../../types/inbound-request.types'
import { InboundRequestStatusBadge, SupplierResponseHint } from '../InboundRequestsPage'
import { InboundRequestOverview } from './InboundRequestOverview'
import { InboundRequestLines } from './InboundRequestLines'
import { formatOperationalDate } from '../../utils/inbound-request-format'

const MISSING_SUPPLIER_EMAIL_HINT_ID = 'inbound-request-missing-supplier-email'
const RECONCILIATION_COPY = {
  Cancel: {
    title: 'Hủy yêu cầu nhập kho',
    description: 'Chỉ hủy được khi chưa phát sinh nhận hàng. Yêu cầu và lịch sử vẫn được lưu.',
  },
  CloseRemaining: {
    title: 'Đóng số lượng nhập còn lại',
    description:
      'Phần đã nhận và tồn kho hiện có không thay đổi. Hệ thống chỉ đóng phần sẽ không giao tiếp.',
  },
  Withdraw: {
    title: 'Thu hồi yêu cầu để sửa',
    description:
      'Yêu cầu sẽ trở về Nháp, quyết định duyệt cũ hết hiệu lực. Sau khi sửa cần gửi duyệt lại.',
  },
  Delete: {
    title: 'Xóa yêu cầu Nháp',
    description:
      'Nháp sẽ ẩn khỏi danh sách thông thường; nội dung và lịch sử vẫn được lưu để tra cứu.',
  },
} as const

interface InboundRequestDetailProps {
  readonly inboundRequest: InboundRequestDetailType
  readonly allowedActions: readonly InboundRequestAction[]
  readonly selfApprovalRequired: boolean
  readonly isPending: boolean
  readonly onAssignReceiving?: () => void
  readonly onSubmit: () => Promise<boolean>
  readonly onCreate: (expectedVersion: string) => Promise<boolean>
  readonly onApprove: (selfApprovalAcknowledged: boolean) => Promise<boolean>
  readonly onApproveAndSend: (selfApprovalAcknowledged: boolean) => Promise<boolean>
  readonly onSendToSupplier: () => Promise<boolean>
  readonly onAcceptSupplierProposedDate: () => Promise<boolean>
  readonly onReject: (reason: string, selfApprovalAcknowledged: boolean) => Promise<boolean>
  readonly onReconcile: (
    action:
      | typeof INBOUND_REQUEST_ACTION.Cancel
      | typeof INBOUND_REQUEST_ACTION.CloseRemaining
      | typeof INBOUND_REQUEST_ACTION.Withdraw
      | typeof INBOUND_REQUEST_ACTION.Delete,
    reason: string,
    expectedVersion?: string | null
  ) => Promise<boolean>
}

const INBOUND_REQUEST_HISTORY_ACTION_LABELS: Readonly<Record<string, string>> = {
  Approve: 'Phê duyệt yêu cầu',
  AssignReceivingTask: 'Phân công nhiệm vụ nhận hàng',
  Create: 'Tạo yêu cầu nhập kho',
  CreateReceivingTask: 'Tạo nhiệm vụ nhận hàng',
  Delete: 'Xóa yêu cầu nhập kho',
  Duplicate: 'Sao chép yêu cầu nhập kho',
  PauseWarehouseTask: 'Tạm dừng nhiệm vụ nhận hàng',
  Receive: 'Tiếp nhận hàng',
  ReassignReceivingTask: 'Phân công lại nhiệm vụ nhận hàng',
  Reject: 'Từ chối yêu cầu',
  ResendToSupplier: 'Gửi lại mail cho nhà cung cấp',
  ReturnWarehouseTask: 'Trả nhiệm vụ nhận hàng về hàng đợi',
  SendToSupplier: 'Gửi mail cho nhà cung cấp',
  SelfApprove: 'Tự phê duyệt yêu cầu',
  SupplierConfirm: 'Nhà cung cấp xác nhận đơn',
  SupplierReject: 'Nhà cung cấp từ chối đơn',
  SupplierProposeDate: 'Nhà cung cấp đề xuất ngày giao khác',
  AcceptSupplierProposedDate: 'Chấp nhận ngày giao nhà cung cấp đề xuất',
  StartWarehouseTask: 'Bắt đầu nhiệm vụ nhận hàng',
  Submit: 'Gửi yêu cầu duyệt',
  UnassignReceivingTask: 'Hủy giao nhiệm vụ nhận hàng',
  Update: 'Cập nhật yêu cầu',
  Withdraw: 'Thu hồi yêu cầu để sửa',
  UpdateInboundRequestCode: 'Đổi mã yêu cầu nhập kho',
}

const HISTORY_PAGE_SIZE = 10

const INBOUND_REQUEST_HISTORY_REASON_LABELS: Readonly<Record<string, string>> = {
  ResendToSupplier: 'Người nhận',
  SendToSupplier: 'Người nhận',
  SupplierConfirm: 'Chi tiết',
  SupplierReject: 'Chi tiết',
  SupplierProposeDate: 'Chi tiết',
  AcceptSupplierProposedDate: 'Thay đổi',
}
export function InboundRequestDetail({
  inboundRequest,
  allowedActions,
  selfApprovalRequired,
  isPending,
  onSubmit,
  onCreate,
  onApprove,
  onApproveAndSend,
  onSendToSupplier,
  onAcceptSupplierProposedDate,
  onReject,
  onReconcile,
  onAssignReceiving,
}: InboundRequestDetailProps) {
  const [confirmationAction, setConfirmationAction] = useState<InboundRequestAction | null>(null)
  const [creationVersion, setCreationVersion] = useState('')
  const canCreateDraft = allowedActions.includes(INBOUND_REQUEST_ACTION.UpdateAndSelfApprove)
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [selfApprovalAcknowledged, setSelfApprovalAcknowledged] = useState(false)
  const [historyPage, setHistoryPage] = useState(1)
  const visibleHistoryPage = Math.min(
    historyPage,
    Math.max(1, Math.ceil(inboundRequest.history.length / HISTORY_PAGE_SIZE))
  )
  const historyOffset = (visibleHistoryPage - 1) * HISTORY_PAGE_SIZE
  const [reconciliationAction, setReconciliationAction] = useState<
    | typeof INBOUND_REQUEST_ACTION.Cancel
    | typeof INBOUND_REQUEST_ACTION.CloseRemaining
    | typeof INBOUND_REQUEST_ACTION.Withdraw
    | typeof INBOUND_REQUEST_ACTION.Delete
    | null
  >(null)
  const [reconciliationVersion, setReconciliationVersion] = useState<string | null>(null)
  const [closeHadReceived, setCloseHadReceived] = useState(false)
  const hasReceived = inboundRequest.lines.some((item) => item.receivedQuantity > 0)
  const closeLabel = hasReceived ? 'Đóng phần còn lại' : 'Đóng yêu cầu'
  const reconciliationCopy =
    reconciliationAction === INBOUND_REQUEST_ACTION.CloseRemaining && !closeHadReceived
      ? {
          title: 'Đóng yêu cầu nhập kho',
          description: 'Đóng toàn bộ số lượng chưa nhận của yêu cầu này.',
        }
      : RECONCILIATION_COPY[reconciliationAction ?? INBOUND_REQUEST_ACTION.Cancel]
  async function confirmAction() {
    if (!confirmationAction) return
    const handlers: Partial<Record<InboundRequestAction, () => Promise<boolean>>> = {
      [INBOUND_REQUEST_ACTION.Submit]: onSubmit,
      [INBOUND_REQUEST_ACTION.UpdateAndSelfApprove]: () => onCreate(creationVersion),
      [INBOUND_REQUEST_ACTION.Approve]: () => onApprove(selfApprovalAcknowledged),
      [INBOUND_REQUEST_ACTION.ApproveAndSend]: () => onApproveAndSend(selfApprovalAcknowledged),
      [INBOUND_REQUEST_ACTION.SendToSupplier]: onSendToSupplier,
      [INBOUND_REQUEST_ACTION.AcceptSupplierProposedDate]: onAcceptSupplierProposedDate,
    }
    const succeeded = await handlers[confirmationAction]?.()
    if (succeeded) {
      setConfirmationAction(null)
      setSelfApprovalAcknowledged(false)
    }
  }

  const supplierEmail = inboundRequest.supplierEmail
  const canMailSupplier = Boolean(inboundRequest.supplierId)
  const hasSentToSupplier = Boolean(inboundRequest.supplierEmailSentAt)
  const confirmationCopy = getConfirmationCopy(
    confirmationAction,
    supplierEmail,
    inboundRequest.supplierProposedDate ?? null
  )
  const skipsSelfApproval =
    confirmationAction === INBOUND_REQUEST_ACTION.Submit ||
    confirmationAction === INBOUND_REQUEST_ACTION.UpdateAndSelfApprove ||
    confirmationAction === INBOUND_REQUEST_ACTION.SendToSupplier ||
    confirmationAction === INBOUND_REQUEST_ACTION.AcceptSupplierProposedDate
  const showMissingEmailHint =
    canMailSupplier &&
    !supplierEmail &&
    (allowedActions.includes(INBOUND_REQUEST_ACTION.ApproveAndSend) ||
      allowedActions.includes(INBOUND_REQUEST_ACTION.SendToSupplier))

  async function reject() {
    const normalizedReason = reason.trim()
    if (!normalizedReason) {
      setReasonError('Vui lòng nhập lý do từ chối.')
      return
    }
    if (normalizedReason.length > 500) {
      setReasonError('Lý do không được vượt quá 500 ký tự.')
      return
    }
    const succeeded = await onReject(normalizedReason, selfApprovalAcknowledged)
    if (succeeded) {
      setIsRejectOpen(false)
      setReason('')
      setReasonError('')
      setSelfApprovalAcknowledged(false)
    }
  }

  async function reconcile() {
    if (!reconciliationAction) return
    if (
      reconciliationVersion !== inboundRequest.version ||
      !allowedActions.includes(reconciliationAction)
    ) {
      setReasonError(
        'Phiếu hoặc quyền đã thay đổi. Đóng hộp thoại và đối chiếu trước khi xác nhận lại.'
      )
      return
    }
    const normalizedReason = reason.trim()
    if (!normalizedReason && reconciliationAction !== INBOUND_REQUEST_ACTION.Delete) {
      setReasonError('Vui lòng nhập lý do.')
      return
    }
    const succeeded = await onReconcile(
      reconciliationAction,
      normalizedReason,
      reconciliationVersion
    )
    if (succeeded) {
      setReconciliationAction(null)
      setReason('')
      setReasonError('')
    }
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 pb-3">
      <header className="flex flex-col gap-3 border-b pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Button asChild variant="outline" size="icon">
            <Link href={APP_ROUTES.inboundRequests as Route} aria-label="Quay lại danh sách">
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-semibold">
                {inboundRequest.inboundRequestCode}
              </h1>
              <InboundRequestStatusBadge status={inboundRequest.status} />
              <SupplierResponseHint item={inboundRequest} />
            </div>
            <p className="text-muted-foreground mt-1 text-xs sm:text-sm">
              Hàng từ{' '}
              {inboundRequest.supplierName ?? inboundRequest.sourceName ?? 'Nguồn chưa xác định'}{' '}
              đến {inboundRequest.warehouseName ?? 'kho chưa xác định'}.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {allowedActions.includes(INBOUND_REQUEST_ACTION.AssignReceivingTask) &&
          onAssignReceiving ? (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={onAssignReceiving}
            >
              <UserPlus aria-hidden="true" data-icon="inline-start" />
              Phân công nhân viên
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.Update) ||
          allowedActions.includes('UpdateCode') ? (
            <Button asChild variant="outline">
              <Link href={APP_ROUTES.inboundRequestEdit(inboundRequest.id) as Route}>
                <Edit3 aria-hidden="true" />
                {allowedActions.includes(INBOUND_REQUEST_ACTION.Update)
                  ? 'Chỉnh sửa'
                  : 'Đổi mã yêu cầu'}
              </Link>
            </Button>
          ) : null}
          {canCreateDraft || allowedActions.includes(INBOUND_REQUEST_ACTION.Submit) ? (
            <Button
              type="button"
              disabled={isPending}
              onClick={() => {
                setCreationVersion(inboundRequest.version)
                setConfirmationAction(
                  canCreateDraft
                    ? INBOUND_REQUEST_ACTION.UpdateAndSelfApprove
                    : INBOUND_REQUEST_ACTION.Submit
                )
              }}
            >
              <Send aria-hidden="true" />
              {canCreateDraft ? 'Tạo' : 'Gửi duyệt'}
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.Reject) ? (
            <Button type="button" variant="outline" onClick={() => setIsRejectOpen(true)}>
              <X aria-hidden="true" />
              Từ chối
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.Withdraw) ? (
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => {
                setReason('')
                setReasonError('')
                setReconciliationVersion(inboundRequest.version)
                setReconciliationAction(INBOUND_REQUEST_ACTION.Withdraw)
              }}
            >
              <Edit3 aria-hidden="true" />
              Thu hồi để sửa
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.Delete) ? (
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => {
                setReason('')
                setReasonError('')
                setReconciliationVersion(inboundRequest.version)
                setReconciliationAction(INBOUND_REQUEST_ACTION.Delete)
              }}
            >
              <X aria-hidden="true" />
              Xóa nháp
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.Cancel) ? (
            <Button
              type="button"
              variant="destructive"
              className="border-destructive"
              onClick={() => {
                setReason('')
                setReconciliationVersion(inboundRequest.version)
                setReconciliationAction(INBOUND_REQUEST_ACTION.Cancel)
              }}
            >
              <X aria-hidden="true" />
              Hủy yêu cầu
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.CloseRemaining) ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReason('')
                setReconciliationVersion(inboundRequest.version)
                setCloseHadReceived(hasReceived)
                setReconciliationAction(INBOUND_REQUEST_ACTION.CloseRemaining)
              }}
            >
              {closeLabel}
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.Approve) ? (
            <Button
              type="button"
              variant={canMailSupplier ? 'outline' : 'default'}
              onClick={() => setConfirmationAction(INBOUND_REQUEST_ACTION.Approve)}
            >
              <Check aria-hidden="true" />
              Chỉ phê duyệt
            </Button>
          ) : null}
          {canMailSupplier && allowedActions.includes(INBOUND_REQUEST_ACTION.ApproveAndSend) ? (
            <Button
              type="button"
              disabled={!supplierEmail}
              aria-describedby={supplierEmail ? undefined : MISSING_SUPPLIER_EMAIL_HINT_ID}
              onClick={() => setConfirmationAction(INBOUND_REQUEST_ACTION.ApproveAndSend)}
            >
              <Mail aria-hidden="true" />
              Duyệt và gửi mail
            </Button>
          ) : null}
          {allowedActions.includes(INBOUND_REQUEST_ACTION.AcceptSupplierProposedDate) ? (
            <Button
              type="button"
              onClick={() =>
                setConfirmationAction(INBOUND_REQUEST_ACTION.AcceptSupplierProposedDate)
              }
            >
              <CalendarCheck aria-hidden="true" />
              Chấp nhận ngày đề xuất
            </Button>
          ) : null}
          {canMailSupplier && allowedActions.includes(INBOUND_REQUEST_ACTION.SendToSupplier) ? (
            <Button
              type="button"
              variant={hasSentToSupplier ? 'outline' : 'default'}
              disabled={!supplierEmail}
              aria-describedby={supplierEmail ? undefined : MISSING_SUPPLIER_EMAIL_HINT_ID}
              onClick={() => setConfirmationAction(INBOUND_REQUEST_ACTION.SendToSupplier)}
            >
              <Mail aria-hidden="true" />
              {hasSentToSupplier ? 'Gửi lại mail' : 'Gửi mail nhà cung cấp'}
            </Button>
          ) : null}
        </div>
      </header>

      {showMissingEmailHint ? (
        <p
          id={MISSING_SUPPLIER_EMAIL_HINT_ID}
          className="text-muted-foreground -mt-2 text-xs"
          role="note"
        >
          Nhà cung cấp chưa có email nên chưa thể gửi mail đơn hàng. Hãy cập nhật email của nhà cung
          cấp trước.
        </p>
      ) : null}

      <InboundRequestOverview request={inboundRequest} />

      <InboundRequestLines lines={inboundRequest.lines} />

      <section
        className="bg-card rounded-lg border p-4 sm:p-5"
        aria-labelledby="inbound-request-history"
      >
        <header className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 id="inbound-request-history" className="text-base font-semibold">
              Lịch sử xử lý
            </h2>
            <p className="text-muted-foreground mt-1 text-xs">
              Các hoạt động trên yêu cầu và phiếu nhận hàng liên quan
            </p>
          </div>
          <span className="bg-muted text-muted-foreground shrink-0 rounded-sm px-2 py-1 text-xs font-medium">
            {inboundRequest.history.length} hoạt động
          </span>
        </header>
        <LifecycleTimeline
          events={inboundRequest.history.slice(historyOffset, historyOffset + HISTORY_PAGE_SIZE)}
          actionLabels={{ ...INBOUND_REQUEST_HISTORY_ACTION_LABELS, CloseRemaining: closeLabel }}
          reasonLabels={INBOUND_REQUEST_HISTORY_REASON_LABELS}
        />
        {inboundRequest.history.length > HISTORY_PAGE_SIZE && (
          <OperationalPagination
            page={visibleHistoryPage}
            pageSize={HISTORY_PAGE_SIZE}
            totalCount={inboundRequest.history.length}
            density="compact"
            onPageChange={setHistoryPage}
          />
        )}
      </section>

      <AlertDialog
        open={Boolean(confirmationAction)}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmationAction(null)
            setSelfApprovalAcknowledged(false)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmationCopy.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmationCopy.description}</AlertDialogDescription>
          </AlertDialogHeader>
          {selfApprovalRequired && !skipsSelfApproval ? (
            <label className="flex items-start gap-3 text-sm">
              <Checkbox
                checked={selfApprovalAcknowledged}
                onCheckedChange={(checked) => setSelfApprovalAcknowledged(checked === true)}
              />
              Tôi xác nhận đang tự phê duyệt yêu cầu do chính mình lập hoặc gửi.
            </label>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={
                isPending ||
                (selfApprovalRequired && !skipsSelfApproval && !selfApprovalAcknowledged)
              }
              onClick={(event) => {
                event.preventDefault()
                void confirmAction()
              }}
            >
              {confirmationAction === INBOUND_REQUEST_ACTION.UpdateAndSelfApprove
                ? 'Tạo'
                : 'Xác nhận'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={isRejectOpen}
        onOpenChange={(open) => {
          setIsRejectOpen(open)
          if (!open) setSelfApprovalAcknowledged(false)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Từ chối yêu cầu nhập kho</DialogTitle>
            <DialogDescription>
              Nêu rõ nội dung cần chỉnh sửa để người tạo cập nhật đơn.
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={Boolean(reasonError)}>
            <FieldLabel htmlFor="inbound-request-rejection-reason">Lý do</FieldLabel>
            <Textarea
              id="inbound-request-rejection-reason"
              value={reason}
              maxLength={500}
              aria-invalid={Boolean(reasonError)}
              onChange={(event) => {
                setReason(event.target.value)
                setReasonError('')
              }}
            />
            <FieldError>{reasonError}</FieldError>
          </Field>
          {selfApprovalRequired ? (
            <label className="flex items-start gap-3 text-sm">
              <Checkbox
                checked={selfApprovalAcknowledged}
                onCheckedChange={(checked) => setSelfApprovalAcknowledged(checked === true)}
              />
              Tôi xác nhận đang tự từ chối yêu cầu do chính mình lập hoặc gửi.
            </label>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setIsRejectOpen(false)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isPending || (selfApprovalRequired && !selfApprovalAcknowledged)}
              onClick={() => void reject()}
            >
              Từ chối đơn
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reconciliationAction)}
        onOpenChange={(open) => {
          if (isPending) return
          if (!open) {
            setReconciliationAction(null)
            setReason('')
            setReasonError('')
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{reconciliationCopy.title}</DialogTitle>
            <DialogDescription>{reconciliationCopy.description}</DialogDescription>
          </DialogHeader>
          {reconciliationAction !== INBOUND_REQUEST_ACTION.Delete ? (
            <Field data-invalid={Boolean(reasonError)}>
              <FieldLabel htmlFor="inbound-reconciliation-reason">Lý do</FieldLabel>
              <Textarea
                id="inbound-reconciliation-reason"
                value={reason}
                maxLength={500}
                aria-invalid={Boolean(reasonError)}
                onChange={(event) => {
                  setReason(event.target.value)
                  setReasonError('')
                }}
              />
              <FieldError>{reasonError}</FieldError>
            </Field>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setReconciliationAction(null)}
            >
              Quay lại
            </Button>
            <Button
              type="button"
              variant={
                reconciliationAction === INBOUND_REQUEST_ACTION.Cancel ? 'destructive' : 'default'
              }
              disabled={
                isPending ||
                (reconciliationAction !== INBOUND_REQUEST_ACTION.Delete && !reason.trim())
              }
              onClick={() => void reconcile()}
            >
              Xác nhận
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function getConfirmationCopy(
  action: InboundRequestAction | null,
  supplierEmail: string | null,
  supplierProposedDate: string | null
) {
  const mailNote = `Email kèm file PDF và nút xác nhận đơn sẽ được gửi tới ${supplierEmail ?? 'nhà cung cấp'}, đồng thời CC người tạo và người duyệt. Liên kết trong email gửi trước (nếu có) sẽ hết hiệu lực.`
  switch (action) {
    case INBOUND_REQUEST_ACTION.UpdateAndSelfApprove:
      return {
        title: 'Tạo yêu cầu nhập kho?',
        description: 'Bản nháp sẽ được hoàn tất và tự phê duyệt để tổ chức nhận hàng.',
      }
    case INBOUND_REQUEST_ACTION.Approve:
      return {
        title: 'Phê duyệt yêu cầu nhập kho?',
        description: 'Yêu cầu nhập kho sẽ chuyển sang trạng thái sẵn sàng nhận hàng.',
      }
    case INBOUND_REQUEST_ACTION.ApproveAndSend:
      return {
        title: 'Phê duyệt và gửi mail cho nhà cung cấp?',
        description: `Yêu cầu sẽ được phê duyệt. ${mailNote} Nếu gửi mail lỗi, yêu cầu vẫn được duyệt và bạn có thể gửi lại.`,
      }
    case INBOUND_REQUEST_ACTION.SendToSupplier:
      return {
        title: 'Gửi mail cho nhà cung cấp?',
        description: mailNote,
      }
    case INBOUND_REQUEST_ACTION.AcceptSupplierProposedDate:
      return {
        title: 'Chấp nhận ngày giao nhà cung cấp đề xuất?',
        description: `Ngày nhận hàng dự kiến sẽ đổi thành ${formatOperationalDate(supplierProposedDate)} và nhà cung cấp sẽ nhận email thông báo.`,
      }
    default:
      return {
        title: 'Gửi yêu cầu nhập kho để duyệt?',
        description: 'Sau khi gửi, bạn không thể chỉnh sửa cho đến khi đơn được trả lại.',
      }
  }
}

'use client'

import { PackageCheck } from 'lucide-react'
import { StagingPointChoice } from '@/features/warehouse/components/StagingPointChoice'
import {
  OperationalEmptyState,
  OperationalErrorState,
  OperationalLoadingState,
} from '@/components/operations/OperationalState'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { P } from '@/config/permissionCodes'
import { formatQuantity } from '@/features/inbound-request/utils/inbound-request-format'
import {
  PickEntryWorkspace,
  PickLineCard,
  PickEscalateDialog,
  TransferPickLinesTable,
  PickSwitchDialog,
  ReturnPickDialog,
  TransferWorkHeader,
} from '../components/TransferWork'
import {
  MissingPermissionNotice,
  TransferChangedBanner,
  TransferConfirmDialog,
  TransferUnsavedChanges,
} from '../components/TransferShared'
import { useTransferPickSheetQuery } from '../hooks/use-transfer-fulfillment'
import { useTransferPickActions } from '../hooks/use-transfer-pick-actions'
import { FormDraftNotice } from '@/components/forms/FormDraftNotice'
import { useTransferRealtime } from '../hooks/use-transfer-realtime'
import { useTransferViewer } from '../hooks/use-transfer-viewer'
import { useTransferQuery } from '../hooks/use-transfers'
import { getShipmentCapabilities } from '../utils/transfer-capabilities'

interface TransferPickTaskPageProps {
  readonly transferId: string
  readonly shipmentId: string
}

export default function TransferPickTaskPage({
  transferId,
  shipmentId,
}: TransferPickTaskPageProps) {
  const { viewer, isReady } = useTransferViewer()
  const sheetQuery = useTransferPickSheetQuery(transferId, shipmentId)
  const sheet = sheetQuery.data
  const detailQuery = useTransferQuery(transferId)
  const transfer = detailQuery.data
  const shipment = transfer?.shipments?.find((row) => row.id === shipmentId)
  // Nhân viên có thể đang nhập số lượng dở: chỉ báo thay đổi, không tải đè lên màn hình.
  const realtime = useTransferRealtime({ transferId, autoRefresh: false })
  const suggestedStagingSlotId =
    sheet?.outboundStagingSlotId ?? sheet?.stagingPoints?.suggestedSlotId ?? ''
  const staged = (sheet?.outboundStagingFlowVersion ?? 0) > 0

  const isPicking = sheet?.shipmentStatus === 'Picking'
  const hasPickPermission = viewer.permissions.includes(P.TRANSFERS_PICK)
  const canAct = Boolean(
    isReady &&
    !detailQuery.isError &&
    shipment &&
    isPicking &&
    getShipmentCapabilities(viewer, shipment, transfer).canOpenPick
  )
  const actions = useTransferPickActions(
    transferId,
    shipmentId,
    sheet,
    suggestedStagingSlotId,
    canAct
  )
  const stagingSlotId = actions.staging.slotId
  const validStaging =
    !staged || Boolean(sheet?.stagingPoints?.items.some((point) => point.slotId === stagingSlotId))
  const draftBlocked = !!actions.contentDraft && actions.contentDraft.phase !== 'ready'
  const lines = sheet?.lines ?? []
  const blockers = {
    pendingManager: lines.filter((line) => line.status === 'PendingManager').length,
    missing: lines.filter((line) => line.remainingQuantity > 0).length,
    surplus: lines.filter((line) => line.pendingReturnQuantity > 0).length,
  }
  const canDispatch =
    canAct &&
    lines.length > 0 &&
    blockers.pendingManager === 0 &&
    blockers.missing === 0 &&
    blockers.surplus === 0
  const totalPicked = lines.reduce((total, line) => total + line.pickedQuantity, 0)

  async function reload() {
    const [fresh, freshDetail] = await Promise.all([sheetQuery.refetch(), detailQuery.refetch()])
    if (fresh.data && !fresh.isError && !freshDetail.isError) {
      actions.entry.acceptFresh()
      realtime.dismiss()
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col gap-3">
      {actions.contentDraft && <FormDraftNotice draft={actions.contentDraft} />}
      {sheet ? (
        <TransferWorkHeader
          heading="Lấy hàng điều chuyển"
          transferId={transferId}
          transferCode={sheet.transferCode}
          shipmentNumber={sheet.shipmentNumber}
          shipmentStatus={sheet.shipmentStatus}
          route={`${sheet.sourceWarehouseName} → ${sheet.destinationWarehouseName}`}
        />
      ) : null}
      {realtime.hasPendingChange ? (
        <TransferChangedBanner onReload={() => void reload()} onDismiss={realtime.dismiss} />
      ) : null}
      {actions.entry.needsRefresh && !actions.entry.isPending ? (
        <Alert role="status">
          <AlertDescription>
            Lượt lấy đã được ghi nhận nhưng chưa tải được số lượng mới. Tải lại phiếu trước khi tiếp
            tục.
            <Button variant="outline" size="sm" onClick={() => void reload()}>
              Tải lại phiếu
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        data-slot="transfer-scroll"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
      >
        {staged && sheet?.stagingPoints && (
          <div className="shrink-0">
            <StagingPointChoice
              id="transfer-outbound-staging"
              className="bg-card"
              title="Đưa hàng tới điểm chờ xuất"
              points={sheet.stagingPoints}
              value={stagingSlotId}
              frozen={Boolean(sheet.outboundStagingSlotId)}
              disabled={!canAct || actions.complete.isPending}
              onChange={actions.staging.choose}
            />
          </div>
        )}
        {!isReady || sheetQuery.isLoading || detailQuery.isLoading ? (
          <OperationalLoadingState rows={3} />
        ) : sheetQuery.isError || detailQuery.isError || !sheet || !shipment ? (
          <OperationalErrorState
            title="Không thể tải phiếu lấy hàng"
            onRetry={() => void reload()}
          />
        ) : lines.length === 0 ? (
          <OperationalEmptyState
            title="Đợt xuất không còn hàng cần lấy"
            description="Quản lý có thể đã giảm hoặc hủy đợt này."
          />
        ) : (
          <div className="flex shrink-0 flex-col gap-3 pb-3 lg:min-h-0 lg:flex-1">
            {isPicking && !hasPickPermission ? (
              <MissingPermissionNotice action="lấy hàng điều chuyển" />
            ) : isPicking && !canAct ? (
              <p className="text-muted-foreground text-sm" role="status">
                Chỉ xem: công việc này chưa được giao cho bạn hoặc bạn không có quyền thao tác tại
                kho nguồn.
              </p>
            ) : null}
            {sheet?.shipmentStatus === 'ReadyToDispatch' ? (
              <p className="text-muted-foreground text-sm" role="status">
                Đã lấy xong và đang chờ xe rời kho. Quản lý kho sẽ xác nhận xuất kho.
              </p>
            ) : !isPicking ? (
              <p className="text-muted-foreground text-sm" role="status">
                Đợt này không còn ở trạng thái lấy hàng nên chỉ xem được.
              </p>
            ) : null}
            <div className="flex flex-col gap-3 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(20rem,1fr)]">
              {canAct ? (
                <div
                  data-scrollbar="slim"
                  className="min-w-0 shrink-0 lg:order-last lg:min-h-0 lg:overflow-y-auto"
                >
                  {actions.entry.line ? (
                    <div className="mb-3 lg:hidden" aria-label="Hàng và vị trí đang lấy">
                      <PickLineCard
                        line={actions.entry.line}
                        canAct={
                          canAct &&
                          !actions.entry.isPending &&
                          !actions.entry.uncertain &&
                          !actions.entry.needsRefresh &&
                          !realtime.hasPendingChange
                        }
                        onPick={actions.entry.open}
                        onSwitch={actions.switch.open}
                        onEscalate={actions.escalate.open}
                        onReturn={actions.returnPick.open}
                      />
                    </div>
                  ) : null}
                  <fieldset
                    className="min-w-0 border-0 p-0"
                    disabled={draftBlocked && !actions.entry.uncertain}
                  >
                    <PickEntryWorkspace
                      line={actions.entry.line}
                      scan={actions.entry.scan}
                      quantity={actions.entry.quantity}
                      maximumQuantity={actions.entry.maximumQuantity}
                      quantityError={actions.entry.quantityError}
                      isPending={actions.entry.isPending}
                      uncertain={actions.entry.uncertain}
                      eachUnit={actions.entry.eachUnit}
                      onScanSlot={actions.entry.scanSlot}
                      onScanProduct={actions.entry.scanProduct}
                      onQuantityChange={actions.entry.changeQuantity}
                      onUseAlternative={actions.entry.useAlternative}
                      onRescan={actions.entry.rescan}
                      onConfirm={() => void actions.entry.confirm()}
                    />
                  </fieldset>
                </div>
              ) : null}
              <TransferPickLinesTable
                lines={lines}
                selectedId={actions.entry.line?.lineId}
                canAct={canAct && !draftBlocked}
                busy={
                  actions.entry.isPending ||
                  actions.entry.uncertain ||
                  actions.entry.needsRefresh ||
                  realtime.hasPendingChange
                }
                onPick={actions.entry.open}
                onSwitch={(target) => actions.switch.open(target)}
                onEscalate={actions.escalate.open}
                onReturn={actions.returnPick.open}
              />
            </div>
          </div>
        )}
      </div>

      {canAct ? (
        <footer className="bg-background shrink-0 border-t pt-3">
          {!canDispatch ? (
            <p className="text-muted-foreground mb-2 text-xs" role="status">
              {blockers.pendingManager > 0
                ? `${blockers.pendingManager} dòng đang chờ quản lý xử lý. `
                : ''}
              {blockers.missing > 0 ? `${blockers.missing} dòng chưa lấy đủ. ` : ''}
              {blockers.surplus > 0 ? `${blockers.surplus} dòng lấy dư cần trả về vị trí. ` : ''}
              Hoàn tất các dòng trên để hoàn tất lấy hàng.
            </p>
          ) : null}
          <Button
            type="button"
            className="h-12 w-full text-base"
            disabled={
              !canDispatch ||
              !validStaging ||
              draftBlocked ||
              actions.complete.isPending ||
              actions.entry.isPending ||
              actions.entry.uncertain ||
              actions.entry.needsRefresh
            }
            onClick={staged ? () => void actions.complete.confirm() : actions.complete.open}
          >
            <PackageCheck aria-hidden="true" />
            Hoàn tất lấy hàng
          </Button>
        </footer>
      ) : null}

      <PickSwitchDialog
        line={actions.switch.line}
        form={actions.switch.form}
        recovery={actions.switch.recovery}
        alternatives={actions.switch.alternatives}
        isLoadingAlternatives={actions.alternativesLoading}
        isNonFefo={actions.switch.isNonFefo}
        isPending={actions.switch.isPending}
        onOpenChange={actions.switch.onOpenChange}
        onSubmit={(values) => void actions.switch.submit(values)}
      />
      <PickEscalateDialog
        line={actions.escalate.line}
        form={actions.escalate.form}
        recovery={actions.escalate.recovery}
        isPending={actions.escalate.isPending}
        onOpenChange={actions.escalate.onOpenChange}
        onSubmit={(values) => void actions.escalate.submit(values)}
      />
      <ReturnPickDialog
        line={actions.returnPick.line}
        form={actions.returnPick.form}
        recovery={actions.returnPick.recovery}
        picks={actions.returnPick.picks}
        scannedSlotError={actions.returnPick.scanError}
        isPending={actions.returnPick.isPending}
        onScanSlot={actions.returnPick.scanSlot}
        onOpenChange={actions.returnPick.onOpenChange}
        onSubmit={(values) => void actions.returnPick.submit(values)}
      />
      <TransferConfirmDialog
        open={actions.complete.isOpen}
        title="Hoàn tất lấy hàng?"
        description={
          <p>
            Bạn đã lấy đủ <strong>{formatQuantity(totalPicked)}</strong> đơn vị (ĐVT chính) của{' '}
            {lines.length} dòng. Hàng chuyển sang trạng thái chờ xuất; tồn kho chỉ bị trừ khi quản
            lý xác nhận xe đã rời kho.
          </p>
        }
        confirmLabel="Hoàn tất lấy hàng"
        pendingLabel="Đang xử lý…"
        isPending={actions.complete.isPending}
        onOpenChange={actions.complete.onOpenChange}
        onConfirm={() => void actions.complete.confirm()}
      />
      <TransferUnsavedChanges
        dirty={actions.entry.uncertain}
        busy={
          actions.entry.isPending ||
          actions.switch.isPending ||
          actions.escalate.isPending ||
          actions.returnPick.isPending ||
          actions.complete.isPending
        }
      />
    </div>
  )
}

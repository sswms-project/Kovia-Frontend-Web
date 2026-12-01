'use client'

import { useState } from 'react'
import { PdfExportButton } from '@/components/documents/PdfExportButton'
import { organizationService } from '@/features/organization/services/organization.service'
import type { StockIssueManualSourceDraft } from '../types/stock-issue.types'

import {
  OperationalErrorState,
  OperationalLoadingState,
} from '@/components/operations/OperationalState'
import { StockIssueRequestDetail } from '../components/StockIssueRequestDetailPage'
import { StockIssueWorkflowDialogs } from '../components/StockIssueWorkflow'
import { useStockIssueRequestQuery } from '../hooks/use-stock-issue-requests'
import { useStockIssueRealtime } from '../hooks/use-stock-issue-realtime'
import { useStockIssueWorkflow } from '../hooks/use-stock-issue-workflow'
import { CrossDockSection } from '../components/CrossDockPanel'
import {
  useStockIssueEditingActions,
  useWithdrawStockIssue,
} from '../hooks/use-stock-issue-editing'
import { ReturnDocumentActionDialog } from '@/components/operations/ReturnDocumentActions'
import { Button } from '@/components/ui/button'
import { RotateCcw } from 'lucide-react'

export default function StockIssueRequestDetailPage({
  stockIssueRequestId,
}: {
  readonly stockIssueRequestId: string
}) {
  const detailQuery = useStockIssueRequestQuery(stockIssueRequestId)
  useStockIssueRealtime(stockIssueRequestId, true, detailQuery.data?.warehouseId)
  const order = detailQuery.data
  const actions = useStockIssueEditingActions(stockIssueRequestId)
  const withdraw = useWithdrawStockIssue(order)
  const [manualSources, setManualSources] = useState<StockIssueManualSourceDraft | null>(null)
  const workflow = useStockIssueWorkflow(order?.warehouseId, manualSources, () =>
    setManualSources(null)
  )

  if (detailQuery.isLoading) return <OperationalLoadingState rows={8} />
  if (!order || (detailQuery.isError && [401, 403, 404].includes(detailQuery.error.statusCode)))
    return (
      <OperationalErrorState
        title="Không thể tải chi tiết yêu cầu xuất kho"
        onRetry={() => void detailQuery.refetch()}
      />
    )

  return (
    <div className="min-w-0 shrink-0 pb-3">
      {detailQuery.isError && (
        <p role="alert" className="text-destructive mb-3">
          Chưa tải lại được phiếu. Dữ liệu đang nhập được giữ nguyên; tải lại trước khi thao tác
          tiếp.
        </p>
      )}
      <StockIssueRequestDetail
        canEdit={actions.data?.allowedActions.includes('Update') ?? false}
        editingActions={
          <>
            <PdfExportButton
              disabled={order.status === 'Cancelled' || detailQuery.isFetching}
              prepare={async (fontFamily) => {
                const result = await detailQuery.refetch()
                if (result.isError || !result.data)
                  throw new Error('Không thể kiểm tra dữ liệu mới nhất. Vui lòng thử lại.')
                const snapshot = result.data
                // Users without organization:view still get the PDF, with blank issuer lines.
                const organization = await organizationService
                  .getOrganization()
                  .then((response) => response.data)
                  .catch(() => null)
                const { StockIssuePdfDocument } =
                  await import('../components/StockIssueRequestDetailPage/StockIssuePdfDocument')
                const draft = snapshot.status !== 'Dispatched'
                return {
                  document: (
                    <StockIssuePdfDocument
                      order={snapshot}
                      fontFamily={fontFamily}
                      issuer={
                        organization && {
                          name: organization.tenantName,
                          address: organization.address,
                          taxCode: organization.taxCode,
                        }
                      }
                    />
                  ),
                  fileName: `Phiếu xuất kho - ${snapshot.stockIssueRequestCode}${draft ? ' - Bản nháp' : ''}.pdf`,
                  draft,
                }
              }}
            />
            {actions.data?.allowedActions.includes('Withdraw') ? (
              <Button
                variant="outline"
                disabled={actions.isFetching || withdraw.dialog.isPending}
                onClick={withdraw.open}
              >
                <RotateCcw /> Thu hồi để sửa
              </Button>
            ) : null}
          </>
        }
        order={order}
        capabilities={workflow.capabilities}
        handlers={workflow.handlers}
        pickerOptions={workflow.pickerOptions}
        isAssigningPicker={workflow.isAssigningPicker}
        isRemovingPick={workflow.isRemovingPick}
        onAssignPicker={(staffId) => void workflow.assignPicker(order, staffId)}
        onRemovePickDetail={(pickDetailId) =>
          void workflow.removePickDetail(order.id, pickDetailId)
        }
        pickingPlan={
          <CrossDockSection order={order} draft={manualSources} onDraft={setManualSources} />
        }
      />
      <StockIssueWorkflowDialogs workflow={workflow} />
      <ReturnDocumentActionDialog
        {...withdraw.dialog}
        description="Yêu cầu về Chờ xử lý để sửa. Lượng giữ riêng của yêu cầu được nhả, nhân viên không tiếp tục lấy theo phân công cũ. Sau khi sửa cần giao việc lại."
      />
    </div>
  )
}

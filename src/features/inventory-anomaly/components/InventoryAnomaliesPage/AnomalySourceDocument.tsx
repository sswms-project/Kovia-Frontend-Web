import type { Route } from 'next'
import Link from 'next/link'
import { APP_ROUTES } from '@/routes/app-routes'
import {
  formatReferenceId,
  formatStockMovementReference,
} from '@/features/inventory/utils/stock-movement-format'
import type { InventoryAnomaly } from '../../types/inventory-anomaly.types'

const documentRoutes: Record<string, (id: string) => string> = {
  GoodsReceipt: APP_ROUTES.goodsReceiptDetail,
  StockIssueRequest: APP_ROUTES.stockIssueRequestDetail,
  StockTransfer: APP_ROUTES.transferDetail,
  StockAdjustment: APP_ROUTES.stockAdjustmentDetail,
  StockAdjustmentVoucher: APP_ROUTES.stockAdjustmentVoucherDetail,
  CycleCount: APP_ROUTES.cycleCountDetail,
  OpeningStockRecord: (id) => `${APP_ROUTES.inventoryOpeningStocks}/${id}`,
  GoodsReturnRequest: APP_ROUTES.goodsReturnRequestDetail,
  SupplierReturnRequest: APP_ROUTES.supplierReturnDetail,
}

export function AnomalySourceDocument({
  anomaly,
}: {
  readonly anomaly: Pick<InventoryAnomaly, 'referenceType' | 'referenceId' | 'sourceDocument'>
}) {
  const document = anomaly.sourceDocument
  const href = document && documentRoutes[document.type]?.(document.id)

  return (
    <div className="space-y-1">
      <span>{formatStockMovementReference(anomaly.referenceType)} </span>
      {href && document ? (
        <Link
          href={href as Route}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2 hover:no-underline"
          aria-label={`Xem chứng từ ${document.code || 'gốc'} (mở tab mới)`}
        >
          {document.code || 'Xem chứng từ gốc'}
        </Link>
      ) : (
        <>
          <span className="text-muted-foreground font-mono text-xs" title={anomaly.referenceId}>
            {formatReferenceId(anomaly.referenceId)}
          </span>
          <p className="text-muted-foreground text-xs">Không có liên kết chứng từ gốc.</p>
        </>
      )}
    </div>
  )
}

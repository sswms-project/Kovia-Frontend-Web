import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { AnomalySourceDocument } from './AnomalySourceDocument'

afterEach(cleanup)

it.each([
  ['GoodsReceiptItem', 'GoodsReceipt', 'PN002157', '/inbound/receipts/parent-id'],
  ['StockIssuePickDetail', 'StockIssueRequest', 'XK005255', '/stock-issue-requests/parent-id'],
  ['StockTransferItem', 'StockTransfer', 'DC001', '/transfers/parent-id'],
  [
    'StockAdjustment',
    'StockAdjustmentVoucher',
    'DC002',
    '/inventory/stock-adjustments/vouchers/parent-id',
  ],
  ['OpeningStockRecord', 'OpeningStockRecord', 'TD001', '/inventory/opening-stocks/parent-id'],
  ['GoodsReturnRequestItem', 'GoodsReturnRequest', 'TH001', '/goods-return-requests/parent-id'],
  ['SupplierReturnItem', 'SupplierReturnRequest', 'TNCC001', '/supplier-returns/parent-id'],
])('opens the parent of %s without losing the review panel', (referenceType, type, code, href) => {
  render(
    <AnomalySourceDocument
      anomaly={{
        referenceType,
        referenceId: 'line-id',
        sourceDocument: { id: 'parent-id', type, code },
      }}
    />
  )
  const link = screen.getByRole('link', { name: `Xem chứng từ ${code} (mở tab mới)` })
  expect(link).toHaveAttribute('href', href)
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
})

it.each([null, undefined, { id: 'unknown', type: 'FutureDocument', code: 'UNKNOWN' }])(
  'does not fabricate a route for an unavailable source %s',
  (sourceDocument) => {
    render(
      <AnomalySourceDocument
        anomaly={{ referenceType: 'QA_SIMULATED', referenceId: 'synthetic-id', sourceDocument }}
      />
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Không có liên kết chứng từ gốc.')).toBeInTheDocument()
  }
)

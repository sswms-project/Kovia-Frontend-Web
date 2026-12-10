import type { Route } from 'next'
import Link from 'next/link'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { STOCK_ISSUE_REQUEST_STATUS_LABELS } from '@/features/stock-issue/utils/stock-issue-format'
import { SUPPLIER_RETURN_STATUS_LABELS } from '@/features/supplier-return/utils/supplier-return-format'
import { TRANSFER_STATUS_LABELS } from '@/features/transfer/utils/transfer-format'
import { APP_ROUTES } from '@/routes/app-routes'
import type { ProductLotAffectedDocument, ProductLotImpact } from '../../types/product.types'

const quantityFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })

function describeDocument(document: ProductLotAffectedDocument) {
  switch (document.documentType) {
    case 'StockIssueRequest':
      return {
        type: 'Xuất kho',
        status: STOCK_ISSUE_REQUEST_STATUS_LABELS[document.status],
        href: APP_ROUTES.stockIssueRequestDetail(document.documentId) as Route,
      }
    case 'StockTransfer':
      return {
        type: 'Chuyển kho',
        status: TRANSFER_STATUS_LABELS[document.status],
        href: APP_ROUTES.transferDetail(document.documentId),
      }
    case 'SupplierReturnRequest':
      return {
        type: 'Trả nhà cung cấp',
        status: SUPPLIER_RETURN_STATUS_LABELS[document.status],
        href: APP_ROUTES.supplierReturnDetail(document.documentId) as Route,
      }
  }
}

export function ProductLotImpactSection({ impact }: { readonly impact: ProductLotImpact }) {
  return (
    <section className="bg-muted/30 space-y-3 border p-4">
      <div>
        <h3 className="text-sm font-semibold">Ảnh hưởng của lô {impact.lotNumber}</h3>
        <p className="text-muted-foreground text-xs">
          Tồn và chứng từ đang giữ hàng trong các kho bạn được xem.
        </p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Kho</TableHead>
            <TableHead className="text-right">Tồn</TableHead>
            <TableHead className="text-right">Đang giữ</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {impact.warehouses.map((warehouse) => (
            <TableRow key={warehouse.warehouseId}>
              <TableCell>{warehouse.warehouseName}</TableCell>
              <TableCell className="text-right tabular-nums">
                {quantityFormatter.format(warehouse.quantityOnHand)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {quantityFormatter.format(warehouse.reservedQuantity)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div>
        <p className="text-xs font-semibold">Chứng từ đang giữ hàng của lô</p>
        {impact.affectedDocuments.length === 0 ? (
          <p className="text-muted-foreground mt-1 text-xs">Không có chứng từ nào đang giữ.</p>
        ) : (
          <ul className="mt-1 space-y-1 text-xs">
            {impact.affectedDocuments.map((document) => {
              const { type, status, href } = describeDocument(document)
              return (
                <li
                  key={`${document.documentId}-${document.warehouseName}`}
                  className="flex flex-wrap gap-x-2"
                >
                  <Link href={href} className="font-mono underline">
                    {document.documentCode}
                  </Link>
                  <span>{type}</span>
                  <span>{status}</span>
                  <span>{document.warehouseName}</span>
                  <span>Giữ {quantityFormatter.format(document.quantity)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}

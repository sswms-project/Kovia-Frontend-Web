import { OperationalDateSort } from '@/components/operations/OperationalDateSort'
import type { OrderType } from '@/types/api'
import type { ReactNode } from 'react'
import { Check, Eye, RefreshCw, Search } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import {
  OperationalEmptyState,
  OperationalErrorState,
  OperationalLoadingState,
} from '@/components/operations/OperationalState'
import { OperationalPagination } from '@/components/operations/OperationalPagination'
import { OperationalListPanel } from '@/components/operations/OperationalListPanel'
import { OperationalDateRangeFilter } from '@/components/operations/OperationalDateRangeFilter'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { APP_ROUTES } from '@/routes/app-routes'
import type { GoodsReceiptStatus, GoodsReceiptSummary } from '../../types/inbound.types'
import { INBOUND_STATUS_LABELS } from '../../utils/inbound-format'
import {
  formatOperationalDateTime,
  formatQuantity,
} from '@/features/inbound-request/utils/inbound-request-format'
import { InboundStatusBadge } from '../InboundWorkspace'
import {
  OperationalCellStack,
  OperationalQuantityProgress,
} from '@/components/operations/OperationalCells'
import { goodsPreviewInteractions } from '../../utils/goods-preview-interactions'
import { TaskAssigneeCell } from '../TaskAssignment'

interface ReceiptDirectoryProps {
  readonly previewId?: string
  readonly onPreview?: (item: GoodsReceiptSummary, open?: boolean) => void
  readonly previewAction?: ReactNode
  readonly items: readonly GoodsReceiptSummary[]
  readonly totalCount: number
  readonly page: number
  readonly pageSize: number
  readonly searchText: string
  readonly status: GoodsReceiptStatus | ''
  readonly createdFrom: string
  readonly createdTo: string
  readonly sortDirection: OrderType
  readonly onSortDirectionChange: (value: OrderType) => void
  readonly isLoading: boolean
  readonly isFetching: boolean
  readonly isError: boolean
  readonly canApprove: boolean
  readonly isApproving: boolean
  readonly onSearchChange: (value: string) => void
  readonly onStatusChange: (value: GoodsReceiptStatus | '') => void
  readonly onCreatedFromChange: (value: string) => void
  readonly onCreatedToChange: (value: string) => void
  readonly onPageChange: (page: number) => void
  readonly onPageSizeChange: (pageSize: number) => void
  readonly warehouseFilter?: ReactNode
  readonly exportAction?: ReactNode
  readonly onRetry: () => void
  readonly onApprove: (item: GoodsReceiptSummary) => void
}

export function ReceiptDirectory({
  previewId,
  onPreview,
  previewAction,
  items,
  totalCount,
  page,
  pageSize,
  searchText,
  status,
  createdFrom,
  createdTo,
  sortDirection,
  onSortDirectionChange,
  isLoading,
  isFetching,
  isError,
  canApprove,
  isApproving,
  onSearchChange,
  onStatusChange,
  onCreatedFromChange,
  onCreatedToChange,
  onPageChange,
  onPageSizeChange,
  onRetry,
  exportAction,
  warehouseFilter,
  onApprove,
}: ReceiptDirectoryProps) {
  return (
    <OperationalListPanel aria-label="Danh sách phiếu nhận hàng">
      <div className="flex shrink-0 flex-col gap-3 border-b p-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold">Danh sách phiếu nhận hàng</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="min-w-0 flex-1 basis-full sm:w-64 sm:basis-auto">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Tìm phiếu nhận hàng"
              placeholder="Tìm mã phiếu, mã yêu cầu…"
              value={searchText}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </InputGroup>
          <NativeSelect
            aria-label="Lọc trạng thái phiếu nhận hàng"
            value={status}
            onChange={(event) => onStatusChange(event.target.value as GoodsReceiptStatus | '')}
          >
            <NativeSelectOption value="">Tất cả trạng thái</NativeSelectOption>
            {Object.entries(INBOUND_STATUS_LABELS).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <OperationalDateSort value={sortDirection} onChange={onSortDirectionChange} />
          <OperationalDateRangeFilter
            label="ngày tạo"
            withTime
            from={createdFrom}
            to={createdTo}
            onChange={({ from, to }) => {
              onCreatedFromChange(from)
              onCreatedToChange(to)
            }}
          />
          {warehouseFilter}
          {previewAction}
          {exportAction}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Tải lại"
                onClick={onRetry}
              >
                <RefreshCw
                  className={cn('text-primary', isFetching && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Tải lại</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {isLoading ? (
        <OperationalLoadingState />
      ) : isError ? (
        <OperationalErrorState title="Không thể tải phiếu nhận hàng" onRetry={onRetry} />
      ) : items.length === 0 ? (
        <OperationalEmptyState
          title="Chưa có phiếu nhận hàng phù hợp"
          description="Phiếu nhận hàng được lưu sẽ xuất hiện tại đây."
        />
      ) : (
        <>
          <ItemGroup data-slot="operational-list-body" className="gap-0 md:hidden">
            {items.map((item) => (
              <Item
                key={item.id}
                {...goodsPreviewInteractions(
                  onPreview ? () => onPreview(item) : undefined,
                  previewId === item.id,
                  'border-b last:border-b-0'
                )}
              >
                <ItemContent>
                  <ItemTitle className="flex flex-wrap items-center gap-2">
                    <Link
                      href={APP_ROUTES.goodsReceiptDetail(item.id) as Route}
                      className="font-mono font-semibold underline-offset-4 hover:underline focus-visible:underline"
                    >
                      {item.receiptCode}
                    </Link>
                    <InboundStatusBadge status={item.status} />
                  </ItemTitle>
                  <ItemDescription>
                    {item.inboundRequestCode ??
                      (item.inboundRequestId
                        ? 'Không đọc được mã yêu cầu nhập'
                        : 'Nhận hàng trực tiếp')}{' '}
                    · {item.warehouseName}
                  </ItemDescription>
                  <ItemDescription>
                    {item.lineCount} mặt hàng · Tạo lúc {formatOperationalDateTime(item.createdAt)}
                  </ItemDescription>
                  <ItemDescription>
                    Nhận {formatQuantity(item.receivedQuantity)} · Hỏng{' '}
                    {formatQuantity(item.damagedQuantity)} · Đã cất{' '}
                    {formatQuantity(item.putAwayQuantity)}
                  </ItemDescription>
                  {item.putAwayAssignedToName && (
                    <div className="mt-1">
                      <TaskAssigneeCell
                        assigneeName={item.putAwayAssignedToName}
                        executionStatus={item.putAwayExecutionStatus}
                      />
                    </div>
                  )}
                  {onPreview ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2 min-h-11 w-fit"
                      aria-label={`Xem hàng hóa ${item.receiptCode}`}
                      onClick={() => onPreview(item, true)}
                    >
                      Xem hàng hóa
                    </Button>
                  ) : null}
                </ItemContent>
                {canApprove && item.status === 'PendingApproval' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isApproving}
                    onClick={() => onApprove(item)}
                  >
                    <Check aria-hidden="true" />
                    Duyệt kiểm hàng
                  </Button>
                ) : null}
              </Item>
            ))}
          </ItemGroup>
          <div className="hidden min-h-0 flex-1 overflow-auto md:block">
            <Table className="min-w-[1000px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="">Mã phiếu</TableHead>
                  <TableHead className="">Yêu cầu · Kho</TableHead>
                  <TableHead className="w-36">Trạng thái</TableHead>
                  <TableHead className="w-48">Đã cất / Đã nhận</TableHead>
                  <TableHead className="w-48">Người cất hàng</TableHead>
                  <TableHead className="w-40">Tạo bởi</TableHead>
                  <TableHead className="">
                    <span className="sr-only">Thao tác</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow
                    key={item.id}
                    {...goodsPreviewInteractions(
                      onPreview ? () => onPreview(item) : undefined,
                      previewId === item.id
                    )}
                  >
                    <TableCell>
                      <Link
                        href={APP_ROUTES.goodsReceiptDetail(item.id) as Route}
                        className="font-mono font-semibold underline-offset-4 hover:underline focus-visible:underline"
                      >
                        {item.receiptCode}
                      </Link>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {item.lineCount} mặt hàng
                      </p>
                    </TableCell>
                    <TableCell className="min-w-0">
                      <OperationalCellStack
                        primary={
                          item.inboundRequestId ? (
                            <span className="font-mono">
                              {item.inboundRequestCode ?? 'Không đọc được mã yêu cầu nhập'}
                            </span>
                          ) : (
                            'Nhận hàng trực tiếp'
                          )
                        }
                        secondary={item.warehouseName}
                      />
                    </TableCell>
                    <TableCell>
                      <InboundStatusBadge status={item.status} />
                    </TableCell>
                    <TableCell>
                      <OperationalQuantityProgress
                        done={item.putAwayQuantity}
                        total={Math.max(0, item.receivedQuantity - item.damagedQuantity)}
                        doneText={formatQuantity(item.putAwayQuantity)}
                        totalText={formatQuantity(
                          Math.max(0, item.receivedQuantity - item.damagedQuantity)
                        )}
                        suffix={
                          item.damagedQuantity > 0
                            ? `· hỏng ${formatQuantity(item.damagedQuantity)}`
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell className="max-w-48">
                      <TaskAssigneeCell
                        assigneeName={item.putAwayAssignedToName}
                        assignedAt={item.putAwayAssignedAt}
                        executionStatus={item.putAwayExecutionStatus}
                      />
                    </TableCell>
                    <TableCell className="min-w-0">
                      <OperationalCellStack
                        primary={item.createdByName}
                        secondary={formatOperationalDateTime(item.createdAt)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {canApprove && item.status === 'PendingApproval' ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Duyệt kiểm hàng ${item.receiptCode}`}
                                disabled={isApproving}
                                onClick={() => onApprove(item)}
                              >
                                <Check className="text-primary" aria-hidden="true" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Duyệt kiểm hàng</TooltipContent>
                          </Tooltip>
                        ) : null}
                        <Button asChild variant="ghost" size="icon-sm">
                          <Link
                            href={APP_ROUTES.goodsReceiptDetail(item.id) as Route}
                            aria-label={`Xem ${item.receiptCode}`}
                          >
                            <Eye aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <OperationalPagination
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            isPending={isFetching}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </>
      )}
    </OperationalListPanel>
  )
}

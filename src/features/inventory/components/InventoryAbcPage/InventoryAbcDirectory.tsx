import {
  InventoryFilterToolbar,
  InventorySearch,
  InventoryWarehouseFilter,
} from '@/features/inventory/components/InventoryFilterToolbar'
import type { ReactNode } from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import {
  OperationalEmptyState,
  OperationalErrorState,
  OperationalLoadingState,
} from '@/components/operations/OperationalState'
import { OperationalListPanel } from '@/components/operations/OperationalListPanel'
import { OperationalPagination } from '@/components/operations/OperationalPagination'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { InventoryAbcItem, InventoryFilterOption } from '../../types/inventory.types'
import { formatAbcCalculationBasis, formatInventoryQuantity } from '../../utils/inventory-format'
import { InventoryWorkspaceNavigation } from '../InventoryWorkspaceNavigation'

interface InventoryAbcDirectoryProps {
  readonly permissions: readonly string[]
  readonly search: string
  readonly group: string
  readonly onSearchChange: (value: string) => void
  readonly onGroupChange: (value: string) => void
  readonly matchingItems: readonly InventoryAbcItem[]
  readonly items: readonly InventoryAbcItem[]
  readonly page: number
  readonly pageSize: number
  readonly warehouseId: string
  readonly warehouseOptions: readonly InventoryFilterOption[]
  readonly isLoading: boolean
  readonly isFetching: boolean
  readonly isError: boolean
  readonly areWarehousesLoading: boolean
  readonly areWarehousesError: boolean
  readonly onWarehouseChange: (value: string) => void
  readonly onPageChange: (page: number) => void
  readonly onPageSizeChange: (pageSize: number) => void
  readonly onRetryWarehouses: () => void
  readonly exportAction?: ReactNode
  readonly onRetry: () => void
  readonly historicalPeriodDays: number
  readonly metric: 'Quantity' | 'Activity'
  readonly aThreshold: number
  readonly bThreshold: number
  readonly isRunning: boolean
  readonly canRun: boolean
  readonly canCreateCycleCount: boolean
  readonly analysisId: string | null
  readonly datasetFingerprint: string | null
  readonly appliedCycleCountId: string | null
  readonly staffOptions: readonly InventoryFilterOption[]
  readonly assignedTo: string
  readonly scheduledDate: string
  readonly isApplying: boolean
  readonly onHistoricalPeriodDaysChange: (value: number) => void
  readonly onMetricChange: (value: 'Quantity' | 'Activity') => void
  readonly onAThresholdChange: (value: number) => void
  readonly onBThresholdChange: (value: number) => void
  readonly onRun: () => void
  readonly onAssignedToChange: (value: string) => void
  readonly onScheduledDateChange: (value: string) => void
  readonly onApply: () => void
}

const classStyles: Record<string, string> = {
  A: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400',
  B: 'border-amber-600/30 bg-amber-600/10 text-amber-700 dark:text-amber-400',
  C: 'border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400',
}

export function InventoryAbcDirectory({
  permissions,
  items,
  matchingItems,
  search,
  group,
  onSearchChange,
  onGroupChange,
  page,
  pageSize,
  warehouseId,
  warehouseOptions,
  isLoading,
  isFetching,
  isError,
  areWarehousesLoading,
  areWarehousesError,
  onWarehouseChange,
  onPageChange,
  onPageSizeChange,
  onRetryWarehouses,
  onRetry,
  exportAction,
  historicalPeriodDays,
  metric,
  aThreshold,
  bThreshold,
  isRunning,
  canRun,
  canCreateCycleCount,
  analysisId,
  datasetFingerprint,
  appliedCycleCountId,
  staffOptions,
  assignedTo,
  scheduledDate,
  isApplying,
  onHistoricalPeriodDaysChange,
  onMetricChange,
  onAThresholdChange,
  onBThresholdChange,
  onRun,
  onAssignedToChange,
  onScheduledDateChange,
  onApply,
}: InventoryAbcDirectoryProps) {
  const counts: Record<string, number> = {
    A: items.filter((item) => item.class === 'A').length,
    B: items.filter((item) => item.class === 'B').length,
    C: items.filter((item) => item.class === 'C').length,
  }
  const pageItems = matchingItems.slice((page - 1) * pageSize, page * pageSize)
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col gap-4">
      <h1 className="sr-only">Phân loại ABC theo lịch sử xuất kho</h1>
      <InventoryWorkspaceNavigation currentView="abc" permissions={permissions} />
      <section className="grid shrink-0 grid-cols-3 border" aria-label="Phân bố nhóm ABC">
        {['A', 'B', 'C'].map((className) => (
          <div
            key={className}
            className="flex min-w-0 items-center gap-2 border-r px-3 py-2 last:border-r-0"
          >
            <Badge variant="outline" className={classStyles[className]}>
              Nhóm {className}
            </Badge>
            <span className="text-xs font-medium tabular-nums">{counts[className] ?? 0}</span>
          </div>
        ))}
      </section>
      {analysisId ? (
        <section className="bg-card grid gap-3 border p-3 text-xs md:grid-cols-[1fr_auto_auto_auto]">
          <div>
            <p className="font-medium">Snapshot phân tích đã lưu</p>
            <p className="text-muted-foreground">
              Mã dữ liệu:{' '}
              <span className="font-mono">{datasetFingerprint?.slice(0, 16) ?? 'không có'}…</span>.
              Kết quả không tự thay đổi policy hoặc tạo kiểm kê.
            </p>
          </div>
          {appliedCycleCountId ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                window.location.href = `/inventory/cycle-counts/${appliedCycleCountId}`
              }}
            >
              Mở phiếu kiểm kê đã tạo
            </Button>
          ) : canCreateCycleCount ? (
            <>
              <NativeSelect
                aria-label="Nhân viên kiểm kê"
                value={assignedTo}
                onChange={(event) => onAssignedToChange(event.target.value)}
              >
                <NativeSelectOption value="">Chọn nhân viên kiểm kê</NativeSelectOption>
                {staffOptions.map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Input
                aria-label="Ngày kiểm kê"
                type="datetime-local"
                value={scheduledDate}
                onChange={(event) => onScheduledDateChange(event.target.value)}
              />
              <Button
                type="button"
                disabled={isApplying || !assignedTo || !scheduledDate || counts.A === 0}
                aria-describedby="abc-cycle-count-scope"
                onClick={onApply}
              >
                {isApplying ? 'Đang tạo…' : 'Tạo kiểm kê nhóm A'}
              </Button>
              <p id="abc-cycle-count-scope" className="text-muted-foreground md:col-span-full">
                Phiên phân tích có {counts.A ?? 0} mặt hàng nhóm A. Khi tạo phiếu, hệ thống xét toàn
                bộ nhóm A và chỉ lấy mặt hàng còn tồn tại kho.
              </p>
            </>
          ) : null}
        </section>
      ) : null}
      <OperationalListPanel aria-labelledby="abc-title">
        <InventoryFilterToolbar
          search={
            <InventorySearch
              value={search}
              onChange={onSearchChange}
              placeholder="Tìm SKU hoặc tên mặt hàng"
            />
          }
          warehouse={
            <InventoryWarehouseFilter
              requireWarehouse
              disabled={areWarehousesLoading}
              value={warehouseId}
              onChange={onWarehouseChange}
              options={warehouseOptions}
            />
          }
          actions={
            <>
              {canRun && (
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      type="button"
                      className="h-11 sm:h-8"
                      disabled={!warehouseId || areWarehousesLoading || isRunning}
                    >
                      {isRunning ? 'Đang phân tích…' : 'Phân tích ABC'}
                    </Button>
                  </SheetTrigger>
                  <SheetContent className="w-full sm:max-w-sm">
                    <SheetHeader>
                      <SheetTitle>Phân tích ABC</SheetTitle>
                      <SheetDescription>
                        Chọn tiêu chí, thời gian và ngưỡng phân nhóm cho kho đang chọn.
                      </SheetDescription>
                    </SheetHeader>
                    <div
                      className="min-h-0 space-y-3 overflow-y-auto px-4 pb-2"
                      data-scrollbar="slim"
                    >
                      <label className="grid gap-1.5 text-sm">
                        Tiêu chí phân loại
                        <NativeSelect
                          value={metric}
                          onChange={(event) =>
                            onMetricChange(
                              event.target.value === 'Activity' ? 'Activity' : 'Quantity'
                            )
                          }
                        >
                          <NativeSelectOption value="Quantity">Số lượng xuất</NativeSelectOption>
                          <NativeSelectOption value="Activity">Tần suất xuất</NativeSelectOption>
                        </NativeSelect>
                      </label>
                      <label className="grid gap-1.5 text-sm">
                        Số ngày lấy lịch sử xuất kho
                        <Input
                          className="w-full"
                          type="number"
                          min={1}
                          max={366}
                          value={historicalPeriodDays}
                          onChange={(event) =>
                            onHistoricalPeriodDaysChange(Number(event.target.value))
                          }
                        />
                      </label>
                      <label className="grid gap-1.5 text-sm">
                        Ngưỡng nhóm A (%)
                        <Input
                          className="w-full"
                          type="number"
                          min={1}
                          max={98}
                          step="any"
                          value={aThreshold}
                          onChange={(event) => onAThresholdChange(Number(event.target.value))}
                        />
                      </label>
                      <label className="grid gap-1.5 text-sm">
                        Ngưỡng nhóm B (%)
                        <Input
                          className="w-full"
                          type="number"
                          min={2}
                          max={99}
                          step="any"
                          value={bThreshold}
                          onChange={(event) => onBThresholdChange(Number(event.target.value))}
                        />
                      </label>
                    </div>
                    <SheetFooter>
                      <SheetClose asChild>
                        <Button
                          type="button"
                          disabled={
                            !warehouseId ||
                            isRunning ||
                            !Number.isInteger(historicalPeriodDays) ||
                            historicalPeriodDays < 1 ||
                            historicalPeriodDays > 366 ||
                            aThreshold < 1 ||
                            aThreshold > 98 ||
                            bThreshold < 2 ||
                            bThreshold > 99 ||
                            aThreshold >= bThreshold
                          }
                          onClick={onRun}
                        >
                          Chạy phân tích
                        </Button>
                      </SheetClose>
                    </SheetFooter>
                  </SheetContent>
                </Sheet>
              )}
              {exportAction}
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0 sm:size-8"
                disabled={isFetching}
                aria-label="Làm mới phân loại ABC"
                onClick={onRetry}
              >
                <RefreshCw
                  className={isFetching ? 'animate-spin motion-reduce:animate-none' : undefined}
                  aria-hidden="true"
                />
              </Button>
            </>
          }
          appliedFilters={[
            Boolean(group) && { label: 'Nhóm ' + group, clear: () => onGroupChange('') },
          ]}
          onReset={() => {
            onSearchChange('')
            onGroupChange('')
          }}
        >
          <label className="block text-sm">
            Nhóm ABC
            <NativeSelect value={group} onChange={(event) => onGroupChange(event.target.value)}>
              <NativeSelectOption value="">Tất cả nhóm</NativeSelectOption>
              {['A', 'B', 'C'].map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {value}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        </InventoryFilterToolbar>
        <h2 id="abc-title" className="sr-only">
          Kết quả phân loại
        </h2>
        {areWarehousesError ? (
          <div className="border-b px-3 py-2 text-xs" role="alert">
            <span className="text-destructive inline-flex items-center gap-2">
              <TriangleAlert className="size-4" aria-hidden="true" />
              Không thể tải danh sách kho.
            </span>{' '}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-xs"
              onClick={onRetryWarehouses}
            >
              Thử lại
            </Button>
          </div>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {isFetching ? 'Đang cập nhật phân loại ABC' : 'Phân loại ABC đã cập nhật'}
        </p>
        {isLoading ? (
          <OperationalLoadingState rows={8} />
        ) : isError ? (
          <OperationalErrorState title="Không thể tải phân loại ABC" onRetry={onRetry} />
        ) : items.length > 0 && matchingItems.length === 0 ? (
          <OperationalEmptyState
            title="Không tìm thấy mặt hàng phù hợp"
            description="Thử thay đổi từ khóa hoặc nhóm ABC."
          />
        ) : items.length === 0 ? (
          <OperationalEmptyState
            title="Chưa có dữ liệu phân loại"
            description={
              warehouseId
                ? 'Kho đã chọn chưa có kết quả phân tích. Hãy chạy phân loại với kỳ lịch sử xuất phù hợp.'
                : 'Chọn một kho để xem hoặc chạy phân loại theo lịch sử xuất kho.'
            }
          />
        ) : (
          <AbcResults items={pageItems} />
        )}
        <OperationalPagination
          page={page}
          pageSize={pageSize}
          totalCount={matchingItems.length}
          isPending={isFetching}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      </OperationalListPanel>
    </div>
  )
}

function AbcResults({ items }: { readonly items: readonly InventoryAbcItem[] }) {
  return (
    <>
      <ItemGroup className="gap-0 md:hidden">
        {items.map((item) => (
          <Item key={item.productId} className="border-b last:border-b-0">
            <ItemContent>
              <ItemTitle className="flex justify-between gap-3">
                <span className="truncate">{item.productName || 'Sản phẩm chưa xác định'}</span>
                <Badge variant="outline" className={classStyles[item.class]}>
                  Nhóm {item.class}
                </Badge>
              </ItemTitle>
              <ItemDescription>
                <span className="font-mono">{item.sku || item.productId}</span> ·{' '}
                {formatInventoryQuantity(item.totalQuantity)} đơn vị
              </ItemDescription>
              <ItemDescription>
                Tích lũy {item.cumulativePercentage.toLocaleString('vi-VN')}%
              </ItemDescription>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
      <div className="hidden min-h-0 flex-1 overflow-auto md:block">
        <Table className="min-w-[760px] table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="sticky top-0 z-10 w-80">Sản phẩm</TableHead>
              <TableHead className="sticky top-0 z-10 w-32 text-right">Tổng số lượng</TableHead>
              <TableHead className="sticky top-0 z-10 w-36 text-right">Tỷ lệ tích lũy</TableHead>
              <TableHead className="sticky top-0 z-10 w-44">Cơ sở / kỳ</TableHead>
              <TableHead className="sticky top-0 z-10 w-28 text-center">Nhóm</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.productId}>
                <TableCell>
                  <p className="truncate font-medium">
                    {item.productName || 'Sản phẩm chưa xác định'}
                  </p>
                  <p className="text-muted-foreground truncate font-mono text-xs">
                    {item.sku || item.productId}
                  </p>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatInventoryQuantity(item.totalQuantity)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {item.cumulativePercentage.toLocaleString('vi-VN')}%
                </TableCell>
                <TableCell className="text-xs">
                  <p>{formatAbcCalculationBasis(item.calculationBasis)}</p>
                  <p className="text-muted-foreground">
                    {item.analysisFrom.slice(0, 10)} – {item.analysisTo.slice(0, 10)}
                  </p>
                </TableCell>
                <TableCell className="text-center">
                  <Badge variant="outline" className={classStyles[item.class]}>
                    Nhóm {item.class}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

'use client'

import { useInventoryFilter } from '@/features/inventory/hooks/use-inventory-filter'

import { useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { P } from '@/config/permissionCodes'
import { WarehouseLocationMapButton } from '@/features/warehouse/components/WarehouseLocationMap'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { useMeQuery } from '@/features/auth/hooks/use-auth'
import { useProductOptionsQuery } from '@/features/inbound-request/hooks/use-inbound-requests'
import {
  InventoryDirectory,
  InventoryExportButton,
  ReportDamagedStockDialog,
} from '../components/InventoryPage'
import { useInventoryExport } from '../hooks/use-inventory-export'
import { inventoryExportSchema } from '../schemas/inventory-export.schema'
import {
  useInventoryQuery,
  useInventorySlotOptionsQuery,
  useInventoryWarehouseOptionsQuery,
  useMyWarehouseTasksQuery,
  useReportDamagedStockMutation,
  useUploadInventoryEvidenceMutation,
} from '../hooks/use-inventory'
import {
  reportDamagedStockSchema,
  type ReportDamagedStockFormValues,
} from '../schemas/report-damaged-stock.schema'
import { quantityIssue } from '@/lib/quantity-rules'
import type { InventoryStock } from '../types/inventory.types'
import { buildInventoryQuery } from '../utils/inventory-query'
import { formatInventoryLocation } from '../utils/inventory-format'

export default function InventoryPage({
  initialWarehouseId,
  initialProductId,
  initialSearchTerm,
}: {
  readonly initialWarehouseId?: string
  readonly initialProductId?: string
  readonly initialSearchTerm?: string
} = {}) {
  const hasEntryFilters =
    initialWarehouseId !== undefined ||
    initialProductId !== undefined ||
    initialSearchTerm !== undefined
  const entrySearchTerm = initialProductId ? '' : (initialSearchTerm?.trim() ?? '')
  const [entryApplied, setEntryApplied] = useState(!hasEntryFilters)
  const [searchText, setSearchText] = useInventoryFilter<string>(
    'InventoryPage.searchText',
    entrySearchTerm
  )
  const [warehouseId, setWarehouseId] = useInventoryFilter('warehouse', initialWarehouseId ?? '')
  const [productId, setProductId] = useInventoryFilter(
    'InventoryPage.productId',
    initialProductId ?? ''
  )
  const [slotId, setSlotId] = useInventoryFilter<string>('InventoryPage.slotId', '')
  const [showDepleted, setShowDepleted] = useInventoryFilter<boolean>(
    'InventoryPage.showDepleted',
    false
  )
  useEffect(() => {
    if (hasEntryFilters) {
      setWarehouseId(initialWarehouseId ?? '')
      setProductId(initialProductId ?? '')
      setSearchText(entrySearchTerm)
      setSlotId('')
      setShowDepleted(false)
    }
  }, [
    hasEntryFilters,
    initialProductId,
    initialWarehouseId,
    entrySearchTerm,
    setProductId,
    setSearchText,
    setSlotId,
    setWarehouseId,
    setShowDepleted,
  ])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [damagedStock, setDamagedStock] = useState<InventoryStock | null>(null)
  const meQuery = useMeQuery()
  const canViewWarehouseTasks =
    meQuery.data?.permissions.includes(P.WAREHOUSE_TASKS_VIEW_OWN) ?? false
  const damagedMutation = useReportDamagedStockMutation()
  const evidenceMutation = useUploadInventoryEvidenceMutation()
  const tasksQuery = useMyWarehouseTasksQuery(
    damagedStock?.warehouseId,
    Boolean(damagedStock) && canViewWarehouseTasks
  )
  const damagedForm = useForm<ReportDamagedStockFormValues>({
    resolver: zodResolver(reportDamagedStockSchema),
    defaultValues: { reportMode: 'Confirmed', quantity: 1, reason: '' },
  })
  const debouncedSearchText = useDebouncedValue(entryApplied ? searchText : entrySearchTerm, 350)
  const entryReady =
    entryApplied ||
    (warehouseId === (initialWarehouseId ?? '') &&
      productId === (initialProductId ?? '') &&
      searchText === entrySearchTerm &&
      debouncedSearchText === entrySearchTerm &&
      !slotId &&
      !showDepleted)
  if (!entryApplied && entryReady) setEntryApplied(true)
  const inventoryParams = useMemo(
    () =>
      buildInventoryQuery(
        { searchTerm: debouncedSearchText, warehouseId, productId, slotId, showDepleted },
        page,
        pageSize
      ),
    [debouncedSearchText, page, pageSize, productId, slotId, warehouseId, showDepleted]
  )
  const inventoryQuery = useInventoryQuery(inventoryParams, entryReady)
  const canExport = Boolean(
    meQuery.data?.permissions.includes(P.INVENTORY_VIEW) &&
    meQuery.data?.permissions.includes(P.LISTS_EXPORT)
  )
  const exportMutation = useInventoryExport(canExport)
  const exportFilters = inventoryExportSchema.safeParse(inventoryParams)
  const exportDisabledReason = !entryReady
    ? 'Đợi áp dụng bộ lọc trước khi xuất.'
    : inventoryQuery.isFetching
      ? 'Đợi danh sách tải xong trước khi xuất.'
      : inventoryQuery.isError || !inventoryQuery.data
        ? 'Tải lại danh sách thành công trước khi xuất.'
        : searchText.trim() !== debouncedSearchText.trim()
          ? 'Đợi áp dụng từ khóa tìm kiếm trước khi xuất.'
          : !exportFilters.success
            ? (exportFilters.error.issues[0]?.message ?? 'Bộ lọc chưa hợp lệ.')
            : inventoryQuery.data.totalCount === 0
              ? 'Không có dữ liệu phù hợp để xuất.'
              : inventoryQuery.data.totalCount > 10000
                ? 'Danh sách vượt 10.000 dòng. Thu hẹp bộ lọc để xuất đầy đủ.'
                : undefined
  const warehousesQuery = useInventoryWarehouseOptionsQuery()
  const productsQuery = useProductOptionsQuery({ pageNumber: 1, pageSize: 100, status: 'Active' })
  const slotsQuery = useInventorySlotOptionsQuery(warehouseId)
  const warehouseOptions = useMemo(
    () =>
      (warehousesQuery.data ?? []).map((warehouse) => ({
        value: warehouse.id,
        label: `${warehouse.warehouseCode} · ${warehouse.warehouseName}${warehouse.canManageWarehouse ? '' : ' · Chỉ xem'}`,
      })),
    [warehousesQuery.data]
  )
  const productOptions = useMemo(
    () =>
      (productsQuery.data?.items ?? []).map((product) => ({
        value: product.id,
        label: `${product.sku} · ${product.productName}`,
      })),
    [productsQuery.data?.items]
  )
  const slotOptions = useMemo(
    () =>
      (slotsQuery.data ?? []).map((slot) => ({
        value: slot.id,
        label: formatInventoryLocation(slot),
      })),
    [slotsQuery.data]
  )

  function updateFilter(setValue: (value: string) => void, value: string) {
    setValue(value)
    setPage(1)
  }

  function handleDamagedDialogOpenChange(open: boolean) {
    if (!open) {
      setDamagedStock(null)
      damagedForm.reset({ reportMode: 'Confirmed', quantity: 1, reason: '' })
    }
  }

  async function handleReportDamaged(values: ReportDamagedStockFormValues) {
    if (!damagedStock) return
    if (values.reportMode === 'Confirmed' && !damagedStock.version) {
      toast.error('Dữ liệu tồn kho chưa có phiên bản. Vui lòng tải lại trang.')
      return
    }
    const unitQuantityIssue =
      values.reportMode === 'Confirmed'
        ? quantityIssue(values.quantity, {
            precision: damagedStock.quantityPrecision,
            unitName: damagedStock.unitName,
          })
        : null
    if (unitQuantityIssue) {
      damagedForm.setError('quantity', { message: unitQuantityIssue })
      return
    }
    if (
      values.reportMode === 'Confirmed' &&
      (values.quantity ?? 0) > damagedStock.availableQuantity
    ) {
      damagedForm.setError('quantity', {
        message: `Chỉ có ${damagedStock.availableQuantity} đơn vị chưa được giữ.`,
      })
      return
    }
    try {
      const upload = await evidenceMutation.mutateAsync({
        warehouseId: damagedStock.warehouseId,
        file: values.evidenceFile,
      })
      await damagedMutation.mutateAsync({
        productId: damagedStock.productId,
        warehouseId: damagedStock.warehouseId,
        slotId: damagedStock.slotId,
        ...(damagedStock.lotId ? { lotId: damagedStock.lotId } : {}),
        ...(values.reportMode === 'Confirmed' && values.quantity
          ? { quantity: values.quantity }
          : {}),
        reason: values.reason.trim(),
        commandId: crypto.randomUUID(),
        ...(values.reportMode === 'Confirmed' && damagedStock.version
          ? { expectedStockVersion: damagedStock.version }
          : {}),
        evidenceIds: [upload.data.id],
        ...(values.relatedTaskKey
          ? {
              relatedTaskType: values.relatedTaskKey.split(':')[0],
              relatedTaskId: values.relatedTaskKey.split(':')[1],
            }
          : {}),
      })
      toast.success(
        values.reportMode === 'Confirmed'
          ? 'Đã ghi nhận hàng hỏng và chuyển số lượng xác nhận sang trạng thái giữ.'
          : 'Đã ghi nhận quan sát. Tồn kho chưa thay đổi cho đến khi xác nhận số lượng.'
      )
      handleDamagedDialogOpenChange(false)
    } catch (error) {
      const message =
        typeof error === 'object' &&
        error !== null &&
        'message' in error &&
        typeof error.message === 'string'
          ? error.message
          : 'Không thể ghi nhận hàng hỏng. Vui lòng thử lại.'
      toast.error(message)
    }
  }

  return (
    <>
      <InventoryDirectory
        renderLocationAction={(item) => (
          <WarehouseLocationMapButton
            warehouseId={item.warehouseId}
            warehouseName={item.warehouseName}
            slotId={item.slotId}
            locationLabel={formatInventoryLocation(item)}
            productLabel={`${item.sku} · ${item.productName}${item.lotNumber ? ` · Lô ${item.lotNumber}` : ''}`}
            canView={meQuery.isSuccess && meQuery.data.permissions.includes(P.WAREHOUSES_VIEW)}
            accessScope={JSON.stringify([
              meQuery.data?.tenantId,
              meQuery.data?.id,
              meQuery.data?.permissions,
              meQuery.dataUpdatedAt,
            ])}
            sourceVersion={JSON.stringify([
              item.id,
              item.version,
              inventoryParams,
              inventoryQuery.dataUpdatedAt,
            ])}
            ready={inventoryQuery.isSuccess && !inventoryQuery.isFetching}
          />
        )}
        exportAction={
          canExport ? (
            <InventoryExportButton
              isPending={exportMutation.isPending}
              disabledReason={exportDisabledReason}
              onExport={() => {
                if (!exportDisabledReason && exportFilters.success)
                  exportMutation.mutate(exportFilters.data)
              }}
            />
          ) : null
        }
        permissions={meQuery.data?.permissions ?? []}
        items={entryReady ? (inventoryQuery.data?.items ?? []) : []}
        totalCount={entryReady ? (inventoryQuery.data?.totalCount ?? 0) : 0}
        page={page}
        pageSize={pageSize}
        searchText={searchText}
        warehouseId={warehouseId}
        productId={productId}
        slotId={slotId}
        showDepleted={showDepleted}
        warehouseOptions={warehouseOptions}
        productOptions={productOptions}
        slotOptions={slotOptions}
        snapshotAt={inventoryQuery.data?.snapshotAt ?? null}
        isLoading={!entryReady || inventoryQuery.isLoading}
        isFetching={inventoryQuery.isFetching}
        isError={inventoryQuery.isError}
        areFiltersLoading={warehousesQuery.isLoading || productsQuery.isLoading}
        areSlotsLoading={slotsQuery.isLoading}
        areFiltersError={warehousesQuery.isError || productsQuery.isError || slotsQuery.isError}
        activeFilterCount={
          Number(Boolean(warehouseId)) +
          Number(Boolean(productId)) +
          Number(Boolean(slotId)) +
          Number(showDepleted)
        }
        canReportDamaged={meQuery.data?.permissions.includes(P.INVENTORY_REPORT_DAMAGED) ?? false}
        onSearchChange={(value) => updateFilter(setSearchText, value)}
        onWarehouseChange={(value) => {
          updateFilter(setWarehouseId, value)
          setSlotId('')
        }}
        onProductChange={(value) => updateFilter(setProductId, value)}
        onSlotChange={(value) => updateFilter(setSlotId, value)}
        onShowDepletedChange={(value) => {
          setShowDepleted(value)
          setPage(1)
        }}
        onResetFilters={() => {
          setSearchText('')
          setProductId('')
          setSlotId('')
          setShowDepleted(false)
          setPage(1)
        }}
        onRetryFilters={() => {
          void Promise.all([
            ...(warehousesQuery.isError ? [warehousesQuery.refetch()] : []),
            ...(productsQuery.isError ? [productsQuery.refetch()] : []),
            ...(warehouseId && slotsQuery.isError ? [slotsQuery.refetch()] : []),
          ])
        }}
        onPageChange={setPage}
        onPageSizeChange={(value) => {
          setPageSize(value)
          setPage(1)
        }}
        onRetry={() => void inventoryQuery.refetch()}
        onReportDamaged={setDamagedStock}
      />
      <ReportDamagedStockDialog
        item={damagedStock}
        form={damagedForm}
        isPending={evidenceMutation.isPending || damagedMutation.isPending}
        canLinkTask={canViewWarehouseTasks}
        taskOptions={(tasksQuery.data?.items ?? []).map((task) => ({
          value: `${task.taskType}:${task.id}`,
          label: `${task.referenceCode} · ${task.title} · ${task.executionStatus}`,
        }))}
        onOpenChange={handleDamagedDialogOpenChange}
        onSubmit={handleReportDamaged}
      />
    </>
  )
}

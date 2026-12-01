'use client'

import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { getApiErrorMessage } from '@/lib/api-error'
import type { InboundWarehouseFilterState } from '../../hooks/use-inbound-warehouse-filter'

export function InboundWarehouseFilter({
  filter,
}: {
  readonly filter: InboundWarehouseFilterState
}) {
  const id = useId()
  const message = filter.isError
    ? getApiErrorMessage(filter.error, 'Không thể tải danh sách kho. Vui lòng thử lại.')
    : filter.invalid
      ? 'Kho đã chọn không còn trong phạm vi truy cập. Vui lòng chọn lại.'
      : filter.empty
        ? 'Không có kho trong phạm vi truy cập. Vui lòng kiểm tra phân công kho.'
        : ''

  return (
    <div className="flex min-w-0 basis-full flex-col gap-1 sm:w-64 sm:basis-auto">
      <Label htmlFor={id} className="sr-only">
        Kho nhận
      </Label>
      <NativeSelect
        id={id}
        name="warehouseId"
        aria-label="Kho nhận"
        aria-describedby={message ? `${id}-message` : undefined}
        aria-invalid={filter.invalid || filter.isError}
        value={filter.invalid ? '__invalid' : (filter.warehouseId ?? '')}
        disabled={filter.isLoading || filter.isError || filter.empty || filter.fixed}
        className="w-full min-w-0"
        onChange={(event) => filter.onChange(event.target.value)}
      >
        {filter.invalid && (
          <NativeSelectOption value="__invalid" disabled>
            Kho không còn được phép
          </NativeSelectOption>
        )}
        {!filter.fixed && (
          <NativeSelectOption value="">
            {filter.isLoading ? 'Đang tải danh sách kho…' : filter.allLabel}
          </NativeSelectOption>
        )}
        {filter.warehouses.map((warehouse) => (
          <NativeSelectOption key={warehouse.id} value={warehouse.id}>
            {warehouse.warehouseCode} · {warehouse.warehouseName}
            {warehouse.status && warehouse.status !== 'Active' ? ' (Ngừng hoạt động)' : ''}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {message && (
        <div id={`${id}-message`} className="text-destructive text-xs" role="status">
          {message}
          {(filter.isError || filter.invalid) && (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={filter.isError ? filter.onRetry : () => filter.onChange('')}
            >
              {filter.isError ? 'Thử lại' : 'Chọn lại kho'}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

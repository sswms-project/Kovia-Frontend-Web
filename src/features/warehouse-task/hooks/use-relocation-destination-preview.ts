import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useWatch, type FieldArrayWithId, type UseFormReturn } from 'react-hook-form'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { getApiErrorMessage, isApiErrorResponse } from '@/lib/api-error'
import type { LookupOption } from '@/features/inbound-request/types/inbound-request.types'
import type { CreateWarehouseRelocationFormValues } from '../schemas/warehouse-relocation.schema'
import { warehouseTaskService } from '../services/warehouse-task.service'

export function useRelocationDestinationPreview(
  form: UseFormReturn<CreateWarehouseRelocationFormValues>,
  fields: readonly FieldArrayWithId<CreateWarehouseRelocationFormValues, 'lines', 'id'>[],
  enabled: boolean,
  preserveChosenDestinations = false
) {
  const warehouseId = useWatch({ control: form.control, name: 'warehouseId' })
  const lines = useWatch({ control: form.control, name: 'lines' })
  const [manual, setManual] = useState<Record<string, boolean>>({})
  const [known, setKnown] = useState<Record<string, LookupOption>>({})
  const manualKey = (index: number) =>
    `${warehouseId}:${fields[index]?.id}:${lines[index]?.sourceInventoryStockId}`
  const request = {
    warehouseId,
    lines: fields.flatMap((field, index) => {
      const line = lines[index]
      return line?.sourceInventoryStockId && Number.isFinite(line.quantity) && line.quantity > 0
        ? [
            {
              key: field.id,
              sourceInventoryStockId: line.sourceInventoryStockId,
              quantity: line.quantity,
              destinationSlotId:
                manual[manualKey(index)] || preserveChosenDestinations
                  ? line.proposedDestinationSlotId
                  : null,
            },
          ]
        : []
    }),
  }
  const requestKey = JSON.stringify(request)
  const debouncedKey = useDebouncedValue(requestKey, 350)
  const active = enabled && !!warehouseId && request.lines.length > 0
  const query = useQuery({
    queryKey: ['warehouse-tasks', 'relocation-destination-preview', debouncedKey],
    queryFn: ({ signal }) =>
      warehouseTaskService.previewRelocationDestinations(JSON.parse(debouncedKey), signal),
    enabled: active && requestKey === debouncedKey,
    retry: false,
    staleTime: 0,
  })
  useEffect(() => {
    if (!active || query.isFetching || query.isError || !query.data || requestKey !== debouncedKey)
      return
    // This key was serialized from the request above; preserve its exact shape after parsing.
    const current = JSON.parse(requestKey) as typeof request
    for (const suggestion of query.data) {
      const index = fields.findIndex((field) => field.id === suggestion.key)
      if (index < 0) continue
      const line = current.lines.find((item) => item.key === suggestion.key)
      if (
        !line ||
        form.getValues(`lines.${index}.sourceInventoryStockId`) !== line.sourceInventoryStockId ||
        form.getValues(`lines.${index}.quantity`) !== line.quantity
      )
        continue
      if (
        !manual[`${warehouseId}:${fields[index]?.id}:${line.sourceInventoryStockId}`] &&
        !(preserveChosenDestinations && form.getValues(`lines.${index}.proposedDestinationSlotId`))
      )
        form.setValue(`lines.${index}.proposedDestinationSlotId`, suggestion.slotId, {
          shouldValidate: true,
        })
    }
  }, [
    active,
    query.data,
    query.isFetching,
    query.isError,
    requestKey,
    debouncedKey,
    fields,
    form,
    manual,
    warehouseId,
    preserveChosenDestinations,
  ])
  return {
    resetManual: (index: number) => {
      setManual((previous) => {
        const next = { ...previous }
        delete next[manualKey(index)]
        return next
      })
    },
    busy: active && (query.isFetching || requestKey !== debouncedKey),
    knownOption: (slotId: string): LookupOption | undefined => {
      const suggestion = query.data?.find((item) => item.slotId === slotId && item.path)
      return (
        known[`${warehouseId}:${slotId}`] ??
        (suggestion?.path ? { value: slotId, label: suggestion.path } : undefined)
      )
    },
    markManual: (index: number, option?: LookupOption) => {
      setManual((previous) => ({ ...previous, [manualKey(index)]: true }))
      if (option)
        setKnown((previous) => ({ ...previous, [`${warehouseId}:${option.value}`]: option }))
    },
    note: (index: number) => {
      if (!lines[index]?.sourceInventoryStockId) return undefined
      if (query.isError)
        return isApiErrorResponse(query.error)
          ? getApiErrorMessage(query.error)
          : 'Chưa tải được gợi ý. Bạn có thể chọn vị trí trong danh sách hoặc sơ đồ kho.'
      if (active && (query.isFetching || requestKey !== debouncedKey))
        return 'Đang tìm vị trí phù hợp…'
      return query.data?.find((item) => item.key === fields[index]?.id)?.reason
    },
  }
}

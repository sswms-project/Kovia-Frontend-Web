import { Map as MapIcon } from 'lucide-react'
import { useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import {
  LookupCombobox,
  type LookupOption,
} from '@/features/inbound-request/components/InboundRequestFormPage/LookupCombobox'
import { formatInventoryLocation } from '@/features/inventory/utils/inventory-format'
import type { LocationSearchResponse } from '@/features/warehouse/types/warehouse.types'
import type { CreateWarehouseRelocationFormValues } from '../../schemas/warehouse-relocation.schema'
import type { useRelocationDestinationPreview } from '../../hooks/use-relocation-destination-preview'

interface Props {
  readonly index: number
  readonly form: UseFormReturn<CreateWarehouseRelocationFormValues>
  readonly slots: readonly LocationSearchResponse[]
  readonly preview: ReturnType<typeof useRelocationDestinationPreview>
  readonly disabled: boolean
  readonly isLoading: boolean
  readonly onOpenMap: () => void
}

export function RelocationDestinationField({
  index,
  form,
  slots,
  preview,
  disabled,
  isLoading,
  onOpenMap,
}: Props) {
  const [search, setSearch] = useState('')
  const warehouseId = form.watch('warehouseId')
  const sourceId = form.watch(`lines.${index}.sourceSlotId`)
  const value = form.watch(`lines.${index}.proposedDestinationSlotId`) ?? ''
  const error = form.formState.errors.lines?.[index]?.proposedDestinationSlotId
  const options: LookupOption[] = slots
    .filter((slot) => slot.id !== sourceId && !slot.isOutboundStaging)
    .map((slot) => ({
      value: slot.id,
      label:
        preview.knownOption(slot.id)?.label ??
        formatInventoryLocation({
          slotCode: slot.code,
          zoneCode: slot.zoneCode,
          rackCode: slot.rackCode,
        }) + (slot.code !== '__SYSTEM_DEFAULT__' && slot.name ? ` - ${slot.name}` : ''),
    }))
    .filter((option) =>
      option.label.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))
    )
  function select(id: string, option?: LookupOption) {
    if (id === sourceId) return
    preview.markManual(index, option)
    form.setValue(`lines.${index}.proposedDestinationSlotId`, id || null, {
      shouldDirty: true,
      shouldValidate: true,
    })
  }
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={`relocation-destination-${index}`}>Vị trí cất hàng</FieldLabel>
      <LookupCombobox
        id={`relocation-destination-${index}`}
        value={value}
        options={options}
        selectedOption={preview.knownOption(value)}
        ariaLabel={`Vị trí cất hàng dòng ${index + 1}`}
        placeholder="Chọn vị trí cất hàng"
        emptyMessage="Không có vị trí phù hợp trong danh sách."
        isLoading={isLoading}
        onSearchChange={(value) => {
          setSearch(value)
          if (value.trim()) preview.markManual(index)
        }}
        disabled={disabled || !warehouseId || !sourceId}
        isInvalid={!!error}
        onChange={(id) =>
          select(
            id,
            options.find((option) => option.value === id)
          )
        }
        footerAction={{
          label: 'Chọn trong sơ đồ kho',
          icon: <MapIcon aria-hidden="true" />,
          onClick: onOpenMap,
        }}
      />
      <FieldDescription aria-live="polite">{preview.note(index)}</FieldDescription>
      <FieldError>{error?.message}</FieldError>
    </Field>
  )
}

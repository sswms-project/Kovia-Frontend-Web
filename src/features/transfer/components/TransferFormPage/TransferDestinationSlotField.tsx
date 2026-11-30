import { Map as MapIcon, X } from 'lucide-react'
import { useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { LookupCombobox } from '@/features/inbound-request/components/InboundRequestFormPage/LookupCombobox'
import type { LookupOption } from '@/features/inbound-request/types/inbound-request.types'
import type { TransferRequestFormValues } from '../../schemas/transfer-request.schema'
import { TransferSlotMapDialog } from './TransferSlotMapDialog'

interface TransferDestinationSlotFieldProps {
  readonly index: number
  readonly form: UseFormReturn<TransferRequestFormValues>
  readonly options: readonly LookupOption[]
  /** Tên đã biết của vị trí đã lưu, để hiện khi danh sách chưa tải xong. */
  readonly knownOption?: LookupOption
  readonly isLoading: boolean
  /** Dòng đã bắt đầu nhận hàng nên không đổi vị trí đến nữa. */
  readonly locked: boolean
  readonly onSearchChange: (value: string) => void
  readonly onManualChange?: () => void
  readonly suggestionNote?: string
}

/** Vị trí đến (gợi ý cất hàng) của một dòng: chọn trong danh sách tìm kiếm hoặc bấm trên sơ đồ kho nhập. */
export function TransferDestinationSlotField({
  index,
  form,
  options,
  knownOption,
  isLoading,
  locked,
  onSearchChange,
  onManualChange,
  suggestionNote,
}: TransferDestinationSlotFieldProps) {
  const slotId = form.watch(`lines.${index}.destinationSlotId`)
  const destinationWarehouseId = form.watch('destinationWarehouseId')
  const error = form.formState.errors.lines?.[index]?.destinationSlotId
  const inputId = `transfer-destination-slot-${index}`
  const [isMapOpen, setIsMapOpen] = useState(false)
  // Ô chọn trên sơ đồ có thể không nằm trong danh sách tìm kiếm nên phải nhớ tên để còn hiển thị.
  const [pickedOption, setPickedOption] = useState<LookupOption | undefined>()

  function setSlot(value: string, option?: LookupOption) {
    onManualChange?.()
    if (option) setPickedOption(option)
    form.setValue(`lines.${index}.destinationSlotId`, value, {
      shouldDirty: true,
      shouldValidate: true,
    })
  }

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel className="text-xs lg:sr-only" htmlFor={inputId}>
        Vị trí cất hàng (không bắt buộc)
      </FieldLabel>
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <LookupCombobox
            id={inputId}
            value={slotId}
            options={options}
            selectedOption={pickedOption?.value === slotId ? pickedOption : knownOption}
            placeholder="Chọn vị trí cất hàng (có thể để trống)"
            emptyMessage="Kho nhập chưa có vị trí phù hợp."
            ariaLabel={`Vị trí cất hàng dòng ${index + 1}`}
            isLoading={isLoading}
            isInvalid={Boolean(error)}
            disabled={locked}
            footerAction={
              destinationWarehouseId
                ? {
                    label: 'Chọn trong sơ đồ kho',
                    icon: <MapIcon aria-hidden="true" />,
                    onClick: () => setIsMapOpen(true),
                  }
                : undefined
            }
            onSearchChange={(value) => {
              if (value.trim()) onManualChange?.()
              onSearchChange(value)
            }}
            onChange={setSlot}
          />
        </div>
        {slotId && !locked ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Bỏ vị trí cất hàng dòng ${index + 1}`}
            onClick={() => setSlot('')}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {slotId && (
        <FieldDescription>
          {options.find((option) => option.value === slotId)?.description ??
            (pickedOption?.value === slotId ? pickedOption.description : undefined) ??
            knownOption?.description ??
            'Chưa xác định sức chứa'}
        </FieldDescription>
      )}
      {suggestionNote && <FieldDescription>{suggestionNote}</FieldDescription>}
      <FieldError>{error?.message}</FieldError>
      <TransferSlotMapDialog
        open={isMapOpen}
        onOpenChange={setIsMapOpen}
        title="Chọn vị trí cất hàng trên sơ đồ kho nhận"
        description="Chọn ô sẽ cất hàng khi nhận. Đây chỉ là gợi ý cho kho nhập; nhân viên vẫn quét mã ô khi cất hàng."
        warehouseId={destinationWarehouseId}
        onConfirm={({ slotId: pickedSlotId, label }) => {
          setPickedOption({ value: pickedSlotId, label })
          setSlot(pickedSlotId)
        }}
      />
    </Field>
  )
}

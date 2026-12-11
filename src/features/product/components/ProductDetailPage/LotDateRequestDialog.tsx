'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import {
  createLotDateRequestSchema,
  type LotDateRequestFormValues,
} from '../../schemas/product.schema'
import type { ProductLot, ProductLotImpactWarehouse } from '../../types/product.types'

interface LotDateRequestDialogProps {
  readonly lot: ProductLot
  readonly warehouses: readonly ProductLotImpactWarehouse[]
  readonly isSaving: boolean
  readonly onClose: () => void
  readonly onSubmit: (values: LotDateRequestFormValues) => Promise<boolean>
}

export function LotDateRequestDialog({
  lot,
  warehouses,
  isSaving,
  onClose,
  onSubmit,
}: LotDateRequestDialogProps) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LotDateRequestFormValues>({
    resolver: zodResolver(createLotDateRequestSchema(lot)),
    defaultValues: {
      warehouseId: warehouses.length === 1 ? (warehouses[0]?.warehouseId ?? '') : '',
      manufacturedDate: lot.manufacturedDate ?? '',
      expiryDate: lot.expiryDate ?? '',
      reason: '',
      accuracyConfirmed: false,
    },
  })

  const expiryDate = useWatch({ control, name: 'expiryDate' })
  const isPastExpiry = Boolean(expiryDate) && expiryDate < new Date().toISOString().slice(0, 10)

  const submit = handleSubmit(async (values) => {
    if (await onSubmit(values)) onClose()
  })

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Tờ khai sửa hạn lô {lot.lotNumber}</DialogTitle>
          <DialogDescription>
            Ngày của lô chỉ đổi sau khi tờ khai được duyệt. Tên của bạn và thời gian gửi được ghi
            lại.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.warehouseId)}>
              <FieldLabel htmlFor="lot-request-warehouse">Kho đang giữ hàng</FieldLabel>
              <NativeSelect
                id="lot-request-warehouse"
                disabled={isSaving}
                aria-invalid={Boolean(errors.warehouseId)}
                {...register('warehouseId')}
              >
                <NativeSelectOption value="">Chọn kho</NativeSelectOption>
                {warehouses.map((warehouse) => (
                  <NativeSelectOption key={warehouse.warehouseId} value={warehouse.warehouseId}>
                    {warehouse.warehouseName}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError errors={[errors.warehouseId]} />
            </Field>
            <Field data-invalid={Boolean(errors.manufacturedDate)}>
              <FieldLabel htmlFor="lot-request-manufactured">Ngày sản xuất đúng</FieldLabel>
              <Input
                id="lot-request-manufactured"
                type="date"
                disabled={isSaving}
                {...register('manufacturedDate')}
              />
              <FieldError errors={[errors.manufacturedDate]} />
            </Field>
            <Field data-invalid={Boolean(errors.expiryDate)}>
              <FieldLabel htmlFor="lot-request-expiry">Hạn sử dụng đúng</FieldLabel>
              <Input
                id="lot-request-expiry"
                type="date"
                disabled={isSaving}
                aria-invalid={Boolean(errors.expiryDate)}
                {...register('expiryDate')}
              />
              <FieldError errors={[errors.expiryDate]} />
              {isPastExpiry ? (
                <p role="status" className="text-destructive text-xs">
                  Hạn này đã qua: khi được duyệt, lô sẽ thành “Đã hết hạn” và không xuất được.
                </p>
              ) : null}
            </Field>
            <Field data-invalid={Boolean(errors.reason)}>
              <FieldLabel htmlFor="lot-request-reason">Lý do sai</FieldLabel>
              <Textarea
                id="lot-request-reason"
                maxLength={400}
                disabled={isSaving}
                aria-invalid={Boolean(errors.reason)}
                {...register('reason')}
              />
              <FieldError errors={[errors.reason]} />
            </Field>
            <Field data-invalid={Boolean(errors.files)}>
              <FieldLabel htmlFor="lot-request-files">Ảnh tem trên thùng hàng</FieldLabel>
              <Input
                id="lot-request-files"
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.pdf"
                disabled={isSaving}
                aria-invalid={Boolean(errors.files)}
                {...register('files')}
              />
              <FieldError errors={[errors.files]} />
            </Field>
            <Field data-invalid={Boolean(errors.accuracyConfirmed)}>
              <div className="flex items-center gap-2">
                <Controller
                  control={control}
                  name="accuracyConfirmed"
                  render={({ field }) => (
                    <Checkbox
                      id="lot-request-confirm"
                      checked={field.value}
                      disabled={isSaving}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                  )}
                />
                <FieldLabel htmlFor="lot-request-confirm">
                  Tôi xác nhận thông tin khai là đúng
                </FieldLabel>
              </div>
              <FieldError errors={[errors.accuracyConfirmed]} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Đang gửi…' : 'Gửi tờ khai'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

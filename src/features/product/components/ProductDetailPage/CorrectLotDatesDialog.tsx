'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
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
import { Textarea } from '@/components/ui/textarea'
import { createLotDatesSchema, type LotDatesFormValues } from '../../schemas/product.schema'
import type { CorrectProductLotDatesRequest, ProductLot } from '../../types/product.types'

interface CorrectLotDatesDialogProps {
  readonly lot: ProductLot
  readonly isSaving: boolean
  readonly onClose: () => void
  readonly onSubmit: (request: CorrectProductLotDatesRequest) => Promise<boolean>
}

export function CorrectLotDatesDialog({
  lot,
  isSaving,
  onClose,
  onSubmit,
}: CorrectLotDatesDialogProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LotDatesFormValues>({
    resolver: zodResolver(createLotDatesSchema(lot)),
    defaultValues: {
      manufacturedDate: lot.manufacturedDate ?? '',
      expiryDate: lot.expiryDate ?? '',
      reason: '',
      documentReference: '',
    },
  })

  const submit = handleSubmit(async (values) => {
    const saved = await onSubmit({
      manufacturedDate: values.manufacturedDate || null,
      expiryDate: values.expiryDate || null,
      reason: values.reason,
      documentReference: values.documentReference || null,
    })
    if (saved) onClose()
  })

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sửa ngày lô {lot.lotNumber}</DialogTitle>
          <DialogDescription>
            Chỉ ghi đúng thông tin của nhà sản xuất. Ngày cũ, ngày mới và lý do được lưu vào lịch sử
            kiểm toán.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.manufacturedDate)}>
              <FieldLabel htmlFor="lot-manufactured-date">Ngày sản xuất</FieldLabel>
              <Input
                id="lot-manufactured-date"
                type="date"
                disabled={isSaving}
                aria-invalid={Boolean(errors.manufacturedDate)}
                {...register('manufacturedDate')}
              />
              <FieldError errors={[errors.manufacturedDate]} />
            </Field>
            <Field data-invalid={Boolean(errors.expiryDate)}>
              <FieldLabel htmlFor="lot-expiry-date">Hạn sử dụng</FieldLabel>
              <Input
                id="lot-expiry-date"
                type="date"
                disabled={isSaving}
                aria-invalid={Boolean(errors.expiryDate)}
                {...register('expiryDate')}
              />
              <FieldError errors={[errors.expiryDate]} />
            </Field>
            <Field data-invalid={Boolean(errors.reason)}>
              <FieldLabel htmlFor="lot-dates-reason">Lý do</FieldLabel>
              <Textarea
                id="lot-dates-reason"
                maxLength={400}
                disabled={isSaving}
                aria-invalid={Boolean(errors.reason)}
                {...register('reason')}
              />
              <FieldError errors={[errors.reason]} />
            </Field>
            <Field data-invalid={Boolean(errors.documentReference)}>
              <FieldLabel htmlFor="lot-dates-document">
                Số chứng từ đối chiếu (bắt buộc khi sửa ngày đã ghi)
              </FieldLabel>
              <Input
                id="lot-dates-document"
                maxLength={80}
                disabled={isSaving}
                aria-invalid={Boolean(errors.documentReference)}
                {...register('documentReference')}
              />
              <FieldError errors={[errors.documentReference]} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Đang lưu…' : 'Lưu ngày'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

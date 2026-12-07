'use client'

import type { UseFormReturn } from 'react-hook-form'
import type { ComponentProps } from 'react'
import { FormDraftNotice } from '@/components/forms/FormDraftNotice'
import {
  BusinessCodeField,
  type BusinessCodeFieldProps,
} from '@/components/forms/BusinessCodeField'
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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { Spinner } from '@/components/ui/spinner'
import { LookupCombobox } from '@/features/inbound-request/components/InboundRequestFormPage/LookupCombobox'
import type { CreateGoodsReturnRequestFormValues } from '../../schemas/stock-issue.schema'
import type { StockIssueRequestSummary } from '../../types/stock-issue.types'
import type { GoodsReturnLineSuggestion } from '../../types/stock-issue.types'
import {
  describeReturnLineSource,
  describeSlotSuggestion,
  formatSlotSuggestionLabel,
} from '../../utils/goods-return-suggestion'
import { formatStockIssueQuantity } from '../../utils/stock-issue-format'

export function CreateGoodsReturnRequestDialog({
  recovery,
  isEditing = false,
  codeSuggestionStatus,
  onCodeChange,
  order,
  form,
  isPending,
  suggestionsByPickDetail,
  allowableByPickDetail,
  slotSearch,
  isLoadingSlots = false,
  slotsError = null,
  onRetrySlots,
  onSlotSearchChange,
  onOpenChange,
  onSubmit,
}: {
  readonly recovery?: ComponentProps<typeof FormDraftNotice>['draft']
  readonly isEditing?: boolean
  readonly codeSuggestionStatus?: BusinessCodeFieldProps['suggestionStatus']
  readonly onCodeChange?: () => void
  readonly order: StockIssueRequestSummary | null
  readonly form: UseFormReturn<CreateGoodsReturnRequestFormValues>
  readonly isPending: boolean
  readonly suggestionsByPickDetail: Readonly<Record<string, GoodsReturnLineSuggestion>>
  readonly allowableByPickDetail: Readonly<Record<string, number>>
  readonly slotSearch: string
  readonly isLoadingSlots?: boolean
  readonly slotsError?: string | null
  readonly onRetrySlots?: () => void
  readonly onSlotSearchChange: (value: string) => void
  readonly onOpenChange: (open: boolean) => void
  readonly onSubmit: (values: CreateGoodsReturnRequestFormValues) => Promise<void>
}) {
  return (
    <Dialog open={Boolean(order)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] min-w-0 overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? 'Sửa nháp khách trả hàng' : 'Tạo yêu cầu khách trả hàng'}
          </DialogTitle>
          <DialogDescription>
            Số lượng tối đa đã trừ các yêu cầu trả hàng chưa bị từ chối.
          </DialogDescription>
        </DialogHeader>
        {recovery && <FormDraftNotice draft={recovery} />}
        {order ? (
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <fieldset
              disabled={isPending || (!!recovery && recovery.phase !== 'ready')}
              className="min-w-0 space-y-4"
            >
              <FieldGroup>
                <BusinessCodeField
                  label="Mã yêu cầu khách trả hàng"
                  description={
                    isEditing
                      ? 'Mã của phiếu đã lưu.'
                      : 'Mã được gợi ý, có thể chỉnh sửa. Để trống thì hệ thống tự cấp.'
                  }
                  suggestionStatus={isEditing ? undefined : codeSuggestionStatus}
                  error={form.formState.errors.goodsReturnRequestCode}
                  inputProps={{
                    ...form.register('goodsReturnRequestCode', { onChange: onCodeChange }),
                    id: 'goods-return-code',
                    maxLength: 100,
                    placeholder: 'VD: KTH000001',
                    disabled: isPending,
                    readOnly: isEditing,
                  }}
                />
                <Field data-invalid={Boolean(form.formState.errors.reason)}>
                  <FieldLabel htmlFor="return-reason">Lý do</FieldLabel>
                  <Textarea
                    id="return-reason"
                    aria-invalid={Boolean(form.formState.errors.reason)}
                    {...form.register('reason')}
                  />
                  <FieldError errors={[form.formState.errors.reason]} />
                </Field>
                {form.watch('lines').map((line, index) => {
                  const result = suggestionsByPickDetail[line.stockIssuePickDetailId]
                  const suggestions = result?.condition === line.condition ? result.suggestions : []
                  const locationOptions = suggestions.map((suggestion) => ({
                    value: suggestion.slotId,
                    label: formatSlotSuggestionLabel(suggestion),
                  }))
                  return (
                    <FieldGroup
                      key={line.stockIssuePickDetailId}
                      className="grid min-w-0 gap-3 border p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_8rem_minmax(0,2fr)]"
                    >
                      <div>
                        <p className="text-sm font-medium">{line.productName}</p>
                        <p className="text-muted-foreground font-mono text-xs break-words">
                          {describeReturnLineSource(line)}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          Có thể trả:{' '}
                          {formatStockIssueQuantity(
                            allowableByPickDetail[line.stockIssuePickDetailId] ?? 0
                          )}
                        </p>
                        {isEditing && line.quantity > line.returnableQuantity ? (
                          <p className="text-destructive text-xs" role="status">
                            Dòng đã lưu hiện vượt lượng còn được trả. Giảm số lượng hoặc nhập 0 để
                            bỏ dòng.
                          </p>
                        ) : null}
                      </div>
                      <Field data-invalid={Boolean(form.formState.errors.lines?.[index]?.quantity)}>
                        <FieldLabel htmlFor={`return-quantity-${index}`}>Số lượng</FieldLabel>
                        <Input
                          id={`return-quantity-${index}`}
                          aria-invalid={Boolean(form.formState.errors.lines?.[index]?.quantity)}
                          type="number"
                          min={0}
                          step={1}
                          max={allowableByPickDetail[line.stockIssuePickDetailId] ?? 0}
                          {...form.register(`lines.${index}.quantity`, { valueAsNumber: true })}
                        />
                        <FieldError errors={[form.formState.errors.lines?.[index]?.quantity]} />
                      </Field>
                      <FieldGroup className="min-w-0 gap-2 sm:col-span-2 lg:col-span-1">
                        <Field>
                          <FieldLabel htmlFor={`return-condition-${index}`}>Tình trạng</FieldLabel>
                          <NativeSelect
                            id={`return-condition-${index}`}
                            {...form.register(`lines.${index}.condition`)}
                          >
                            <NativeSelectOption value="Good">Còn tốt</NativeSelectOption>
                            <NativeSelectOption value="Damaged">Hư hỏng</NativeSelectOption>
                            <NativeSelectOption value="Expired">Hết hạn</NativeSelectOption>
                            <NativeSelectOption value="Scrap">Hủy bỏ</NativeSelectOption>
                          </NativeSelect>
                        </Field>
                        {line.condition !== 'Scrap' ? (
                          <Field
                            data-invalid={Boolean(
                              form.formState.errors.lines?.[index]?.restockSlotId
                            )}
                          >
                            <FieldLabel htmlFor={`return-slot-${index}`}>
                              Vị trí nhập lại
                            </FieldLabel>
                            {slotsError && (
                              <div role="alert" className="text-destructive text-sm">
                                {slotsError}
                                {onRetrySlots && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    disabled={isPending || isLoadingSlots}
                                    onClick={onRetrySlots}
                                  >
                                    Thử lại
                                  </Button>
                                )}
                              </div>
                            )}
                            <LookupCombobox
                              id={`return-slot-${index}`}
                              value={line.restockSlotId ?? ''}
                              options={locationOptions.filter((option) =>
                                option.label
                                  .toLocaleLowerCase('vi')
                                  .includes(slotSearch.trim().toLocaleLowerCase('vi'))
                              )}
                              selectedOption={locationOptions.find(
                                (option) => option.value === line.restockSlotId
                              )}
                              placeholder="Chọn hoặc tìm vị trí nhập lại"
                              emptyMessage={slotsError ?? 'Không có vị trí phù hợp.'}
                              ariaLabel={`Vị trí nhập lại dòng ${index + 1}`}
                              isLoading={isLoadingSlots}
                              disabled={isPending || isLoadingSlots || Boolean(slotsError)}
                              isInvalid={Boolean(
                                form.formState.errors.lines?.[index]?.restockSlotId
                              )}
                              onSearchChange={onSlotSearchChange}
                              onChange={(value) =>
                                form.setValue(`lines.${index}.restockSlotId`, value, {
                                  shouldDirty: true,
                                  shouldValidate: true,
                                })
                              }
                            />
                            <p className="text-muted-foreground text-xs">
                              {describeSlotSuggestion(
                                suggestionsByPickDetail[line.stockIssuePickDetailId],
                                form.watch(`lines.${index}.restockSlotId`)
                              )}
                            </p>
                            <FieldError
                              errors={[form.formState.errors.lines?.[index]?.restockSlotId]}
                            />
                          </Field>
                        ) : null}
                      </FieldGroup>
                    </FieldGroup>
                  )
                })}
              </FieldGroup>
            </fieldset>
            <DialogFooter className="mt-6">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={isPending || (!!recovery && recovery.phase !== 'ready')}
              >
                {isPending ? <Spinner data-icon="inline-start" /> : null}
                {isEditing ? 'Lưu nháp' : 'Tạo yêu cầu khách trả hàng'}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

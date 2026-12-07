import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useFormDraft } from '@/hooks/use-form-draft'
import { useAuthStore } from '@/stores/auth.store'
import { axiosClient } from '@/lib/axios'
import { logger } from '@/lib/logger'
import { isApiErrorResponse } from '@/lib/api-error'
import { damageIsolationContentSchema } from '../schemas/damage-isolation-content.schema'
import { toast } from 'sonner'
import {
  receiptDamageIsolationSchema,
  type ReceiptDamageIsolationValues,
} from '../schemas/receipt-damage-isolation.schema'
import { getApiErrorMessage } from '@/lib/api-error'
import type { GoodsReceiptDetail } from '../types/inbound.types'
import { useIsolateReceiptDamageMutation } from './use-inbound'
import { useReceivingLocationSelection } from './use-receiving-location-selection'

export function useReceiptDamageIsolation(
  receipt: GoodsReceiptDetail | undefined,
  allowed: boolean
) {
  const [target, setTarget] = useState<GoodsReceiptDetail | null>(null)
  const [discard, setDiscard] = useState(false)
  const lock = useRef(false)
  const mutation = useIsolateReceiptDamageMutation()
  const form = useForm<ReceiptDamageIsolationValues>({
    resolver: zodResolver(receiptDamageIsolationSchema),
    defaultValues: {
      goodsReceiptItemId: '',
      quantity: Number.NaN,
      confirmedSlotCode: '',
      physicallySeparated: false,
    },
  })
  const localIsolationSlotId = useWatch({ control: form.control, name: 'localIsolationSlotId' })
  const location = useReceivingLocationSelection(
    target?.warehouseId,
    `${target?.id}:${target?.version}`,
    !!target,
    true,
    undefined,
    localIsolationSlotId
  )
  const user = useAuthStore((state) => state.user)
  const persists = !!user && allowed && !!target
  const recovery = useFormDraft({
    form,
    scope: JSON.stringify([
      axiosClient.defaults.baseURL,
      user?.tenantId,
      user?.id,
      'receipt-damage-isolation',
      target?.id,
    ]),
    version: target?.version ?? '',
    enabled: persists,
    parse: (value) => damageIsolationContentSchema.parse(value),
  })
  function open() {
    if (!receipt || !allowed || lock.current) return
    setTarget(receipt)
    setDiscard(false)
    mutation.reset()
    form.reset({
      goodsReceiptItemId: '',
      quantity: Number.NaN,
      confirmedSlotCode: '',
      physicallySeparated: false,
    })
  }
  async function confirm() {
    await form.handleSubmit(async (values) => {
      if (!target || lock.current || !allowed) return
      if (target.id !== receipt?.id || target.version !== receipt.version) {
        toast.error('Phiếu đã thay đổi. Đóng form và tải lại trước khi tiếp tục.')
        return
      }
      const item = target.items.find((item) => item.id === values.goodsReceiptItemId)
      const precision = item?.allowedUnits.find(
        (unit) => unit.unitId === item.baseUnitId
      )?.quantityPrecision
      if (
        !item ||
        precision === undefined ||
        values.quantity > (item.remainingDamageIsolationQuantity ?? 0) ||
        Number(values.quantity.toFixed(precision)) !== values.quantity
      ) {
        form.setError('quantity', {
          message: 'Số lượng vượt phần hàng hỏng còn lại hoặc không hợp lệ theo đơn vị cơ sở.',
        })
        return
      }
      if (
        !location.selected ||
        location.selected.id === target.receivingSlotId ||
        location.query.isError ||
        location.query.isFetching
      ) {
        toast.error('Chọn vị trí riêng khác vị trí nhận.')
        return
      }
      lock.current = true
      try {
        const request = {
          receiptId: target.id,
          request: {
            goodsReceiptItemId: values.goodsReceiptItemId,
            quantity: values.quantity,
            confirmedSlotCode: values.confirmedSlotCode,
            physicallySeparated: values.physicallySeparated,
            destinationSlotId: location.selected.id,
            expectedVersion: target.version,
          },
        }
        if (persists) await recovery.beforeSubmit('IsolateReceiptDamage', request)
        await mutation.mutateAsync(request)
        if (persists) await recovery.confirmed()
        toast.success('Đã xác nhận cách biệt hàng hỏng. Tổng tồn không đổi; hàng vẫn Hold.')
        setTarget(null)
      } catch (failure) {
        if (
          persists &&
          isApiErrorResponse(failure) &&
          [400, 401, 403, 404, 409, 422, 429].includes(failure.statusCode)
        )
          await recovery.rejected()
        logger.error(failure)
        toast.error(getApiErrorMessage(failure, 'Chưa thể xác nhận cách biệt.'))
      } finally {
        lock.current = false
      }
    })()
  }
  return {
    recovery: persists ? recovery : undefined,
    target,
    form,
    location: {
      ...location,
      choose: (id: string) => {
        location.choose(id)
        form.setValue('localIsolationSlotId', id, { shouldDirty: true })
      },
    },
    mutation,
    discard,
    setDiscard,
    open,
    confirm,
    close: () => {
      if (!lock.current) {
        if (persists && recovery.phase !== 'ready') {
          setTarget(null)
          return
        }
        if (form.formState.isDirty || location.selected) setDiscard(true)
        else setTarget(null)
      }
    },
    keepAndClose: async () => {
      try {
        if (persists) await recovery.keep()
        setTarget(null)
        setDiscard(false)
      } catch (error) {
        logger.error(error)
        toast.error('Chưa lưu được nội dung cách biệt hàng hỏng.')
      }
    },
    discardChanges: async () => {
      if (!lock.current) {
        try {
          if (persists) await recovery.discard()
          setTarget(null)
          setDiscard(false)
        } catch (error) {
          logger.error(error)
          toast.error('Chưa bỏ được bản lưu.')
        }
      }
    },
  }
}

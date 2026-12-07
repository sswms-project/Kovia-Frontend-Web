import { expect, it } from 'vitest'
import { documentReviewContentSchema } from '@/features/inbound/schemas/receiving-content.schema'
import { putawayContentSchema } from '@/features/inbound/schemas/putaway-content.schema'
import { putawaySchema } from '@/features/inbound/schemas/inbound.schema'
import { transferPutAwayContentSchema } from '@/features/transfer/schemas/transfer-execution-content.schema'

it('preserves unfinished putaway content while requiring fresh scan confirmation and normal submit validation', () => {
  const saved = putawayContentSchema.parse({
    lines: [
      {
        goodsReceiptItemId: '',
        slotId: '',
        enteredUnitId: '',
        enteredQuantity: null,
        confirmedSlotCode: 'old-scan',
      },
    ],
    overrideReason: 'đang nhập',
  })
  expect(saved.lines[0]?.enteredQuantity).toBeNaN()
  expect(saved.lines[0]?.confirmedSlotCode).toBe('')
  expect(saved.overrideReason).toBe('đang nhập')
  expect(putawaySchema.safeParse(saved).success).toBe(false)
})
it('does not restore old OCR warehouse-mismatch acknowledgement', () => {
  const saved = documentReviewContentSchema.parse({
    header: {
      documentNumber: 'PNH01',
      inboundRequestCode: 'NK01',
      supplierName: 'NCC',
      documentDate: '',
      supplierDeliveryDate: '',
      warehouseCode: 'DN',
      warehouseName: 'Đà Nẵng',
    },
    inboundRequestId: '',
    acknowledgeWarehouseMismatch: true,
    lines: [],
    file: new File(['file'], 'proof.png'),
  })
  expect(saved.header.documentNumber).toBe('PNH01')
  expect(saved.acknowledgeWarehouseMismatch).toBe(false)
  expect(saved).not.toHaveProperty('file')
})
it('retains chosen transfer destination and quantity but strips all execution scan proof', () => {
  const saved = transferPutAwayContentSchema.parse({
    entries: [
      {
        lineId: '10000000-0000-0000-0000-000000000001',
        lotId: null,
        qualityStatus: 'Good',
        destinationSlotId: 'chosen-slot',
        slotLabel: 'Kệ A',
        plannedSlotId: 'planned-slot',
        plannedSlotLabel: 'Kệ B',
        quantity: 12,
        scannedSlotCode: 'OLD-SLOT',
        scannedProductCode: 'OLD-PRODUCT',
        slotCodeUnreadable: true,
        deviationReasonCode: 'Other',
        note: 'giữ nội dung lý do',
      },
    ],
  })
  expect(saved.entries[0]).toMatchObject({
    destinationSlotId: 'chosen-slot',
    quantity: 12,
    scannedSlotCode: '',
    scannedProductCode: '',
    slotCodeUnreadable: false,
    note: 'giữ nội dung lý do',
  })
})

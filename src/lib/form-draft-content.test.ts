import { expect, it } from 'vitest'
import { documentReviewContentSchema } from '@/features/inbound/schemas/receiving-content.schema'
import { putawayContentSchema } from '@/features/inbound/schemas/putaway-content.schema'
import { putawaySchema } from '@/features/inbound/schemas/inbound.schema'
import { transferPutAwayContentSchema } from '@/features/transfer/schemas/transfer-execution-content.schema'
import { hasInboundRequestDraftContent } from '@/features/inbound-request/schemas/inbound-request-draft.schema'
import { hasStockIssueDraftContent } from '@/features/stock-issue/schemas/stock-issue-content.schema'
import { toOperationalDateTimeInput } from './operational-date-time'

it('ignores request codes and empty item rows but preserves actual inbound input', () => {
  const values = {
    inboundRequestCode: 'CUSTOM-001',
    warehouseId: '',
    receivingAssignedTo: '',
    sourceType: 'Supplier' as const,
    supplierId: '',
    sourceName: '',
    sourceReference: '',
    expectedDate: '',
    lines: [{ productId: '', unitId: '', quantity: 1 }],
  }
  expect(hasInboundRequestDraftContent(values)).toBe(false)
  expect(
    hasInboundRequestDraftContent({ ...values, lines: [...values.lines, ...values.lines] })
  ).toBe(false)
  expect(hasInboundRequestDraftContent({ ...values, warehouseId: 'warehouse' })).toBe(true)
  expect(hasInboundRequestDraftContent({ ...values, expectedDate: '2026-12-14' })).toBe(true)
  expect(
    hasInboundRequestDraftContent({
      ...values,
      lines: [{ productId: '', unitId: '', quantity: 5 }],
    })
  ).toBe(true)
})

it('ignores stock issue codes and automatic dates but keeps user date and quantity changes', () => {
  const savedAt = Date.parse('2026-12-14T09:00:00Z')
  const defaultDate = toOperationalDateTimeInput(new Date(savedAt).toISOString())
  const values = {
    stockIssueRequestCode: 'CUSTOM-001',
    warehouseId: '',
    stockRecipientId: '',
    purpose: '',
    referenceCode: '',
    note: '',
    issueDate: defaultDate,
    lines: [{ productId: '', unitId: '', quantity: 1, note: '' }],
  }
  const defaults = { warehouseId: '', stockRecipientId: '', issueDate: defaultDate }
  expect(hasStockIssueDraftContent(values, defaults)).toBe(false)
  expect(hasStockIssueDraftContent(values, undefined)).toBe(true)
  expect(hasStockIssueDraftContent({ ...values, issueDate: '2026-12-15T12:00' }, defaults)).toBe(
    true
  )
  expect(hasStockIssueDraftContent({ ...values, note: 'Giao buổi chiều' }, defaults)).toBe(true)
  expect(
    hasStockIssueDraftContent(
      { ...values, lines: [{ productId: '', unitId: '', note: '', quantity: 4 }] },
      defaults
    )
  ).toBe(true)
})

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

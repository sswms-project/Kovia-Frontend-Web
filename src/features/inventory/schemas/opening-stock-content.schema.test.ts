import { expect, it } from 'vitest'
import { openingStockContentSchema } from './opening-stock-content.schema'
import { createOpeningStockSchema } from './create-opening-stock.schema'

const input = {
  code: 'TDK-EDIT',
  warehouseId: '',
  effectiveDate: '2026-',
  enteredUnitId: '',
  newLotNumber: '',
  manufacturedDate: '',
  expiryDate: '',
  acknowledgePendingLots: false,
  productId: 'unfinished-product',
  slotId: '',
  lotId: '',
  quantity: null,
  qualityStatus: 'Good',
  eligibilityStatus: 'Available',
  localDraftLines: [
    {
      productId: 'already-added',
      slotId: 'slot',
      quantity: 12,
      enteredUnitId: 'unit',
      enteredUnitName: 'Cái',
      conversionFactor: 1,
      qualityStatus: 'Good',
      eligibilityStatus: 'Available',
      productLabel: 'Hàng đã thêm',
      slotLabel: 'Kệ A',
    },
  ],
}
it('restores staged rows and unfinished current row together without converting blank to zero', () => {
  const restored = openingStockContentSchema.parse(input)
  expect(restored.localDraftLines).toHaveLength(1)
  expect(restored.localDraftLines?.[0]?.productId).toBe('already-added')
  expect(restored.productId).toBe('unfinished-product')
  expect(Number.isNaN(restored.quantity)).toBe(true)
  expect(restored.effectiveDate).toBe('2026-')
  expect(createOpeningStockSchema.safeParse(restored).success).toBe(false)
})
it('does not restore files as durable evidence or allow more than 200 staged lines', () => {
  expect(openingStockContentSchema.parse({ ...input, evidenceFile: {} })).not.toHaveProperty(
    'evidenceFile'
  )
  expect(
    openingStockContentSchema.safeParse({
      ...input,
      localDraftLines: Array(201).fill(input.localDraftLines[0]),
    }).success
  ).toBe(false)
})

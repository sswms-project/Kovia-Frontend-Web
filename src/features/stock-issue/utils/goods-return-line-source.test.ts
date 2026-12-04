import { describe, expect, it } from 'vitest'

import { describeReturnLineSource } from './goods-return-suggestion'
import { formatStockIssueLocation } from './stock-issue-location'

describe('describeReturnLineSource', () => {
  it('shows SKU, lot, picked slot and issued quantity so duplicate lines are distinguishable', () => {
    expect(
      describeReturnLineSource({
        sku: 'SKU-01',
        lotNumber: 'L1',
        sourceLocationLabel: 'A-01-01',
        issuedQuantity: 1200,
      })
    ).toBe('SKU-01 · Lô L1 · Lấy tại A-01-01 · Đã xuất 1.200')
  })

  it.each([
    [
      { slotCode: '__SYSTEM_DEFAULT__', zoneCode: 'KHU-01', rackCode: 'KE-01' },
      'Khu KHU-01 / Kệ KE-01',
    ],
    [{ slotCode: '__SYSTEM_DEFAULT__' }, 'Vị trí chưa xác định'],
    [{ slotCode: 'VT-01', zoneCode: 'KHU-01', rackCode: 'KE-01' }, 'Khu KHU-01 / Kệ KE-01 / VT-01'],
    [{ slotCode: 'INTERNAL', isSystemDefaultSlot: true, rackCode: 'KE-02' }, 'Kệ KE-02'],
  ])('shows the source location without exposing internal default slots: %j', (location, label) => {
    const description = describeReturnLineSource({
      sku: 'BH-002',
      lotNumber: null,
      sourceLocationLabel: formatStockIssueLocation(location),
      issuedQuantity: 1,
    })
    expect(description).toBe(`BH-002 · Không theo lô · Lấy tại ${label} · Đã xuất 1`)
    expect(description).not.toContain('__SYSTEM_DEFAULT__')
  })

  it('omits unknown source info for saved-only lines', () => {
    expect(describeReturnLineSource({ sku: 'SKU-02', lotNumber: null })).toBe(
      'SKU-02 · Không theo lô'
    )
  })
})

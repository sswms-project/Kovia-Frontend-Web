import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ZoneFormSheet } from './WarehouseLocationFormSheets'
import { EMPTY_WAREHOUSE_PHYSICAL_DETAILS } from '../../utils/warehouse-physical-details'

afterEach(cleanup)

it('shows existing locations without treating them as new staging commands on save', async () => {
  const submit = vi.fn().mockResolvedValue(true)
  render(
    <ZoneFormSheet
      open
      mode="update"
      isPending={false}
      defaultValues={{
        ...EMPTY_WAREHOUSE_PHYSICAL_DETAILS,
        zoneCode: 'TK-NH-01',
        zoneName: 'Tập kết nhận hàng',
        description: '',
      }}
      existingLocations={[
        { rackCode: 'CHO-01', rackName: 'Điểm chờ cất hàng 01' },
        { rackCode: 'XUAT-01', rackName: 'Điểm chờ xuất 01' },
      ]}
      stagingDefaults={{ receiving: true }}
      onOpenChange={() => undefined}
      onSubmit={submit}
    />
  )
  expect(screen.getByText(/CHO-01 · Điểm chờ cất hàng 01/)).toBeInTheDocument()
  expect(screen.getByText(/Điểm mặc định của kho trong khu vực này:/)).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Giữ nguyên, không bổ sung' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
  await waitFor(() => expect(submit).toHaveBeenCalledOnce())
  expect(submit.mock.calls[0]?.[0].createReceivingPoint).not.toBe(true)
  expect(submit.mock.calls[0]?.[0].createOutboundStagingPoint).not.toBe(true)
  expect(submit.mock.calls[0]?.[0].createIsolationPoint).not.toBe(true)
})

it('keeps the create form focused on creating points rather than existing locations', () => {
  render(
    <ZoneFormSheet
      open
      mode="create"
      isPending={false}
      defaultValues={{
        ...EMPTY_WAREHOUSE_PHYSICAL_DETAILS,
        zoneCode: '',
        zoneName: '',
        description: '',
      }}
      onOpenChange={() => undefined}
      onSubmit={async () => true}
    />
  )
  expect(screen.queryByText('Vị trí hiện có trong khu vực')).not.toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Không tạo' })).toBeChecked()
})

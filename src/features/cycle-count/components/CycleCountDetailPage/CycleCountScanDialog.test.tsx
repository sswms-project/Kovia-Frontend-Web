import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { formDraftStorage } from '@/lib/form-draft-storage'
import { useAuthStore } from '@/stores/auth.store'
import type { CycleCountItem } from '../../types/cycle-count.types'
import { CycleCountScanDialog } from './CycleCountScanDialog'

vi.mock('@/lib/form-draft-storage', async (original) => ({
  ...(await original<typeof import('@/lib/form-draft-storage')>()),
  formDraftStorage: { read: vi.fn(), write: vi.fn() },
}))
vi.mock('@/features/transfer/components/TransferWork/CameraScanPanel', () => ({
  CameraScanPanel: () => null,
}))
vi.mock('@/features/transfer/components/TransferWork/ScanInput', () => ({
  ScanInput: ({
    label,
    disabled,
    onScan,
  }: {
    label: string
    disabled: boolean
    onScan: (code: string) => unknown
  }) => (
    <button disabled={disabled} onClick={() => onScan(label === 'Vị trí' ? 'SLOT' : 'SKU')}>
      Quét {label}
    </button>
  ),
}))
const item = {
  id: 'item',
  productSku: 'SKU',
  productName: 'Sản phẩm A',
  productBarcode: 'SKU',
  slotId: 'slot',
  slotCode: 'SLOT',
  rackCode: 'RACK',
  isSystemDefaultSlot: false,
  countedQuantity: null,
  countedDamagedQuantity: null,
  systemQuantity: 10,
  unitName: 'Cái',
  quantityPrecision: 0,
  damageReason: null,
  note: null,
} as CycleCountItem
beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({
    user: {
      id: 'user',
      tenantId: 'tenant',
      loginSessionId: 'session',
      role: 'Warehouse Staff',
      email: '',
      fullName: '',
      isActive: true,
    },
  })
  vi.mocked(formDraftStorage.read).mockImplementation(async (key) => ({
    key,
    revision: 'r1',
    schemaVersion: 1,
    version: 'v1',
    kind: 'content',
    savedAt: Date.now(),
    values: { activeItemId: 'item', quantity: '7', damaged: '', damageReason: '' },
  }))
  vi.mocked(formDraftStorage.write).mockImplementation(async (input, _revision, guard) => {
    guard()
    return { ...input, revision: 'r2', schemaVersion: 1, savedAt: Date.now() }
  })
})
function setup(onSave = vi.fn().mockResolvedValue(true)) {
  render(
    <CycleCountScanDialog
      open
      items={[item]}
      isPending={false}
      onOpenChange={vi.fn()}
      onSave={onSave}
      evidenceActions={{ onUpload: vi.fn(), onDownload: vi.fn() }}
      recoveryScope="count:1:user"
      recoveryVersion="v1"
    />
  )
  return onSave
}
it('keeps a restored count but requires a new location scan before saving', async () => {
  const send = setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Khôi phục' }))
  expect(screen.getByLabelText('Số đếm thực tế')).toHaveValue(7)
  expect(screen.getByRole('button', { name: 'Lưu và quét tiếp' })).toBeDisabled()
  expect(send).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Quét Vị trí' }))
  expect(screen.getByLabelText('Số đếm thực tế')).toHaveValue(7)
  fireEvent.click(screen.getByRole('button', { name: 'Lưu và quét tiếp' }))
  await waitFor(() => expect(send).toHaveBeenCalledOnce())
  expect(send.mock.calls[0]?.[0][0]).toMatchObject({
    quantity: 7,
    countMethod: 'Manual',
    scannedBarcode: null,
  })
})
it('keeps the pending marker and prevents a second send after a lost response', async () => {
  const send = setup(vi.fn().mockRejectedValue(new Error('Network Error')))
  fireEvent.click(await screen.findByRole('button', { name: 'Khôi phục' }))
  fireEvent.click(screen.getByRole('button', { name: 'Quét Vị trí' }))
  fireEvent.click(screen.getByRole('button', { name: 'Lưu và quét tiếp' }))
  await screen.findByText('Cần kiểm tra thao tác trước')
  expect(screen.getByRole('button', { name: 'Lưu và quét tiếp' })).toBeDisabled()
  expect(send).toHaveBeenCalledOnce()
  expect(
    vi.mocked(formDraftStorage.write).mock.calls.filter(([value]) => value.kind === 'pending')
  ).toHaveLength(1)
})

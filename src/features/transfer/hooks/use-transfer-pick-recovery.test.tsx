import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth.store'
import { formDraftStorage, type FormDraftRecord } from '@/lib/form-draft-storage'
import { useTransferPickActions } from '@/features/transfer/hooks/use-transfer-pick-actions'
import type { TransferPickSheet } from '@/features/transfer/types/transfer.types'

const fixture = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('@/features/transfer/hooks/use-transfer-fulfillment', () => {
  const mutation = () => ({ mutateAsync: fixture.send, isPending: false })
  return {
    useRecordTransferPickMutation: mutation,
    useSwitchTransferPickMutation: mutation,
    useEscalateTransferPickMutation: mutation,
    useReturnTransferPickMutation: mutation,
    useCompleteTransferPickingMutation: mutation,
    useTransferPickAlternativesQuery: () => ({ data: [], isLoading: false }),
  }
})
vi.mock('@/features/transfer/hooks/use-transfer-action-runner', () => ({
  useTransferActionRunner: () => async (send: () => Promise<unknown>) => {
    try {
      await send()
      return true
    } catch {
      return false
    }
  },
}))
vi.mock('@/lib/form-draft-storage', async (original) => ({
  ...(await original<typeof import('@/lib/form-draft-storage')>()),
  formDraftStorage: { read: vi.fn(), write: vi.fn() },
}))
const sheet = {
  transferId: 'transfer',
  shipmentId: 'shipment',
  version: 'v1',
  shipmentStatus: 'Picking',
  lines: [
    {
      lineId: 'line',
      itemId: 'item',
      sku: 'SKU-A',
      productName: 'Sản phẩm',
      productBarcode: 'PRODUCT',
      baseUnitName: 'Cái',
      baseQuantityPrecision: 0,
      remainingQuantity: 5,
      plannedQuantity: 5,
      pickedQuantity: 0,
      pendingReturnQuantity: 0,
      status: 'Ready',
      suggestions: [],
      picks: [],
    },
  ],
} as unknown as TransferPickSheet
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
    schemaVersion: 1,
    revision: 'r1',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'content',
    values: { lineId: 'line', quantity: 3 },
  }))
  vi.mocked(formDraftStorage.write).mockImplementation(
    async (input, _revision, guard): Promise<FormDraftRecord> => {
      guard()
      return { ...input, schemaVersion: 1, revision: 'r2', savedAt: Date.now() }
    }
  )
})
function setup(canAct = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return renderHook(
    () => useTransferPickActions('transfer', 'shipment', sheet, 'staging', canAct),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }
  )
}
vi.mock('@/features/transfer/utils/transfer-scan', async (original) => ({
  ...(await original<typeof import('@/features/transfer/utils/transfer-scan')>()),
  INITIAL_PICK_SCAN_STATE: {
    step: 'ready',
    slotCode: 'SLOT',
    productCode: 'PRODUCT',
    error: null,
    suggestion: { inventoryStockId: 'stock', suggestedQuantity: 5 },
  },
  pickScanReducer: (state: unknown) => state,
}))
it('journals a corrected pick again after rejection and preserves the journal for an uncertain retry', async () => {
  vi.mocked(formDraftStorage.read).mockResolvedValue(null)
  fixture.send
    .mockRejectedValueOnce({ statusCode: 400, message: 'Invalid quantity' })
    .mockRejectedValueOnce(new Error('Network Error'))
  const hook = setup()
  await waitFor(() => expect(hook.result.current.contentDraft?.phase).toBe('ready'))
  act(() => hook.result.current.entry.open(sheet.lines[0]!))
  act(() => hook.result.current.entry.changeQuantity(2))
  await act(() => hook.result.current.entry.confirm())
  expect(fixture.send).toHaveBeenCalledTimes(1)
  expect(hook.result.current.contentDraft?.phase).toBe('ready')
  act(() => hook.result.current.entry.changeQuantity(3))
  await act(() => hook.result.current.entry.confirm())
  expect(fixture.send).toHaveBeenCalledTimes(2)
  expect(
    vi.mocked(formDraftStorage.write).mock.calls.filter(([input]) => input.kind === 'pending')
  ).toHaveLength(2)
  expect(hook.result.current.contentDraft?.phase).toBe('pending')
  fixture.send.mockRejectedValue(new Error('Network Error'))
  await act(() => hook.result.current.entry.confirm())
  expect(fixture.send).toHaveBeenCalledTimes(3)
  expect(fixture.send.mock.calls[1]?.[0].request.commandId).toBe(
    fixture.send.mock.calls[2]?.[0].request.commandId
  )
  expect(
    vi.mocked(formDraftStorage.write).mock.calls.filter(([input]) => input.kind === 'pending')
  ).toHaveLength(2)
  expect(hook.result.current.contentDraft?.phase).toBe('pending')
})

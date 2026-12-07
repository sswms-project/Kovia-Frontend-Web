import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth.store'
import { formDraftStorage, type FormDraftRecord } from '@/lib/form-draft-storage'
import { useTransferPickActions } from './use-transfer-pick-actions'
import type { TransferPickSheet } from '../types/transfer.types'

const fixture = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('./use-transfer-fulfillment', () => {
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
vi.mock('./use-transfer-action-runner', () => ({
  useTransferActionRunner: () => async (send: () => Promise<unknown>) => {
    await send()
    return true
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
it('restores selected line and quantity without restoring scan confirmation or dispatching an API', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.contentDraft?.phase).toBe('choice'))
  expect(hook.result.current.entry.line).toBeNull()
  act(() => hook.result.current.contentDraft?.restore())
  expect(hook.result.current.entry.line?.lineId).toBe('line')
  expect(hook.result.current.entry.quantity).toBe(3)
  expect(hook.result.current.entry.scan.step).toBe('slot')
  expect(hook.result.current.entry.scan.productCode).toBe('')
  await act(() => hook.result.current.entry.confirm())
  expect(fixture.send).not.toHaveBeenCalled()
})
it('does not overwrite the pending recovery choice when the user clicks a line', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.contentDraft?.phase).toBe('choice'))
  act(() => hook.result.current.entry.open(sheet.lines[0]!))
  expect(hook.result.current.entry.line).toBeNull()
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})
it('does not expose another operation draft to a viewer without execution capability', async () => {
  const hook = setup(false)
  expect(hook.result.current.contentDraft).toBeUndefined()
  expect(formDraftStorage.read).not.toHaveBeenCalled()
})

it('restores a return quantity only after choice and requires scanning the return location again', async () => {
  vi.mocked(formDraftStorage.read).mockImplementation(async (key) =>
    key.includes('"return"')
      ? {
          key,
          schemaVersion: 1,
          revision: 'r1',
          version: 'v1',
          savedAt: Date.now(),
          kind: 'content',
          values: { pickDetailId: 'pick', quantity: 2, scannedSlotCode: 'OLD-PROOF' },
        }
      : null
  )
  const hook = setup()
  await waitFor(() => expect(hook.result.current.contentDraft?.phase).toBe('ready'))
  act(() => hook.result.current.returnPick.open(sheet.lines[0]!))
  await waitFor(() => expect(hook.result.current.returnPick.recovery?.phase).toBe('choice'))
  act(() => hook.result.current.returnPick.recovery?.restore())
  expect(hook.result.current.returnPick.form.getValues()).toEqual({
    pickDetailId: 'pick',
    quantity: 2,
    scannedSlotCode: '',
  })
  expect(fixture.send).not.toHaveBeenCalled()
})

it('journals an escalation before sending and blocks a replacement after an unknown result', async () => {
  vi.mocked(formDraftStorage.read).mockResolvedValue(null)
  fixture.send.mockRejectedValue(new Error('Network Error'))
  const hook = setup()
  await waitFor(() => expect(hook.result.current.contentDraft?.phase).toBe('ready'))
  act(() => hook.result.current.escalate.open(sheet.lines[0]!))
  await waitFor(() => expect(hook.result.current.escalate.recovery?.phase).toBe('ready'))
  const values = { reasonCode: 'NotFound' as const, note: 'Không tìm thấy hàng' }
  await act(async () => {
    await expect(hook.result.current.escalate.submit(values)).rejects.toThrow('Network Error')
  })
  expect(hook.result.current.escalate.recovery?.phase).toBe('pending')
  const marker = vi
    .mocked(formDraftStorage.write)
    .mock.calls.find(([input]) => input.kind === 'pending')?.[0]
  expect(marker?.values).toMatchObject({
    operation: 'EscalateTransferPick',
    request: { reasonCode: 'NotFound', note: values.note },
  })
  await act(async () => {
    await expect(hook.result.current.escalate.submit(values)).rejects.toThrow('khôi phục')
  })
  expect(fixture.send).toHaveBeenCalledTimes(1)
})

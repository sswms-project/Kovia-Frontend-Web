import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { UseFormReturn } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PutawayFormValues } from '../schemas/inbound.schema'
import type { GoodsReceiptDetail } from '../types/inbound.types'
import InboundPutawayDetailPage from './InboundPutawayDetailPage'

const state = vi.hoisted(() => ({
  receipt: {} as GoodsReceiptDetail,
  phase: 'ready',
  discard: vi.fn(),
  refetch: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/stores/auth.store', () => ({
  useAuthStore: (select: (store: unknown) => unknown) =>
    select({ user: { id: 'staff', tenantId: 'tenant' } }),
}))
vi.mock('@/features/auth/hooks/use-auth', () => ({
  useMeQuery: () => ({ data: { permissions: [] } }),
}))
vi.mock('@/features/warehouse/hooks/use-warehouse', () => ({
  useWarehouseLayoutQuery: () => ({ data: [] }),
}))
vi.mock('@/hooks/use-form-draft', () => ({
  useFormDraft: () => ({ phase: state.phase, discard: state.discard }),
}))
vi.mock('@/components/forms/FormDraftNotice', () => ({ FormDraftNotice: () => null }))
vi.mock('../hooks/use-inbound', () => {
  const mutation = () => ({ isPending: false, mutateAsync: vi.fn() })
  return {
    useGoodsReceiptQuery: () => ({ data: state.receipt, refetch: state.refetch }),
    useInboundAllowedActionsQuery: () => ({ data: { allowedActions: ['PutAway'] } }),
    usePutawayHeldSlotsQuery: () => ({ data: [] }),
    usePutawayMutation: mutation,
    useSavePutawayPlanMutation: mutation,
    useCancelPutawayTaskMutation: mutation,
    useReconcilePutawayCancellationMutation: mutation,
    useUploadPutawayEvidenceMutation: mutation,
  }
})
vi.mock('../hooks/use-warehouse-task-assignment-access', () => ({
  useWarehouseTaskAssignmentAccess: () => ({ currentUserId: 'staff', canAssign: false }),
}))
vi.mock('../hooks/use-assign-warehouse-task', () => ({ useAssignWarehouseTask: () => ({}) }))
vi.mock('../hooks/use-receipt-damage-isolation', () => ({ useReceiptDamageIsolation: () => ({}) }))
vi.mock('../hooks/use-putaway-plan-editor', () => ({ usePutawayPlanEditor: () => ({}) }))
vi.mock('../hooks/use-putaway-form-suggestions', () => ({ usePutawayFormSuggestions: () => ({}) }))
vi.mock('../components/ReceiptDamageIsolationDialog', () => ({
  ReceiptDamageIsolationDialog: () => null,
}))
vi.mock('../components/TaskAssignment', () => ({ AssignWarehouseTaskDialog: () => null }))
vi.mock('../components/ReceiptDetailPage', () => ({ PutawayPlanSheet: () => null }))
vi.mock('../components/PutawayDetailPage', async () => ({
  PutawayVersionDialog: (await import('../components/PutawayDetailPage/PutawayVersionDialog'))
    .PutawayVersionDialog,
  CancelPutawayDialog: () => null,
  PutawayForm: ({ form }: { form: UseFormReturn<PutawayFormValues> }) => (
    <>
      <input aria-label="Lý do" {...form.register('overrideReason')} />
      <output data-testid="allocations">{JSON.stringify(form.watch('lines'))}</output>
    </>
  ),
}))

function receiptWithPlan(version: string, slotId: string): GoodsReceiptDetail {
  return {
    ...state.receipt,
    version,
    items: [
      {
        id: 'item',
        inboundRequestItemId: 'request-item',
        remainingPutAwayQuantity: 2,
        baseUnitId: 'unit',
        enteredUnitId: 'unit',
        enteredQuantity: 2,
        receivedQuantity: 2,
        conversionFactor: 1,
        putAwayPlan: [{ slotId, quantity: 2 }],
      },
    ],
  } as unknown as GoodsReceiptDetail
}

function mount() {
  const client = new QueryClient()
  const page = () => (
    <QueryClientProvider client={client}>
      <InboundPutawayDetailPage receiptId="receipt-1" />
    </QueryClientProvider>
  )
  return { ...render(page()), page }
}

beforeEach(() => {
  state.receipt = {
    id: 'receipt-1',
    version: 'v1',
    warehouseId: 'warehouse',
    status: 'Approved',
    putAwayAssignedTo: 'staff',
    items: [],
  } as unknown as GoodsReceiptDetail
  state.phase = 'ready'
  state.discard.mockReset().mockResolvedValue(undefined)
  state.refetch.mockReset().mockImplementation(async () => ({ data: state.receipt }))
})

describe('putaway server version reconciliation', () => {
  it('keeps dirty input and allocations together until the changed plan is explicitly accepted', async () => {
    state.receipt = receiptWithPlan('v1', 'slot-old')
    const view = mount()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Nhập dở' } })
    })
    state.receipt = receiptWithPlan('v2', 'slot-new')
    view.rerender(view.page())
    expect(screen.getByLabelText('Lý do')).toHaveValue('Nhập dở')
    expect(screen.getByLabelText('Lý do')).toBeDisabled()
    expect(screen.getByTestId('allocations')).toHaveTextContent('slot-old')
    expect(screen.getByTestId('allocations')).not.toHaveTextContent('slot-new')
    fireEvent.click(screen.getByRole('button', { name: 'Đối chiếu bản mới' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mở bản mới' }))
    await waitFor(() => expect(screen.getByLabelText('Lý do')).toBeEnabled())
    expect(screen.getByTestId('allocations')).toHaveTextContent('slot-new')
    expect(screen.getByLabelText('Lý do')).toHaveValue('')
  })

  it('updates clean allocations along with their version', async () => {
    state.receipt = receiptWithPlan('v1', 'slot-old')
    const view = mount()
    state.receipt = receiptWithPlan('v2', 'slot-new')
    view.rerender(view.page())
    await waitFor(() => expect(screen.getByTestId('allocations')).toHaveTextContent('slot-new'))
    expect(screen.getByLabelText('Lý do')).toBeEnabled()
    expect(state.discard).not.toHaveBeenCalled()
  })

  it('keeps allocations consistent if another update arrives during draft cleanup', async () => {
    state.receipt = receiptWithPlan('v1', 'slot-old')
    const view = mount()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Nhập dở' } })
    })
    const next = receiptWithPlan('v2', 'slot-next')
    state.receipt = next
    view.rerender(view.page())
    let finishDiscard!: () => void
    state.discard.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishDiscard = resolve
        })
    )
    state.refetch.mockResolvedValue({ data: next })
    fireEvent.click(screen.getByRole('button', { name: 'Đối chiếu bản mới' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mở bản mới' }))
    await waitFor(() => expect(state.discard).toHaveBeenCalled())
    state.receipt = receiptWithPlan('v3', 'slot-latest')
    view.rerender(view.page())
    await act(async () => finishDiscard())
    await waitFor(() => expect(screen.getByLabelText('Lý do')).toBeEnabled())
    expect(screen.getByTestId('allocations')).toHaveTextContent('slot-latest')
    expect(screen.getByTestId('allocations')).not.toHaveTextContent('slot-next')
  })

  it('follows a newer version when there is no unsaved input', async () => {
    const view = mount()
    state.receipt = { ...state.receipt, version: 'v2' }
    view.rerender(view.page())
    await waitFor(() => expect(screen.getByLabelText('Lý do')).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Đối chiếu bản mới' })).not.toBeInTheDocument()
    expect(state.discard).not.toHaveBeenCalled()
  })

  it('keeps dirty input until the user explicitly opens the newer version', async () => {
    const view = mount()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Nội dung đang nhập' } })
    })
    state.receipt = { ...state.receipt, version: 'v2' }
    view.rerender(view.page())
    expect(screen.getByLabelText('Lý do')).toHaveValue('Nội dung đang nhập')
    expect(screen.getByLabelText('Lý do')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Đối chiếu bản mới' }))
    fireEvent.click(screen.getByRole('button', { name: 'Giữ nội dung' }))
    expect(state.discard).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Đối chiếu bản mới' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mở bản mới' }))
    await waitFor(() => expect(screen.getByLabelText('Lý do')).toBeEnabled())
    expect(screen.getByLabelText('Lý do')).toHaveValue('')
    expect(state.discard).toHaveBeenCalledOnce()
  })

  it('does not discard input if fetching the new version fails', async () => {
    const view = mount()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Giữ lại lý do' } })
    })
    state.receipt = { ...state.receipt, version: 'v2' }
    view.rerender(view.page())
    state.refetch.mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Đối chiếu bản mới' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mở bản mới' }))
    await waitFor(() => expect(state.refetch).toHaveBeenCalledOnce())
    expect(state.discard).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Lý do')).toHaveValue('Giữ lại lý do')
  })

  it('does not allow replacing an unresolved command', () => {
    const view = mount()
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Đang gửi' } })
    state.phase = 'pending'
    state.receipt = { ...state.receipt, version: 'v2' }
    view.rerender(view.page())
    expect(screen.getByRole('button', { name: 'Đối chiếu bản mới' })).toBeDisabled()
    expect(state.discard).not.toHaveBeenCalled()
  })
})

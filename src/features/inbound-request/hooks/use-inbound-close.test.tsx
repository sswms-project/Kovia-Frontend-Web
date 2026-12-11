import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useReconcileInboundRequestMutation } from './use-inbound-requests'

const close = vi.hoisted(() => vi.fn())
vi.mock('../services/inbound-request.service', () => ({
  inboundRequestService: { closeRemainingInboundQuantity: close },
}))
vi.mock('@/stores/auth.store', () => {
  const store = { user: { id: 'user', tenantId: 'tenant', loginSessionId: 'session' } }
  return {
    useAuthStore: Object.assign((selector: (state: typeof store) => unknown) => selector(store), {
      getState: () => store,
    }),
  }
})

beforeEach(() => {
  sessionStorage.clear()
  close.mockReset()
})

function mount() {
  const client = new QueryClient()
  return renderHook(() => useReconcileInboundRequestMutation('request'), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}
const command = {
  inboundRequestId: 'request',
  action: 'closeRemaining' as const,
  reason: 'Không nhận tiếp',
  expectedVersion: 'AQ==',
}

it('reuses the exact command after an unknown response, including after remount', async () => {
  close.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: null })
  const first = mount()
  await act(async () => {
    await expect(first.result.current.mutateAsync(command)).rejects.toThrow('offline')
  })
  const original = close.mock.calls[0]?.[1]
  first.unmount()
  const next = mount()
  await act(async () => {
    await next.result.current.mutateAsync(command)
  })
  expect(close.mock.calls[1]?.[1]).toEqual(original)
  expect(sessionStorage.length).toBe(0)
})

it('blocks replacing unresolved content', async () => {
  close.mockRejectedValue(new Error('offline'))
  const view = mount()
  await act(async () => {
    await expect(view.result.current.mutateAsync(command)).rejects.toThrow()
  })
  await act(async () => {
    await expect(view.result.current.mutateAsync({ ...command, reason: 'Khác' })).rejects.toThrow(
      'chưa rõ kết quả'
    )
  })
  expect(close).toHaveBeenCalledTimes(1)
})

it('restores the pending reason and replays its original version after remount', async () => {
  close.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: null })
  const first = mount()
  await act(async () => {
    await expect(first.result.current.mutateAsync(command)).rejects.toThrow('offline')
  })
  const original = close.mock.calls[0]?.[1]
  first.unmount()
  const reopened = mount()
  await waitFor(() => expect(reopened.result.current.pendingClose?.reason).toBe(command.reason))
  await act(async () => {
    await reopened.result.current.retryPendingClose()
  })
  expect(close.mock.calls[1]?.[1]).toEqual(original)
  expect(sessionStorage.length).toBe(0)
})

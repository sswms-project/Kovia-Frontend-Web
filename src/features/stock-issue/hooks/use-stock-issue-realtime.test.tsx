import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { NotificationHubContext } from '@/features/platform-services/providers/notification-hub-context'
import type { HubConnection } from '@microsoft/signalr'
import { useStockIssueRealtime } from './use-stock-issue-realtime'

describe('stock issue realtime', () => {
  it('refreshes a list on reconnect/focus and unsubscribes when disabled', async () => {
    const client = new QueryClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const connection = { on: vi.fn(), off: vi.fn() }
    let session = 1
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <NotificationHubContext.Provider
          value={{ connection: connection as unknown as HubConnection, session }}
        >
          {children}
        </NotificationHubContext.Provider>
      </QueryClientProvider>
    )
    const { rerender, unmount } = renderHook(
      ({ enabled }) => useStockIssueRealtime(null, enabled),
      { wrapper, initialProps: { enabled: true } }
    )
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2))
    session++
    rerender({ enabled: true })
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(4))
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(6))
    expect(invalidate).toHaveBeenCalledWith(
      { queryKey: ['stock-issue-requests', 'list'] },
      { cancelRefetch: false }
    )
    rerender({ enabled: false })
    invalidate.mockClear()
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(invalidate).not.toHaveBeenCalled()
    expect(connection.off).toHaveBeenCalled()
    unmount()
    client.clear()
  })
  it('refreshes progress/actions for its own document, ignores malformed/foreign hints, and cleans up', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const callbacks = new Map<string, (event: unknown) => void>()
    const connection = { on: vi.fn((name, handler) => callbacks.set(name, handler)), off: vi.fn() }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const cancel = vi.spyOn(client, 'cancelQueries')
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <NotificationHubContext.Provider
          value={{ connection: connection as unknown as HubConnection, session: 1 }}
        >
          {children}
        </NotificationHubContext.Provider>
      </QueryClientProvider>
    )
    const { unmount } = renderHook(() => useStockIssueRealtime(id, true, id), { wrapper })
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2))
    cancel.mockClear()
    invalidate.mockClear()
    act(() => {
      callbacks.get('StockIssueChanged')?.({ warehouseId: 'invalid' })
      callbacks.get('StockIssueChanged')?.({
        warehouseId: '22222222-2222-4222-8222-222222222222',
      })
    })
    expect(cancel).not.toHaveBeenCalled()
    act(() => {
      callbacks.get('StockIssueChanged')?.({ warehouseId: id })
    })
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2))
    expect(invalidate).toHaveBeenCalledWith(
      { queryKey: ['stock-issue-requests', 'detail', id] },
      { cancelRefetch: false }
    )
    expect(invalidate).toHaveBeenCalledWith(
      {
        queryKey: ['stock-issue-requests', 'editing-actions', id],
      },
      { cancelRefetch: false }
    )
    unmount()
    expect(connection.off).toHaveBeenCalledWith('StockIssueChanged', expect.any(Function))
    client.clear()
  })
})

it('finishes slow reads during a burst, queues one trailing read and refreshes active previews', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const callbacks = new Map<string, (payload: unknown) => void>()
  const connection = { on: vi.fn((name, handler) => callbacks.set(name, handler)), off: vi.fn() }
  const resolvers: Array<() => void> = []
  let version = 1
  const detailKey = ['stock-issue-requests', 'detail', 'preview']
  client.setQueryData(detailKey, 0)
  client.setQueryData(['stock-issue-requests', 'detail', 'inactive'], 0)
  const cancel = vi.spyOn(client, 'cancelQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <NotificationHubContext.Provider
        value={{ connection: connection as unknown as HubConnection, session: 1 }}
      >
        {children}
      </NotificationHubContext.Provider>
    </QueryClientProvider>
  )
  const { unmount } = renderHook(
    () => {
      useQuery({
        queryKey: detailKey,
        queryFn: () => {
          const captured = version
          return new Promise<number>((resolve) => resolvers.push(() => resolve(captured)))
        },
      })
      useStockIssueRealtime(null)
    },
    { wrapper }
  )
  await waitFor(() => expect(resolvers).toHaveLength(1))
  const cancellations = cancel.mock.calls.length
  version = 2
  act(() => {
    for (let i = 0; i < 10; i++)
      callbacks.get('StockIssueChanged')?.({ warehouseId: '11111111-1111-4111-8111-111111111111' })
  })
  expect(cancel).toHaveBeenCalledTimes(cancellations)
  await act(async () => {
    resolvers[0]?.()
  })
  await waitFor(() => expect(resolvers).toHaveLength(2))
  expect(client.getQueryData(detailKey)).toBe(1)
  await act(async () => {
    resolvers[1]?.()
  })
  await waitFor(() => expect(client.getQueryData(detailKey)).toBe(2))
  expect(client.getQueryData(['stock-issue-requests', 'detail', 'inactive'])).toBe(0)
  unmount()
  client.clear()
})

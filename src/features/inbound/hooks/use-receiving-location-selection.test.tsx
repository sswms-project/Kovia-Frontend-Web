import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useReceivingLocationSelection } from './use-receiving-location-selection'

const fixture = vi.hoisted(() => ({ items: [] as { id: string; isSuggested?: boolean }[] }))
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: { items: fixture.items }, isError: false, isFetching: false }),
}))
vi.mock('@/hooks/use-debounced-value', () => ({ useDebouncedValue: <T,>(value: T) => value }))
beforeEach(() => {
  fixture.items = [{ id: 'suggested', isSuggested: true }, { id: 'saved' }]
})
it('retains default suggestion selection for existing callers', () => {
  const hook = renderHook(() => useReceivingLocationSelection('warehouse', 'session', true))
  expect(hook.result.current.selected?.id).toBe('suggested')
  act(() => hook.result.current.choose('saved'))
  expect(hook.result.current.selected?.id).toBe('saved')
})
it('uses a restored ID only when it belongs to the current server response', () => {
  const hook = renderHook(() =>
    useReceivingLocationSelection('warehouse', 'session', true, false, undefined, 'saved')
  )
  expect(hook.result.current.selected?.id).toBe('saved')
})
it('does not silently replace an unavailable restored location with the suggested one', () => {
  const hook = renderHook(() =>
    useReceivingLocationSelection('warehouse', 'session', true, false, undefined, 'removed')
  )
  expect(hook.result.current.selected).toBeNull()
})
it('does not retain the previous in-memory selection after restoring another draft location', () => {
  const hook = renderHook(
    ({ id }) => useReceivingLocationSelection('warehouse', 'session', true, false, undefined, id),
    { initialProps: { id: 'suggested' } }
  )
  act(() => hook.result.current.choose('suggested'))
  hook.rerender({ id: 'saved' })
  expect(hook.result.current.selected?.id).toBe('saved')
})

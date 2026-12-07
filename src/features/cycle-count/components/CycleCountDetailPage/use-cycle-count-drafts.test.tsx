import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { formDraftStorage } from '@/lib/form-draft-storage'
import { useAuthStore } from '@/stores/auth.store'
import { getCycleCountDraftKey, useCycleCountDrafts } from './use-cycle-count-drafts'

vi.mock('@/lib/form-draft-storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/form-draft-storage')>()),
  formDraftStorage: { read: vi.fn(), write: vi.fn() },
}))
const key = getCycleCountDraftKey('count', 1, 'user')
const original = JSON.stringify({
  quantities: { item: '12,' },
  damaged: {},
  notes: { item: 'nhập dở' },
  damage: { item: { reason: 'hỏng hộp', evidence: [{ id: 'old-proof', fileName: 'old.png' }] } },
})
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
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
  vi.mocked(formDraftStorage.read).mockResolvedValue(null)
  vi.mocked(formDraftStorage.write).mockImplementation(async (value, _revision, guard) => {
    guard()
    return { ...value, schemaVersion: 1, revision: 'r1', savedAt: Date.now() }
  })
})
it('does not apply or erase legacy data automatically', async () => {
  localStorage.setItem(key, original)
  const hook = renderHook(() => useCycleCountDrafts(key, 'v1'))
  await waitFor(() => expect(hook.result.current.legacy).not.toBeNull())
  expect(hook.result.current.drafts).toEqual({})
  expect(localStorage.getItem(key)).toBe(original)
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})
it('removes the legacy source only after a successful IndexedDB write and drops old evidence', async () => {
  localStorage.setItem(key, original)
  const hook = renderHook(() => useCycleCountDrafts(key, 'v1'))
  await waitFor(() => expect(hook.result.current.legacy).not.toBeNull())
  await act(() => hook.result.current.importLegacy())
  expect(formDraftStorage.write).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'content',
      values: expect.objectContaining({
        quantities: { item: '12,' },
        damage: { item: { reason: 'hỏng hộp', evidence: [] } },
      }),
    }),
    null,
    expect.any(Function),
    false
  )
  expect(localStorage.getItem(key)).toBeNull()
})
it('keeps the legacy original when target storage rejects the migration', async () => {
  localStorage.setItem(key, original)
  vi.mocked(formDraftStorage.write).mockRejectedValue(new Error('quota'))
  const hook = renderHook(() => useCycleCountDrafts(key, 'v1'))
  await waitFor(() => expect(hook.result.current.legacy).not.toBeNull())
  await act(() => hook.result.current.importLegacy())
  expect(localStorage.getItem(key)).toBe(original)
})
it('keeps malformed JSON and does not let it overwrite the current form', async () => {
  localStorage.setItem(key, '{broken')
  const hook = renderHook(() => useCycleCountDrafts(key, 'v1'))
  await waitFor(() => expect(hook.result.current.legacyError).toBeTruthy())
  expect(hook.result.current.drafts).toEqual({})
  expect(localStorage.getItem(key)).toBe('{broken')
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})

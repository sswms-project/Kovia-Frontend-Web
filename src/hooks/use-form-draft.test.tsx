import { act, renderHook, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth.store'
import { formDraftStorage, type FormDraftRecord } from '@/lib/form-draft-storage'
import { useFormDraft } from './use-form-draft'
import {
  stockIssueContentSchema,
  stockIssueDraftDefaultsSchema,
  hasStockIssueDraftContent,
} from '@/features/stock-issue/schemas/stock-issue-content.schema'
import { toOperationalDateTimeInput } from '@/lib/operational-date-time'

vi.mock('@/lib/form-draft-storage', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/form-draft-storage')>()
  return { ...original, formDraftStorage: { read: vi.fn(), write: vi.fn() } }
})
let stored: FormDraftRecord | null
beforeEach(() => {
  vi.clearAllMocks()
  stored = null
  useAuthStore.setState({
    user: {
      id: 'user',
      tenantId: 'tenant',
      loginSessionId: 'session',
      fullName: '',
      email: '',
      role: 'Tenant Owner',
      isActive: true,
    },
  })
  vi.mocked(formDraftStorage.read).mockImplementation(async () => stored)
  vi.mocked(formDraftStorage.write).mockImplementation(async (value, expected, guard) => {
    guard()
    if ((stored?.revision ?? null) !== expected) throw new Error('revision conflict')
    stored = { ...value, schemaVersion: 1, revision: crypto.randomUUID(), savedAt: Date.now() }
    return stored
  })
})
function setup(hasContent?: (values: { code: string }) => boolean) {
  return renderHook(
    ({ version, enabled }) => {
      const form = useForm({ defaultValues: { code: '' } })
      const draft = useFormDraft({
        form,
        scope: 'scope',
        version,
        enabled,
        hasContent,
        parse: (value) => {
          if (
            !value ||
            typeof value !== 'object' ||
            !('code' in value) ||
            typeof value.code !== 'string'
          )
            throw new Error('bad draft')
          return { code: value.code }
        },
      })
      return { form, draft }
    },
    { initialProps: { version: 'v1', enabled: true } }
  )
}
it('does not persist server hydration; saves edits only after readiness', async () => {
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => f.result.current.form.reset({ code: 'server' }))
  expect(formDraftStorage.write).not.toHaveBeenCalled()
  act(() => f.result.current.form.setValue('code', 'edited', { shouldDirty: true }))
  await waitFor(() => expect(stored?.values).toEqual({ code: 'edited' }), { timeout: 1500 })
})

const emptyIssue = {
  stockIssueRequestCode: '',
  warehouseId: '',
  stockRecipientId: '',
  purpose: '',
  referenceCode: '',
  note: '',
  issueDate: '2026-12-14T09:00',
  lines: [{ productId: '', unitId: '', note: '', quantity: 1 }],
}
function setupIssue() {
  return renderHook(() => {
    const form = useForm({ defaultValues: emptyIssue })
    const draft = useFormDraft({
      form,
      scope: 'scope',
      version: 'v1',
      enabled: true,
      parse: (value) => stockIssueContentSchema.parse(value),
      hasContent: hasStockIssueDraftContent,
      getContentDefaults: () => stockIssueDraftDefaultsSchema.parse(form.formState.defaultValues),
      onRestoreDefaults: (value) => {
        const parsed = stockIssueDraftDefaultsSchema.safeParse(value)
        if (parsed.success) form.reset({ ...form.getValues(), ...parsed.data })
      },
    })
    return { form, draft }
  })
}

it('restores a date-only edit with its custom code against the original defaults', async () => {
  const f = setupIssue()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  const editedDate = toOperationalDateTimeInput(new Date().toISOString())
  act(() => {
    f.result.current.form.setValue('stockIssueRequestCode', 'CUSTOM-001')
    f.result.current.form.setValue('issueDate', editedDate)
  })
  await waitFor(() => expect(stored?.kind).toBe('content'), { timeout: 1500 })
  expect(stored?.defaults).toEqual({
    warehouseId: '',
    stockRecipientId: '',
    issueDate: emptyIssue.issueDate,
  })
  f.unmount()
  const reopened = setupIssue()
  await waitFor(() => expect(reopened.result.current.draft.phase).toBe('choice'))
  act(() => reopened.result.current.draft.restore())
  expect(reopened.result.current.form.getValues()).toMatchObject({
    issueDate: editedDate,
    stockIssueRequestCode: 'CUSTOM-001',
  })
})

it('ignores inherited create-next defaults and retains them through restore and clearing edits', async () => {
  const f = setupIssue()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => f.result.current.form.reset({ ...emptyIssue, warehouseId: 'w', stockRecipientId: 'r' }))
  act(() => f.result.current.form.setValue('stockIssueRequestCode', 'NEXT'))
  await waitFor(() => expect(stored?.kind).toBe('deleted'), { timeout: 1500 })
  act(() => f.result.current.form.setValue('note', 'Giao buổi chiều'))
  await waitFor(() => expect(stored?.kind).toBe('content'), { timeout: 1500 })
  f.unmount()
  const reopened = setupIssue()
  await waitFor(() => expect(reopened.result.current.draft.phase).toBe('choice'))
  act(() => reopened.result.current.draft.restore())
  expect(reopened.result.current.form.formState.defaultValues).toMatchObject({
    warehouseId: 'w',
    stockRecipientId: 'r',
  })
  act(() => reopened.result.current.form.setValue('note', ''))
  await waitFor(() => expect(stored?.kind).toBe('deleted'), { timeout: 1500 })
})

it('preserves legacy stock issue content without provable defaults', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'r1',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'content',
    values: { ...emptyIssue, stockIssueRequestCode: 'OLD' },
  }
  const f = setupIssue()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('choice'))
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})

it('skips recovery for legacy content containing only ignored defaults', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'r1',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'content',
    values: { code: 'AUTO' },
  }
  const f = setup(() => false)
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  expect(f.result.current.form.getValues().code).toBe('')
})

it('keeps malformed content discardable at read and after a failed restore', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'bad',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'content',
    values: { code: 42 },
  }
  const f = setup(() => true)
  await waitFor(() => expect(f.result.current.draft.phase).toBe('choice'))
  expect(f.result.current.draft.error).not.toContain('invalid_type')
  await expect(f.result.current.draft.beforeSubmit('Create')).rejects.toThrow()
  act(() => f.result.current.draft.restore())
  expect(f.result.current.draft.phase).toBe('choice')
  await act(() => f.result.current.draft.discard())
  expect(stored?.kind).toBe('deleted')
  expect(f.result.current.draft.phase).toBe('ready')
})

it('keeps malformed pending payloads blocked without trying to parse or discard them', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'pending',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'pending',
    values: undefined,
  }
  const f = setup(() => true)
  await waitFor(() => expect(f.result.current.draft.phase).toBe('pending'))
  await expect(f.result.current.draft.discard()).rejects.toThrow()
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})

it('clears empty content on autosave and explicit keep without filtering pending commands', async () => {
  const f = setup(() => false)
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => f.result.current.form.setValue('code', 'AUTO', { shouldDirty: true }))
  await waitFor(() => expect(stored?.kind).toBe('deleted'), { timeout: 1500 })
  await act(() => f.result.current.draft.keep())
  expect(stored?.kind).toBe('deleted')
})

it('never ignores a pending marker even when its content is only defaults', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'r1',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'pending',
    values: { content: { code: 'AUTO' } },
  }
  const f = setup(() => false)
  await waitFor(() => expect(f.result.current.draft.phase).toBe('pending'))
  await expect(f.result.current.draft.beforeSubmit('replacement')).rejects.toThrow()
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})
it('restores only after explicit choice and never posts a command', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'r1',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'content',
    values: { code: 'saved' },
  }
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('choice'))
  expect(f.result.current.form.getValues().code).toBe('')
  act(() => f.result.current.draft.restore())
  expect(f.result.current.form.getValues().code).toBe('saved')
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})
it('keeps mismatched versions and pending records blocked', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'r1',
    version: 'old',
    savedAt: Date.now(),
    kind: 'content',
    values: { code: 'old' },
  }
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('stale'))
  await expect(f.result.current.draft.beforeSubmit('Create')).rejects.toThrow()
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})
it('writes a pending marker before dispatch; unknown outcome blocks replacement', async () => {
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  await act(() => f.result.current.draft.beforeSubmit('Create'))
  expect(stored?.kind).toBe('pending')
  await expect(f.result.current.draft.beforeSubmit('replacement')).rejects.toThrow()
  await act(() => f.result.current.draft.confirmed())
  expect(stored?.kind).toBe('deleted')
})
it('discard invalidates the outstanding timer and does not resurrect content', async () => {
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => f.result.current.form.setValue('code', 'discarded', { shouldDirty: true }))
  await act(() => f.result.current.draft.discard())
  await new Promise((resolve) => setTimeout(resolve, 550))
  expect(stored?.kind).toBe('deleted')
  expect(f.result.current.form.getValues().code).toBe('')
})

it('does not let a scheduled autosave overwrite a pending command', async () => {
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => f.result.current.form.setValue('code', 'before-send', { shouldDirty: true }))
  await act(() => f.result.current.draft.beforeSubmit('Create'))
  await new Promise((resolve) => setTimeout(resolve, 550))
  expect(stored?.kind).toBe('pending')
  expect(stored?.values).toEqual({ operation: 'Create', content: { code: 'before-send' } })
  expect(formDraftStorage.write).toHaveBeenCalledTimes(1)
})

it('does not dispatch when local storage fails, and preserves editable content', async () => {
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => f.result.current.form.setValue('code', 'unsaved', { shouldDirty: true }))
  vi.mocked(formDraftStorage.write).mockRejectedValueOnce(new Error('quota'))
  await act(async () => {
    await expect(f.result.current.draft.beforeSubmit('Create')).rejects.toThrow('quota')
  })
  expect(f.result.current.draft.phase).toBe('error')
  expect(f.result.current.form.getValues().code).toBe('unsaved')
  expect(stored).toBeNull()
})

it('does not save a delayed callback to a different authenticated session', async () => {
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('ready'))
  act(() => {
    f.result.current.form.setValue('code', 'old-session', { shouldDirty: true })
    useAuthStore.setState({ user: null })
  })
  await new Promise((resolve) => setTimeout(resolve, 550))
  expect(stored).toBeNull()
})

it('blocks a pending command even when its timestamp is older than the content TTL', async () => {
  stored = {
    schemaVersion: 1,
    key: 'scope',
    revision: 'r1',
    version: 'v1',
    savedAt: 1,
    kind: 'pending',
    values: { operation: 'Create', content: { code: 'pending' } },
  }
  const f = setup()
  await waitFor(() => expect(f.result.current.draft.phase).toBe('pending'))
  await expect(f.result.current.draft.discard()).rejects.toThrow()
})

it('cleans only the acknowledged revision after the server makes the document read-only', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  const submitted = hook.result.current.draft
  await act(() => submitted.beforeSubmit('Create'))
  hook.rerender({ version: 'v2', enabled: false })
  await act(() => submitted.confirmed())
  expect(stored?.kind).toBe('deleted')
})

it('does not delete a newer tab revision when an old server acknowledgement arrives', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  const submitted = hook.result.current.draft
  await act(() => submitted.beforeSubmit('Create'))
  stored = { ...stored!, revision: 'newer-tab', values: { operation: 'newer' } }
  await act(() => submitted.confirmed())
  expect(stored?.revision).toBe('newer-tab')
  expect(stored?.kind).toBe('pending')
})

it('does not let a callback from an old document version change the new recovery state', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  const old = hook.result.current.draft
  hook.rerender({ version: 'v2', enabled: true })
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  await expect(old.beforeSubmit('stale')).rejects.toThrow()
  expect(hook.result.current.draft.phase).toBe('ready')
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})

it('rereads the current version after acknowledging its previous-version command', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  const submitted = hook.result.current.draft
  await act(() => submitted.beforeSubmit('Update'))
  hook.rerender({ version: 'v2', enabled: true })
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('pending'))
  await act(() => submitted.confirmed())
  expect(stored?.kind).toBe('deleted')
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
})

it('allows an explicit online-only fallback after a quota failure, keeping unknown commands in memory', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  vi.mocked(formDraftStorage.write).mockRejectedValue(
    new DOMException('Storage full', 'QuotaExceededError')
  )
  await act(async () => {
    await expect(hook.result.current.draft.beforeSubmit('Create')).rejects.toThrow('Storage full')
  })
  expect(hook.result.current.draft.phase).toBe('error')
  expect(hook.result.current.draft.canContinueOnline).toBe(true)
  act(() => hook.result.current.draft.continueOnline())
  expect(hook.result.current.draft.onlineOnly).toBe(true)
  await expect(hook.result.current.draft.keep()).rejects.toThrow('Không lưu được trên trình duyệt')
  const submission = hook.result.current.draft
  await act(() => submission.beforeSubmit('Create', { code: 'online' }))
  expect(hook.result.current.draft.phase).toBe('pending')
  hook.rerender({ version: 'v2', enabled: true })
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('pending'))
  expect(hook.result.current.draft.onlineOnly).toBe(true)
  await expect(hook.result.current.draft.beforeSubmit('replacement')).rejects.toThrow()
  await expect(hook.result.current.draft.discard()).rejects.toThrow()
  await act(() => submission.confirmed())
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
})

it('does not offer online bypass when the old storage state could not be read', async () => {
  vi.mocked(formDraftStorage.read).mockRejectedValue(new DOMException('Blocked', 'SecurityError'))
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('error'))
  expect(hook.result.current.draft.canContinueOnline).not.toBe(true)
  expect(() => hook.result.current.draft.continueOnline()).toThrow()
  expect(formDraftStorage.write).not.toHaveBeenCalled()
})

it('never offers online bypass over a known pending record', async () => {
  stored = {
    key: 'scope',
    schemaVersion: 1,
    revision: 'r1',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'pending',
    values: { operation: 'unknown', content: { code: '' } },
  }
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('pending'))
  expect(() => hook.result.current.draft.continueOnline()).toThrow()
  expect(stored.kind).toBe('pending')
})

it('reports a failed discard without resetting input and resumes after an explicit successful retry', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  act(() => hook.result.current.form.setValue('code', 'kept input', { shouldDirty: true }))
  await waitFor(() => expect(stored?.values).toEqual({ code: 'kept input' }), { timeout: 1500 })
  vi.mocked(formDraftStorage.write).mockRejectedValueOnce(
    new DOMException('Quota', 'QuotaExceededError')
  )
  await act(async () => {
    await expect(hook.result.current.draft.discard()).rejects.toThrow('Quota')
  })
  expect(hook.result.current.draft.phase).toBe('error')
  expect(hook.result.current.form.getValues('code')).toBe('kept input')
  expect(stored?.kind).toBe('content')
  await act(() => hook.result.current.draft.discard())
  expect(hook.result.current.draft.phase).toBe('ready')
  act(() => hook.result.current.form.setValue('code', 'next input', { shouldDirty: true }))
  await waitFor(() => expect(stored?.values).toEqual({ code: 'next input' }), { timeout: 1500 })
})
it('keeps the other tab revision after discard conflicts and rereads it before continuing', async () => {
  const hook = setup()
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('ready'))
  stored = {
    key: 'scope',
    schemaVersion: 1,
    revision: 'other',
    version: 'v1',
    savedAt: Date.now(),
    kind: 'content',
    values: { code: 'other tab' },
  }
  await act(async () => {
    await expect(hook.result.current.draft.discard()).rejects.toThrow('revision conflict')
  })
  expect(hook.result.current.draft.phase).toBe('error')
  expect(stored.revision).toBe('other')
  act(() => hook.result.current.draft.retry())
  await waitFor(() => expect(hook.result.current.draft.phase).toBe('choice'))
  expect(stored.values).toEqual({ code: 'other tab' })
})

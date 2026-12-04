import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ error: vi.fn(), warning: vi.fn(), success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('../services/ai-assistant.service', () => ({
  aiAssistantService: { confirmAction: vi.fn() },
}))

import { aiAssistantService } from '../services/ai-assistant.service'
import {
  AI_CONFIRM_RESULT_UNKNOWN_MESSAGE,
  useConfirmAiActionMutation,
} from './use-ai-draft-actions'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>
  )
}

afterEach(() => vi.clearAllMocks())

describe('useConfirmAiActionMutation', () => {
  it('says the result is unknown, not axios English, when the confirm got no answer in time', async () => {
    vi.mocked(aiAssistantService.confirmAction).mockRejectedValue({
      statusCode: 500,
      message: 'timeout of 30000ms exceeded',
    })
    const { result } = renderHook(() => useConfirmAiActionMutation(), { wrapper })

    await act(async () => {
      await result.current
        .mutateAsync({ draftId: 'd1', conversationId: null })
        .catch(() => undefined)
    })

    expect(toast.warning).toHaveBeenCalledWith(AI_CONFIRM_RESULT_UNKNOWN_MESSAGE)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('still shows the server message for an ordinary refusal', async () => {
    vi.mocked(aiAssistantService.confirmAction).mockRejectedValue({
      statusCode: 403,
      message: 'Bạn không còn quyền thực hiện thao tác này.',
    })
    const { result } = renderHook(() => useConfirmAiActionMutation(), { wrapper })

    await act(async () => {
      await result.current
        .mutateAsync({ draftId: 'd1', conversationId: null })
        .catch(() => undefined)
    })

    expect(toast.error).toHaveBeenCalledWith('Bạn không còn quyền thực hiện thao tác này.')
    expect(toast.warning).not.toHaveBeenCalled()
  })
})

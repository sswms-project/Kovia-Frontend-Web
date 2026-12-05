import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useAiChatStreamStore } from '@/stores/ai-chat-stream.store'
import { useAiPanelPreferences } from './use-ai-panel-preferences'

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
}

describe('useAiPanelPreferences', () => {
  it("drops the previous user's chat turn when another user signs in", () => {
    const { rerender } = renderHook(({ userId }) => useAiPanelPreferences(userId), {
      wrapper,
      initialProps: { userId: 'user-a' as string | null },
    })
    // User A's turn is still on screen (failed or stopped) when A signs out.
    const controller = useAiChatStreamStore.getState().start(null, 'Câu hỏi của A')

    rerender({ userId: 'user-b' })

    expect(controller!.signal.aborted).toBe(true)
    expect(useAiChatStreamStore.getState().stream).toBeNull()
  })
})

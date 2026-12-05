import { describe, expect, it } from 'vitest'

import { useAiChatStreamStore } from './ai-chat-stream.store'

describe('useAiChatStreamStore.reset', () => {
  it('aborts the running turn and forgets it, so the next account starts clean', () => {
    const controller = useAiChatStreamStore.getState().start(null, 'Tồn QI-MULTI còn bao nhiêu?')
    expect(controller).not.toBeNull()

    useAiChatStreamStore.getState().reset()

    const state = useAiChatStreamStore.getState()
    expect(controller!.signal.aborted).toBe(true)
    expect(state.stream).toBeNull()
    expect(state.controller).toBeNull()
    expect(state.summaries).toEqual({})
    // A new turn can start right away (the old one no longer counts as running).
    expect(useAiChatStreamStore.getState().start(null, 'Câu mới')).not.toBeNull()
  })
})

import { describe, expect, it } from 'vitest'

import {
  AI_DRAFT_STATUSES,
  type AiChatResponse,
  type AiConversationMessages,
  type AiDraftStatusInfo,
  type AiMessage,
} from '../types/ai-assistant.types'
import {
  appendAiChatTurn,
  findAiDraftRevision,
  mergeAiDrafts,
  updateAiDraftStatus,
} from './ai-conversation-cache'

function draft(
  draftId: string,
  status: AiDraftStatusInfo['status'],
  revision = 'AAAA'
): AiDraftStatusInfo {
  return {
    draftId,
    action: 'create_stock_issue_request',
    status,
    resultEntityId: null,
    expiresAt: '2026-12-03T07:03:37Z',
    revision,
    editable: true,
  }
}

function message(id: string, role: string, content: string): AiMessage {
  return { id, role, content, cards: [], createdAt: '2026-12-03T06:40:00Z' } as unknown as AiMessage
}

describe('mergeAiDrafts', () => {
  it('replaces a draft by id, keeps the others and adds new ones', () => {
    const merged = mergeAiDrafts(
      [draft('old', AI_DRAFT_STATUSES.pending), draft('other', AI_DRAFT_STATUSES.pending)],
      [draft('old', AI_DRAFT_STATUSES.cancelled), draft('new', AI_DRAFT_STATUSES.pending)]
    )

    expect(merged.map((item) => [item.draftId, item.status])).toEqual([
      ['old', 'Cancelled'],
      ['other', 'Pending'],
      ['new', 'Pending'],
    ])
  })
})

describe('appendAiChatTurn', () => {
  it('shows a superseded draft as cancelled as soon as the turn that replaced it returns (F10)', () => {
    // 5 cái drafted, then the same conversation asks for 7 cái: the BE cancels the first draft and
    // returns it in `drafts` next to the new one.
    const current: AiConversationMessages = {
      conversationId: 'c1',
      title: 'Xuất 5 cái Pin AA',
      messages: [message('m1', 'User', 'Xuất 5 cái'), message('m2', 'Assistant', 'Đã lập nháp')],
      drafts: [draft('five', AI_DRAFT_STATUSES.pending)],
    }
    const response: AiChatResponse = {
      conversationId: 'c1',
      userMessage: message('m3', 'User', 'Đổi thành 7 cái'),
      assistantMessage: message('m4', 'Assistant', 'Đã lập nháp mới'),
      drafts: [
        draft('five', AI_DRAFT_STATUSES.cancelled),
        draft('seven', AI_DRAFT_STATUSES.pending),
      ],
    }

    const next = appendAiChatTurn(current, response)

    expect(next.title).toBe('Xuất 5 cái Pin AA')
    expect(next.messages.map((item) => item.id)).toEqual(['m1', 'm2', 'm3', 'm4'])
    expect(next.drafts.map((item) => [item.draftId, item.status])).toEqual([
      ['five', 'Cancelled'],
      ['seven', 'Pending'],
    ])
  })

  it('seeds a new conversation titled after the first message', () => {
    const next = appendAiChatTurn(undefined, {
      conversationId: 'c2',
      userMessage: message('m1', 'User', 'Chuyển 10 cái'),
      assistantMessage: message('m2', 'Assistant', 'Đã lập nháp'),
      drafts: [draft('t1', AI_DRAFT_STATUSES.pending)],
    })

    expect(next).toMatchObject({ conversationId: 'c2', title: 'Chuyển 10 cái' })
    expect(next.drafts).toHaveLength(1)
  })
})

describe('updateAiDraftStatus and findAiDraftRevision', () => {
  it('marks only the confirmed draft executed and reads the revision confirm sends back', () => {
    const current: AiConversationMessages = {
      conversationId: 'c1',
      title: 't',
      messages: [],
      drafts: [
        draft('a', AI_DRAFT_STATUSES.pending, 'REV-A'),
        draft('b', AI_DRAFT_STATUSES.pending),
      ],
    }

    const next = updateAiDraftStatus(current, {
      draftId: 'a',
      status: AI_DRAFT_STATUSES.executed,
      resultEntityId: 'doc-1',
    })

    expect(next?.drafts.map((item) => [item.draftId, item.status, item.resultEntityId])).toEqual([
      ['a', 'Executed', 'doc-1'],
      ['b', 'Pending', null],
    ])
    expect(findAiDraftRevision(current, 'a')).toBe('REV-A')
    expect(findAiDraftRevision(current, 'missing')).toBeNull()
    expect(
      updateAiDraftStatus(undefined, {
        draftId: 'a',
        status: AI_DRAFT_STATUSES.executed,
        resultEntityId: null,
      })
    ).toBeUndefined()
  })
})

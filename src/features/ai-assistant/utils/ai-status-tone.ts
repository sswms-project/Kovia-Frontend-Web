import {
  INBOUND_REQUEST_STATUS,
  INBOUND_REQUEST_STATUSES,
  type InboundRequestStatus,
} from '@/features/inbound-request/types/inbound-request.types'
import { INBOUND_REQUEST_STATUS_LABELS } from '@/features/inbound-request/utils/inbound-request-format'

export type AiStatusTone = 'danger' | 'warning' | 'progress' | 'success' | 'neutral'

export interface AiStatusDisplay {
  readonly label: string
  readonly tone: AiStatusTone
}

/** Same grouping as `InboundRequestStatusBadge`, so a status reads the same in the chat and on the page. */
const INBOUND_STATUS_TONES: Record<InboundRequestStatus, AiStatusTone> = {
  [INBOUND_REQUEST_STATUS.Draft]: 'neutral',
  [INBOUND_REQUEST_STATUS.PendingApproval]: 'progress',
  [INBOUND_REQUEST_STATUS.Approved]: 'success',
  [INBOUND_REQUEST_STATUS.Rejected]: 'danger',
  [INBOUND_REQUEST_STATUS.Sent]: 'progress',
  [INBOUND_REQUEST_STATUS.Confirmed]: 'success',
  [INBOUND_REQUEST_STATUS.PartiallyReceived]: 'progress',
  [INBOUND_REQUEST_STATUS.Received]: 'success',
  [INBOUND_REQUEST_STATUS.Cancelled]: 'danger',
  [INBOUND_REQUEST_STATUS.Closed]: 'success',
}

/** Labels the AI service already writes into result lists (cards/result_cards.py, cards/insights.py). */
const KNOWN_LABEL_TONES: Readonly<Record<string, AiStatusTone>> = {
  Nháp: 'neutral',
  'Đã duyệt': 'success',
  'Nhận một phần': 'progress',
  'Cần sửa biên bản kiểm tra': 'warning',
  'Hàng hỏng chờ xử lý': 'warning',
  'Chênh lệch chờ xem xét': 'warning',
  'Đề xuất': 'neutral',
}

/** The AI service words these as "Thiếu 24" or "Sắp hết hạn"; the quantity or date varies. */
const PREFIX_TONES: readonly (readonly [string, AiStatusTone])[] = [
  ['Thiếu', 'warning'],
  ['Sắp hết hạn', 'warning'],
  ['Chờ', 'progress'],
  ['Đang', 'progress'],
]

function isInboundRequestStatus(value: string): value is InboundRequestStatus {
  return INBOUND_REQUEST_STATUSES.some((status) => status === value)
}

/**
 * Turns the status text of a result row into a Vietnamese label and a tone. A raw status code is
 * translated with the inbound request label table; a label that is not known stays neutral instead
 * of guessing how serious it is.
 */
export function resolveAiResultStatus(status: string): AiStatusDisplay {
  if (isInboundRequestStatus(status)) {
    return { label: INBOUND_REQUEST_STATUS_LABELS[status], tone: INBOUND_STATUS_TONES[status] }
  }
  const knownTone = KNOWN_LABEL_TONES[status]
  if (knownTone) return { label: status, tone: knownTone }
  const prefixTone = PREFIX_TONES.find(([prefix]) => status.startsWith(prefix))?.[1]
  return { label: status, tone: prefixTone ?? 'neutral' }
}

/** The AI service writes the overdue time as "Trễ 8 ngày"; only that wording is a warning sign. */
export function isAiOverdueMeta(meta: string): boolean {
  return meta.startsWith('Trễ')
}

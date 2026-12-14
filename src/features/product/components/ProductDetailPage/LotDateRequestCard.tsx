'use client'

import { Paperclip } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import type {
  DecideLotDateRequest,
  LotDateRequest,
  LotDateRequestStatus,
} from '../../types/product.types'

const dateFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' })
const timeFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

const statusLabels: Record<LotDateRequestStatus, string> = {
  Pending: 'Chờ duyệt',
  Approved: 'Đã duyệt',
  Rejected: 'Từ chối',
  Withdrawn: 'Đã rút',
}

function formatDate(value: string | null) {
  return value ? dateFormatter.format(new Date(value)) : 'trống'
}

interface LotDateRequestCardProps {
  readonly request: LotDateRequest
  readonly isDeciding: boolean
  readonly onDecide: (decision: DecideLotDateRequest) => void
  readonly onDownload: (evidenceId: string, fileName: string) => void
  readonly onWithdraw: () => void
}

export function LotDateRequestCard({
  request,
  isDeciding,
  onDecide,
  onDownload,
  onWithdraw,
}: LotDateRequestCardProps) {
  const [note, setNote] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const needsAcknowledgement = request.isOwnRequest && !acknowledged
  const checkboxId = `self-approve-${request.id}`

  return (
    <li className="space-y-2 border p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-sm">{request.lotNumber}</span>
        <Badge variant="outline">{statusLabels[request.status]}</Badge>
      </div>
      <p>
        Hạn sử dụng: {formatDate(request.oldExpiryDate)} → {formatDate(request.newExpiryDate)} ·
        Ngày sản xuất: {formatDate(request.oldManufacturedDate)} →{' '}
        {formatDate(request.newManufacturedDate)}
      </p>
      <p>Lý do: {request.reason}</p>
      <p className="text-muted-foreground">
        Người khai: {request.requestedByName} · {request.warehouseName} ·{' '}
        {timeFormatter.format(new Date(request.requestedAt))}
      </p>
      {request.receiptCode ? (
        <p className="text-muted-foreground">
          Nhập lô: {request.receivedByName ?? '—'} (phiếu {request.receiptCode}) · Duyệt phiếu:{' '}
          {request.receiptApprovedByName ?? 'chưa duyệt'}
        </p>
      ) : null}
      {request.decidedByName && request.decidedAt ? (
        <p className="text-muted-foreground">
          Người xử lý: {request.decidedByName} · {timeFormatter.format(new Date(request.decidedAt))}
          {request.decisionNote ? ` · ${request.decisionNote}` : ''}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {request.evidence.map((file) => (
          <Button
            key={file.id}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onDownload(file.id, file.fileName)}
          >
            <Paperclip data-icon="inline-start" aria-hidden="true" />
            {file.fileName}
          </Button>
        ))}
      </div>
      {request.status === 'Pending' && request.isOwnRequest ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isDeciding}
            onClick={onWithdraw}
          >
            Rút tờ khai
          </Button>
        </div>
      ) : null}
      {request.canDecide ? (
        <div className="space-y-2 border-t pt-2">
          <Textarea
            aria-label={`Ghi chú duyệt tờ khai lô ${request.lotNumber}`}
            placeholder="Ghi chú (bắt buộc khi từ chối)"
            maxLength={400}
            value={note}
            disabled={isDeciding}
            onChange={(event) => setNote(event.target.value)}
          />
          {request.isOwnRequest ? (
            <div className="flex items-center gap-2">
              <Checkbox
                id={checkboxId}
                checked={acknowledged}
                onCheckedChange={(checked) => setAcknowledged(checked === true)}
              />
              <FieldLabel htmlFor={checkboxId}>
                Tôi xác nhận tự duyệt tờ khai do chính mình lập
              </FieldLabel>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeciding || needsAcknowledgement || !note.trim()}
              onClick={() =>
                onDecide({
                  approve: false,
                  note: note.trim(),
                  selfApprovalAcknowledged: acknowledged,
                })
              }
            >
              Từ chối
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isDeciding || needsAcknowledgement}
              onClick={() =>
                onDecide({
                  approve: true,
                  note: note.trim() || null,
                  selfApprovalAcknowledged: acknowledged,
                })
              }
            >
              Duyệt
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

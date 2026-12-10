import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

interface Props {
  readonly disabled: boolean
  readonly onReload: () => Promise<boolean>
}

export function PutawayVersionDialog({ disabled, onReload }: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" className="bg-card my-2" disabled={disabled}>
          Đối chiếu bản mới
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Mở bản mới của phiếu cất hàng?</AlertDialogTitle>
          <AlertDialogDescription>
            Phiếu có cập nhật mới. Bạn có thể hủy để giữ nội dung đang nhập. Nếu mở bản mới, nội
            dung chưa lưu sẽ được thay bằng dữ liệu máy chủ; mã quét và ảnh bằng chứng cần xác nhận
            lại.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Giữ nội dung</AlertDialogCancel>
          <Button
            type="button"
            disabled={disabled || busy}
            onClick={async () => {
              setBusy(true)
              try {
                if (await onReload()) setOpen(false)
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Đang mở…' : 'Mở bản mới'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

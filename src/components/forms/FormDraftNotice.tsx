'use client'

import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import type { useFormDraft } from '@/hooks/use-form-draft'
import { logger } from '@/lib/logger'
import { toast } from 'sonner'

interface Props {
  readonly draft: Pick<
    ReturnType<typeof useFormDraft>,
    | 'phase'
    | 'savedAt'
    | 'error'
    | 'restore'
    | 'discard'
    | 'retry'
    | 'onlineOnly'
    | 'canContinueOnline'
    | 'continueOnline'
  >
}
export function FormDraftNotice({ draft }: Props) {
  if (draft.phase === 'ready' && !draft.savedAt && !draft.onlineOnly) return null
  return (
    <Alert role="status" aria-live="polite">
      <AlertTitle>
        {draft.phase === 'pending'
          ? 'Cần kiểm tra thao tác trước'
          : draft.onlineOnly
            ? 'Đang làm việc trực tuyến, không lưu trên trình duyệt'
            : 'Nội dung nhập dở trên trình duyệt này'}
      </AlertTitle>
      <AlertDescription>
        {draft.phase === 'checking'
          ? 'Đang kiểm tra bản lưu…'
          : draft.phase === 'pending'
            ? draft.onlineOnly
              ? 'Lần gửi trước chưa rõ kết quả và chỉ đang giữ trong màn này. Giữ màn mở, đối chiếu chứng từ và lịch sử trên máy chủ; không tạo lệnh thay thế.'
              : 'Lần gửi trước chưa rõ kết quả. Kiểm tra chứng từ và lịch sử trên máy chủ; không tạo lệnh thay thế.'
            : draft.phase === 'stale'
              ? 'Chứng từ đã đổi phiên bản. Đối chiếu trước khi bỏ bản lưu cũ.'
              : draft.onlineOnly
                ? 'Nội dung chỉ được giữ trong màn đang mở. Đóng tab hoặc tải lại có thể làm mất nội dung; chỉ lưu lên máy chủ khi bạn chủ động xác nhận.'
                : (draft.error ??
                  (draft.phase === 'choice'
                    ? 'Có nội dung chưa hoàn tất. Chọn khôi phục hoặc bỏ bản lưu.'
                    : `Đã lưu trên trình duyệt này · ${new Date(draft.savedAt!).toLocaleTimeString('vi-VN')}`))}
        <div className="flex flex-wrap gap-2">
          {draft.phase === 'choice' && (
            <Button type="button" variant="outline" onClick={draft.restore}>
              Khôi phục
            </Button>
          )}
          {(draft.phase === 'choice' || draft.phase === 'stale') && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline">
                  Bỏ bản lưu
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Bỏ nội dung nhập dở?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Chỉ bỏ bản lưu của form này trên trình duyệt. Dữ liệu đã lưu trên máy chủ không
                    thay đổi.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Giữ bản lưu</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      void draft.discard().catch((error) => {
                        logger.error(error)
                        toast.error('Chưa bỏ được bản lưu. Vui lòng thử lại.')
                      })
                    }}
                  >
                    Bỏ bản lưu
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          {draft.phase === 'error' && (
            <Button type="button" variant="outline" onClick={draft.retry}>
              Tải lại bản lưu
            </Button>
          )}
          {draft.phase === 'error' && draft.canContinueOnline && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline">
                  Tiếp tục trực tuyến
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Tiếp tục khi không lưu được trên trình duyệt?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Giữ màn này mở đến khi lưu xong. Nội dung và thao tác chưa rõ kết quả không được
                    bảo vệ khi đóng tab hoặc tải lại. Nếu mất phản hồi, đối chiếu chứng từ trên máy
                    chủ trước khi gửi lại.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Quay lại</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      try {
                        draft.continueOnline()
                      } catch (error) {
                        logger.error(error)
                        toast.error('Chưa thể tiếp tục trực tuyến. Kiểm tra lại bản lưu.')
                      }
                    }}
                  >
                    Tiếp tục trực tuyến
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </AlertDescription>
    </Alert>
  )
}

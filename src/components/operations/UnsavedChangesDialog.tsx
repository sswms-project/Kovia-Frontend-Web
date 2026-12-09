'use client'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface UnsavedChangesDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onDiscard: () => void
  readonly onKeep?: () => void
}

export function UnsavedChangesDialog({
  open,
  onOpenChange,
  onDiscard,
  onKeep,
}: UnsavedChangesDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent size="lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Bỏ các thay đổi chưa lưu?</AlertDialogTitle>
          <AlertDialogDescription>
            {onKeep
              ? 'Giữ nội dung nhập dở trên trình duyệt này hoặc bỏ thay đổi trước khi rời form.'
              : 'Thông tin vừa nhập sẽ không được lưu. Bạn có thể tiếp tục chỉnh sửa hoặc xác nhận rời form.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:flex-wrap">
          <AlertDialogCancel>Tiếp tục chỉnh sửa</AlertDialogCancel>
          {onKeep && (
            <AlertDialogAction onClick={onKeep}>Giữ nội dung và rời form</AlertDialogAction>
          )}
          <AlertDialogAction onClick={onDiscard}>Bỏ thay đổi</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

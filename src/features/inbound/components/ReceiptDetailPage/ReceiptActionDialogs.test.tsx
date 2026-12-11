import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReceiptActionDialogs } from './ReceiptActionDialogs'

describe('ReceiptActionDialogs refusal approval', () => {
  it('requires a reason and does not imply that goods were returned', async () => {
    const onReject = vi.fn().mockResolvedValue(true)
    const onRejectOpenChange = vi.fn()
    render(
      <ReceiptActionDialogs
        confirmationAction={null}
        isRejectOpen
        isPending={false}
        selfApprovalRequired={false}
        onConfirm={vi.fn()}
        onCancelConfirmation={vi.fn()}
        onReject={onReject}
        onRejectOpenChange={onRejectOpenChange}
      />
    )
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Từ chối phiếu nhận hàng')
    expect(screen.getByRole('dialog')).toHaveTextContent('không tự trả hàng')
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }))
    expect(onReject).not.toHaveBeenCalled()
    expect(screen.getByText('Vui lòng nhập lý do từ chối.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Lý do'), {
      target: { value: '  Cần kiểm tra hàng hỏng  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }))
    await waitFor(() => expect(onRejectOpenChange).toHaveBeenCalledWith(false))
    expect(onReject).toHaveBeenCalledWith('Cần kiểm tra hàng hỏng')
  })
  it.each([false, true])(
    'explains no stock posting and retains self approval=%s',
    (selfApprovalRequired) => {
      render(
        <ReceiptActionDialogs
          isRefusalOnly
          confirmationAction="Approve"
          isRejectOpen={false}
          isPending={false}
          selfApprovalRequired={selfApprovalRequired}
          onConfirm={vi.fn()}
          onCancelConfirmation={vi.fn()}
          onReject={vi.fn()}
          onRejectOpenChange={vi.fn()}
        />
      )
      expect(screen.getByRole('alertdialog')).toHaveTextContent(
        'không ghi tồn hoặc tạo việc cất hàng'
      )
      if (selfApprovalRequired)
        expect(screen.getByRole('alertdialog')).toHaveTextContent('xác nhận tự duyệt')
    }
  )
})

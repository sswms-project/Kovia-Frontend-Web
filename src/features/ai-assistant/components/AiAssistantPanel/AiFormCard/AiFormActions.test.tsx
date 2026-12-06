import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { AiFormActions } from './AiFormActions'

function renderActions(submitBlockedReason: string | null) {
  const onSubmit = vi.fn()
  render(
    <AiFormActions
      step={2}
      isSubmitting={false}
      onCancel={vi.fn()}
      onBack={vi.fn()}
      onNext={vi.fn()}
      onSubmit={onSubmit}
      submitBlockedReason={submitBlockedReason}
    />
  )
  return onSubmit
}

describe('AiFormActions', () => {
  it('keeps "Xem bản nháp" disabled and says why while a line is above the available stock', () => {
    const reason = 'Còn 1 dòng vượt tồn khả dụng. Giảm số lượng để lập bản nháp.'
    renderActions(reason)

    const button = screen.getByRole('button', { name: /Xem bản nháp/ })
    expect(button).toBeDisabled()
    expect(screen.getByText(reason)).toBeInTheDocument()
    expect(button).toHaveAccessibleDescription(reason)
  })

  it('lets the user submit once every line fits', () => {
    renderActions(null)

    expect(screen.getByRole('button', { name: /Xem bản nháp/ })).toBeEnabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

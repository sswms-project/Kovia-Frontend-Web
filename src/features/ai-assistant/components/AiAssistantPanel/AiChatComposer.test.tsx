import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiChatMessageSchema, type AiChatMessageForm } from '../../schemas/ai-chat-message.schema'
import { AiChatComposer } from './AiChatComposer'

afterEach(cleanup)

function Harness({ send }: { send: (message: string) => void }) {
  const form = useForm<AiChatMessageForm>({
    resolver: zodResolver(aiChatMessageSchema),
    defaultValues: { message: '' },
  })
  const [isSending, setIsSending] = useState(false)
  return (
    <AiChatComposer
      form={form}
      isSending={isSending}
      onSubmit={form.handleSubmit(({ message }) => {
        send(message)
        form.reset({ message: '' })
        setIsSending(true)
      })}
      onStop={() => setIsSending(false)}
    />
  )
}

describe('AiChatComposer', () => {
  it('stopping an answer does not submit the empty box or show a validation error', async () => {
    const send = vi.fn()
    const user = userEvent.setup()
    render(<Harness send={send} />)

    await user.type(screen.getByLabelText('Câu hỏi cho trợ lý AI'), 'Tồn QI-MULTI còn bao nhiêu?')
    await user.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }))
    const stop = screen.getByRole('button', { name: 'Dừng trả lời' })
    await user.click(stop)

    // In a real browser the click's default action runs after React re-renders: had the Stop <button> been reused
    // as the Send button (type="submit"), the click would submit the emptied form ("Hãy nhập câu hỏi.").
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).not.toBe(stop)
    expect(send).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Câu hỏi cho trợ lý AI')).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeInTheDocument()
    expect(screen.getByLabelText('Câu hỏi cho trợ lý AI')).toHaveFocus()
  })

  it('keeps what the user typed while the answer streams, and still refuses an empty question', async () => {
    const send = vi.fn()
    const user = userEvent.setup()
    render(<Harness send={send} />)
    const box = screen.getByLabelText('Câu hỏi cho trợ lý AI')

    await user.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Hãy nhập câu hỏi.')
    expect(send).not.toHaveBeenCalled()

    await user.type(box, 'Câu một')
    await user.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }))
    await user.type(box, 'Câu hai đang soạn')
    await user.click(screen.getByRole('button', { name: 'Dừng trả lời' }))

    expect(send).toHaveBeenCalledTimes(1)
    expect(box).toHaveValue('Câu hai đang soạn')
  })
})

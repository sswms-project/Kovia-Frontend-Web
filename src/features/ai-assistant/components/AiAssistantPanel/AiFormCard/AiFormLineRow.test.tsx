import { useState } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiFormLine } from '../../../schemas/ai-form-card.schema'
import { AiFormLineRow } from './AiFormLineRow'

afterEach(cleanup)

const THUNG = '11111111-1111-4111-8111-111111111111'
const LON = '22222222-2222-4222-8222-222222222222'

const beerLine: AiFormLine = {
  key: 'line-1',
  product: {
    id: '33333333-3333-4333-8333-333333333333',
    sku: 'BIA-LARUE',
    name: 'Bia Larue',
    baseUnitId: LON,
    baseUnitName: 'Lon',
    availableQuantity: 6,
    units: [
      { unitId: LON, unitName: 'Lon', conversionFactor: 1, quantityPrecision: 0 },
      { unitId: THUNG, unitName: 'Thùng', conversionFactor: 24, quantityPrecision: 0 },
    ],
  },
  quantity: '2',
  unitId: LON,
}

/** The row as the form uses it: the line lives in the parent and every change comes back through it. */
function Harness({
  onQuantity,
  showErrors = false,
}: {
  readonly onQuantity: (quantity: string) => void
  readonly showErrors?: boolean
}) {
  const [line, setLine] = useState(beerLine)
  return (
    <>
      <AiFormLineRow
        id="row"
        index={0}
        line={line}
        options={[]}
        isLoadingOptions={false}
        showErrors={showErrors}
        onSearchChange={() => {}}
        onProductChange={() => {}}
        onQuantityChange={(quantity) => {
          onQuantity(quantity)
          setLine((current) => ({ ...current, quantity }))
        }}
        onUnitChange={() => {}}
        onRemove={() => {}}
      />
      <button type="button" onClick={() => setLine(beerLine)}>
        Bỏ thay đổi
      </button>
    </>
  )
}

describe('AiFormLineRow quantity box', () => {
  it('keeps "1.000" as typed and stores it as 1000 (F4: it used to turn into "1,000" = 1)', async () => {
    const onQuantity = vi.fn()
    render(<Harness onQuantity={onQuantity} />)
    const box = screen.getByRole('textbox', { name: 'Số lượng' })

    await userEvent.clear(box)
    await userEvent.type(box, '1.000')

    expect(box).toHaveValue('1.000')
    expect(onQuantity).toHaveBeenLastCalledWith('1000')
  })

  it('stores a Vietnamese decimal with a dot and shows it as typed', async () => {
    const onQuantity = vi.fn()
    render(<Harness onQuantity={onQuantity} />)
    const box = screen.getByRole('textbox', { name: 'Số lượng' })

    await userEvent.clear(box)
    await userEvent.type(box, '0,5')

    expect(box).toHaveValue('0,5')
    expect(onQuantity).toHaveBeenLastCalledWith('0.5')
  })

  it('reports "1e3" and a fraction of a whole-number unit instead of rewriting them', async () => {
    render(<Harness onQuantity={() => {}} showErrors />)
    const box = screen.getByRole('textbox', { name: 'Số lượng' })

    await userEvent.clear(box)
    await userEvent.type(box, '1e3')
    expect(box).toHaveValue('1e3')
    expect(screen.getByText(/Số lượng không hợp lệ/)).toBeInTheDocument()

    await userEvent.clear(box)
    await userEvent.type(box, '0,5')
    expect(screen.getByText('Đơn vị Lon chỉ nhận số nguyên.')).toBeInTheDocument()
  })

  it('shows the restored quantity after a change from outside the box (discard)', async () => {
    render(<Harness onQuantity={() => {}} />)
    const box = screen.getByRole('textbox', { name: 'Số lượng' })

    await userEvent.clear(box)
    await userEvent.type(box, '7')
    await userEvent.click(screen.getByRole('button', { name: 'Bỏ thay đổi' }))

    expect(box).toHaveValue('2')
  })
})

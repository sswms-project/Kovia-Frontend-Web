import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import type { CreateWarehouseRelocationFormValues } from '../../schemas/warehouse-relocation.schema'
import { CreateRelocationTaskDialog } from './CreateRelocationTaskDialog'

vi.mock('@/features/transfer/components/TransferFormPage/TransferSlotMapDialog', () => ({
  TransferSlotMapDialog: ({
    onConfirm,
    onOpenChange,
    excludedSlotIds,
  }: {
    onConfirm: (pick: { slotId: string; label: string }) => void
    onOpenChange: (open: boolean) => void
    excludedSlotIds: string[]
  }) => (
    <section aria-label="Sơ đồ thử nghiệm">
      <p>Loại vị trí: {excludedSlotIds.join(', ')}</p>
      <button onClick={() => onConfirm({ slotId: 'rack-default', label: 'Khu A / Kệ bảo hộ' })}>
        Chọn kệ trên sơ đồ
      </button>
      <button onClick={() => onOpenChange(false)}>Trở về phiếu</button>
    </section>
  ),
}))

const markManual = vi.fn()
function Harness() {
  const form = useForm<CreateWarehouseRelocationFormValues>({
    defaultValues: {
      warehouseId: 'warehouse',
      priority: 'Normal',
      dueAt: '',
      reason: 'Lý do đã nhập',
      lines: [
        {
          sourceInventoryStockId: 'stock',
          sourceSlotId: 'source',
          availableQuantity: 10,
          quantity: 2,
          proposedDestinationSlotId: null,
        },
      ],
    },
  })
  const rows = useFieldArray({ control: form.control, name: 'lines' })
  const destination = useWatch({ control: form.control, name: 'lines.0.proposedDestinationSlotId' })
  return (
    <>
      <CreateRelocationTaskDialog
        open
        form={form}
        fields={rows.fields}
        warehouseOptions={[]}
        inventoryOptions={[]}
        slotOptions={[]}
        sourceSearch=""
        isPending={false}
        destinationPreview={{
          busy: false,
          resetManual: vi.fn(),
          markManual,
          knownOption: (id) =>
            id === 'rack-default' ? { value: id, label: 'Khu A / Kệ bảo hộ' } : undefined,
          note: () => undefined,
        }}
        onOpenChange={vi.fn()}
        onWarehouseChange={vi.fn()}
        onSourceChange={vi.fn()}
        onSourceSearchChange={vi.fn()}
        onAddLine={vi.fn()}
        onRemoveLine={vi.fn()}
        onSubmit={vi.fn()}
      />
      <output data-testid="destination">{destination}</output>
    </>
  )
}

describe('relocation creation map integration', () => {
  it('opens the map outside the modal and retains the form and selected rack on return', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('combobox', { name: 'Vị trí cất hàng dòng 1' }))
    await user.click(await screen.findByRole('button', { name: 'Chọn trong sơ đồ kho' }))
    expect(
      screen.queryByRole('dialog', { name: 'Tạo công việc điều chuyển vị trí' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Loại vị trí: source')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Chọn kệ trên sơ đồ' }))
    await waitFor(() =>
      expect(
        screen.getByRole('dialog', { name: 'Tạo công việc điều chuyển vị trí' })
      ).toBeInTheDocument()
    )
    expect(screen.getByLabelText('Lý do điều chuyển')).toHaveValue('Lý do đã nhập')
    expect(screen.getByTestId('destination')).toHaveTextContent('rack-default')
    expect(markManual).toHaveBeenCalledWith(0, {
      value: 'rack-default',
      label: 'Khu A / Kệ bảo hộ',
    })
  })
})

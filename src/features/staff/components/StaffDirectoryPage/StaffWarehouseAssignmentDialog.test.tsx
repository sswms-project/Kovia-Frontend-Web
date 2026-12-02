import { render, screen, fireEvent } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, test, vi } from 'vitest'
import { StaffWarehouseAssignmentDialog } from '@/features/staff/components/StaffDirectoryPage/StaffWarehouseAssignmentDialog'
import type { ComponentProps } from 'react'

test('inactive manager can undo an accidental uncheck before saving', () => {
  function Example() {
    const form = useForm({
      defaultValues: {
        role: 'Warehouse Manager',
        warehouseIds: ['w'],
        expectedWarehouseIds: ['w'],
        replacements: [],
      },
    })
    const selected = form.watch('warehouseIds')
    const props = {
      form,
      person: {
        fullName: 'A',
        email: 'a@example.com',
        role: 'Warehouse Manager',
        status: 'Inactive',
      },
      role: 'Warehouse Manager',
      warehouses: [
        {
          id: 'new',
          warehouseName: 'Kho mới',
          warehouseCode: 'N',
          status: 'Active',
          managerId: null,
        },
        { id: 'w', warehouseName: 'Kho A', warehouseCode: 'A', status: 'Active', managerId: null },
      ],
      selectedIds: selected,
      initialIds: ['w'],
      replacements: [],
      confirmed: false,
      search: '',
      page: 1,
      totalCount: 1,
      isLoading: false,
      isError: false,
      isStale: false,
      isPending: false,
      canSave: true,
      onToggle: () => form.setValue('warehouseIds', selected.length ? [] : ['w']),
      onClose: vi.fn(),
      onSave: vi.fn(),
      onRefresh: vi.fn(),
      onRoleChange: vi.fn(),
      onSearch: vi.fn(),
      onPage: vi.fn(),
      onConfirm: vi.fn(),
    } as unknown as ComponentProps<typeof StaffWarehouseAssignmentDialog>
    return <StaffWarehouseAssignmentDialog {...props} />
  }
  render(<Example />)
  const checkbox = screen.getByRole('checkbox', { name: 'Kho A' })
  expect(screen.getByRole('checkbox', { name: 'Kho mới' })).toBeDisabled()
  expect(checkbox).toBeChecked()
  fireEvent.click(checkbox)
  expect(checkbox).not.toBeDisabled()
  fireEvent.click(checkbox)
  expect(checkbox).toBeChecked()
})

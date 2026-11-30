import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { StaffWarehouseAssignment } from './StaffWarehouseAssignment'
import type { ComponentProps } from 'react'

vi.mock('./StaffWarehouseAssignmentDialog', () => ({
  StaffWarehouseAssignmentDialog: (p: {
    onToggle: (id: string) => void
    canSave: boolean
    errorMessage?: string
    onSave: () => void
  }) => (
    <div>
      <button onClick={() => p.onToggle('11111111-1111-4111-8111-111111111111')}>toggle</button>
      <button disabled={!p.canSave} onClick={p.onSave}>
        save
      </button>
      <span>{p.errorMessage}</span>
    </div>
  ),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const id = '11111111-1111-4111-8111-111111111111'
type Props = ComponentProps<typeof StaffWarehouseAssignment>
function props(role = 'Warehouse Staff', conflict = true): Props {
  return {
    person: {
      id: 'person',
      fullName: 'Test',
      email: 'test@example.com',
      role,
      status: 'Active',
      phone: null,
      lastLoginAt: null,
      assignedWarehouseIds: [],
    },
    onClose: vi.fn(),
    query: {
      data: {
        assignedWarehouseIds: [],
        warehouses: [
          {
            id,
            warehouseCode: 'K',
            warehouseName: 'Kho K',
            status: 'Active',
            managerId: null,
            managerName: null,
            hasManagerConflict: conflict,
            managerAssignments: [],
          },
        ],
      },
      isError: false,
      isFetching: false,
    } as unknown as Props['query'],
    mutation: {
      isPending: false,
      mutateAsync: vi.fn().mockResolvedValue({}),
      reset: vi.fn(),
    } as unknown as Props['mutation'],
  }
}
describe('staff warehouse conflict handling', () => {
  it('allows assigning staff to a warehouse with conflicting managers', async () => {
    const p = props()
    render(<StaffWarehouseAssignment {...p} />)
    fireEvent.click(screen.getByText('toggle'))
    await waitFor(() => expect(screen.getByText('save')).not.toBeDisabled())
    fireEvent.click(screen.getByText('save'))
    await waitFor(() =>
      expect(p.mutation.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ warehouseIds: [id] })
      )
    )
  })
  it('blocks adding another manager to a conflicted warehouse', async () => {
    render(<StaffWarehouseAssignment {...props('Warehouse Manager')} />)
    fireEvent.click(screen.getByText('toggle'))
    await waitFor(() => expect(screen.getByText('save')).toBeDisabled())
  })
  it('shows the GET error instead of a generic empty directory', () => {
    const initial = props()
    const p = {
      ...initial,
      query: {
        ...initial.query,
        isError: true,
        error: { message: 'Không có quyền truy cập', statusCode: 403 },
      } as unknown as Props['query'],
    }
    render(<StaffWarehouseAssignment {...p} />)
    expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument()
  })
})

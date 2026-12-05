import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { WarehouseLayoutViewerWorkspace } from '@/features/warehouse/components/WarehouseDesigner'
import { TransferSlotMapDialog } from './TransferSlotMapDialog'

vi.mock('@/features/warehouse/hooks/use-warehouse-layout-scene', () => ({
  useWarehouseLayoutSceneQuery: () => ({ data: {} }),
}))
vi.mock('@/features/warehouse/hooks/use-layout-viewer-inventory', () => ({
  useLayoutViewerInventory: () => ({}),
}))
vi.mock('@/features/warehouse/utils/layout-scene-mapper', () => ({
  mapWarehouseLayoutScene: () => ({
    editorScene: {
      slots: [
        { id: 'source', isActive: true },
        { id: 'other', isActive: true },
      ],
      racks: [
        { id: 'rack', storageMode: 'RackLevel', defaultSlotId: 'rack-default', status: 'Active' },
      ],
      zones: [],
    },
  }),
}))
vi.mock('@/features/warehouse/components/WarehouseDesigner', () => ({
  WarehouseLayoutViewerWorkspace: ({
    picker,
  }: Parameters<typeof WarehouseLayoutViewerWorkspace>[0]) => (
    <>
      <button disabled={!picker?.evaluate({ kind: 'slot', id: 'source' }).canConfirm}>
        Vị trí nguồn
      </button>
      <button disabled={!picker?.evaluate({ kind: 'slot', id: 'other' }).canConfirm}>
        Vị trí khác
      </button>
      <button disabled={!picker?.evaluate({ kind: 'rack', id: 'rack' }).canConfirm}>
        Kệ quản lý cả kệ
      </button>
    </>
  ),
}))

describe('shared warehouse map exclusions', () => {
  it('keeps the previous behavior when no exclusions are supplied', () => {
    render(
      <TransferSlotMapDialog
        open
        warehouseId="warehouse"
        title="Chọn vị trí"
        description="Chọn trên sơ đồ"
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Vị trí nguồn' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Kệ quản lý cả kệ' })).toBeEnabled()
  })
  it('rejects excluded slots and rack default slots while allowing other destinations', () => {
    render(
      <TransferSlotMapDialog
        open
        warehouseId="warehouse"
        title="Chọn vị trí"
        description="Chọn trên sơ đồ"
        excludedSlotIds={['source', 'rack-default']}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Vị trí nguồn' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Kệ quản lý cả kệ' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Vị trí khác' })).toBeEnabled()
  })
})

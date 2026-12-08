import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import InventoryPage from './InventoryPage'
import { InventoryFiltersProvider, useInventoryFilter } from '../hooks/use-inventory-filter'
import { useInventoryQuery } from '../hooks/use-inventory'

vi.mock('@/features/auth/hooks/use-auth', () => ({
  useMeQuery: () => ({ data: { permissions: [] } }),
}))
vi.mock('@/features/warehouse/components/WarehouseLocationMap', () => ({
  WarehouseLocationMapButton: () => null,
}))
vi.mock('@/features/inbound-request/hooks/use-inbound-requests', () => ({
  useProductOptionsQuery: () => ({}),
}))
vi.mock('../hooks/use-inventory-export', () => ({ useInventoryExport: () => ({}) }))
vi.mock('../hooks/use-inventory', () => ({
  useInventoryQuery: vi.fn(() => ({})),
  useInventoryWarehouseOptionsQuery: () => ({}),
  useInventorySlotOptionsQuery: () => ({}),
  useMyWarehouseTasksQuery: () => ({}),
  useReportDamagedStockMutation: () => ({}),
  useUploadInventoryEvidenceMutation: () => ({}),
}))
vi.mock('../components/InventoryPage', () => ({
  InventoryDirectory: ({
    searchText,
    onSearchChange,
  }: {
    searchText: string
    onSearchChange: (text: string) => void
  }) => (
    <input
      aria-label="Tìm tồn kho"
      value={searchText}
      onChange={(event) => onSearchChange(event.target.value)}
    />
  ),
  InventoryExportButton: () => null,
  ReportDamagedStockDialog: () => null,
}))

function Workspace({ entry }: { entry: Parameters<typeof InventoryPage>[0] }) {
  const [opened, setOpened] = useState(false)
  const [, setWarehouse] = useInventoryFilter<string>('warehouse', '')
  const [, setProduct] = useInventoryFilter<string>('InventoryPage.productId', '')
  const [, setSlot] = useInventoryFilter<string>('InventoryPage.slotId', '')
  const [, setSearch] = useInventoryFilter<string>('InventoryPage.searchText', '')
  const [, setDepleted] = useInventoryFilter<boolean>('InventoryPage.showDepleted', false)
  return opened ? (
    <InventoryPage {...entry} />
  ) : (
    <button
      onClick={() => {
        setWarehouse('old-warehouse')
        setProduct('old-product')
        setSlot('old-slot')
        setSearch('old keyword')
        setDepleted(true)
        setOpened(true)
      }}
    >
      Mở từ header
    </button>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it.each([
  [
    { initialSearchTerm: 'kính', initialWarehouseId: 'new-warehouse' },
    { searchTerm: 'kính', warehouseId: 'new-warehouse' },
  ],
  [{ initialSearchTerm: 'kính', initialWarehouseId: '' }, { searchTerm: 'kính' }],
  [
    { initialProductId: 'new-product', initialWarehouseId: 'new-warehouse' },
    { productId: 'new-product', warehouseId: 'new-warehouse' },
  ],
] as const)(
  'replaces previous filters before dispatching inventory query for %j',
  async (entry, expected) => {
    render(
      <InventoryFiltersProvider>
        <Workspace entry={entry} />
      </InventoryFiltersProvider>
    )
    fireEvent.click(screen.getByText('Mở từ header'))
    await waitFor(() =>
      expect(vi.mocked(useInventoryQuery).mock.calls.some(([, enabled]) => enabled)).toBe(true)
    )
    const dispatched = vi
      .mocked(useInventoryQuery)
      .mock.calls.filter(([, enabled]) => enabled)
      .map(([params]) => params)
    expect(dispatched.length).toBeGreaterThan(0)
    for (const params of dispatched)
      expect(params).toEqual({ pageNumber: 1, pageSize: 20, inStockOnly: true, ...expected })
    fireEvent.change(screen.getByLabelText('Tìm tồn kho'), { target: { value: 'găng tay' } })
    await waitFor(() =>
      expect(vi.mocked(useInventoryQuery).mock.lastCall?.[0].searchTerm).toBe('găng tay')
    )
    expect(vi.mocked(useInventoryQuery).mock.lastCall?.[1]).toBe(true)
  }
)

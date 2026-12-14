import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { InventoryQuickSearch } from './InventoryQuickSearch'
import { inventoryQuickSearchService } from '../../services/inventory-quick-search.service'

const session = vi.hoisted(() => ({ allowed: true, role: 'Tenant Owner' as string | null }))
const navigation = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/link', () => ({
  default: ({
    href,
    onClick,
    onNavigate,
    prefetch: _prefetch,
    ...props
  }: Omit<import('react').ComponentProps<'a'>, 'href'> & {
    href: string | { pathname: string; query: Record<string, string> }
    onNavigate?: () => void
    prefetch?: boolean
  }) => {
    void _prefetch
    const url =
      typeof href === 'string' ? href : `${href.pathname}?${new URLSearchParams(href.query)}`
    return (
      <a
        {...props}
        href={url}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented) {
            event.preventDefault()
            navigation.push(url)
            onNavigate?.()
          }
        }}
      />
    )
  },
}))
vi.mock('@/features/auth/hooks/use-auth', () => ({
  useMeQuery: () => ({
    isSuccess: true,
    dataUpdatedAt: 1,
    data: {
      id: 'user',
      role: session.role,
      tenantId: 'tenant',
      permissions: session.allowed ? ['inventory:view'] : [],
    },
  }),
}))
vi.mock('../../services/inventory-quick-search.service', () => ({
  inventoryQuickSearchService: { search: vi.fn(), warehouses: vi.fn() },
}))
vi.mock('@/features/warehouse/components/WarehouseLocationMap', () => ({
  WarehouseLocationMapButton: () => null,
}))
const item = {
  productId: 'p',
  sku: 'BH-002',
  productName: 'Kính bảo hộ',
  warehouseId: 'w',
  warehouseName: 'Đà Nẵng',
  slotId: 's',
  locationLabel: 'Khu 01 / Kệ kính',
  unitId: 'u',
  unitName: 'Cái',
  quantityPrecision: 0,
  quantityOnHand: 15,
  reservedQuantity: 3,
  holdQuantity: 5,
  availableQuantity: 7,
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const content = () => (
    <QueryClientProvider client={client}>
      <InventoryQuickSearch />
    </QueryClientProvider>
  )
  return { ...render(content()), content }
}
beforeEach(() => {
  session.allowed = true
  session.role = 'Tenant Owner'
  vi.mocked(inventoryQuickSearchService.warehouses).mockResolvedValue([
    { id: 'w', warehouseCode: 'DN', warehouseName: 'Đà Nẵng', canManageWarehouse: true },
  ])
  vi.mocked(inventoryQuickSearchService.search).mockResolvedValue({
    items: [item],
    pageNumber: 1,
    pageSize: 10,
    hasMore: false,
    snapshotAt: '2026-12-08T00:00:00Z',
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('hides quick search from System Admin even with tenant inventory permission', () => {
  session.role = 'System Admin'
  mount()
  expect(screen.queryByLabelText('Tìm nhanh hàng hóa')).not.toBeInTheDocument()
  expect(inventoryQuickSearchService.search).not.toHaveBeenCalled()
  expect(inventoryQuickSearchService.warehouses).not.toHaveBeenCalled()
})

it('allows a null role only when tenant and inventory permission are present', () => {
  session.role = null
  const view = mount()
  expect(screen.getByLabelText('Tìm nhanh hàng hóa')).toBeInTheDocument()
  session.allowed = false
  view.rerender(view.content())
  expect(screen.queryByLabelText('Tìm nhanh hàng hóa')).not.toBeInTheDocument()
})

it.each(['Warehouse Manager', 'Warehouse Staff'])(
  'keeps quick search for %s with inventory permission',
  (role) => {
    session.role = role
    mount()
    expect(screen.getByLabelText('Tìm nhanh hàng hóa')).toBeInTheDocument()
  }
)

it('does not read stock until opened with a keyword; searches after debounce', async () => {
  mount()
  expect(inventoryQuickSearchService.search).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), {
    target: { value: 'kinh bao ho' },
  })
  await screen.findByText('BH-002 · Kính bảo hộ')
  expect(inventoryQuickSearchService.search).toHaveBeenCalledTimes(1)
  expect(screen.getByText(/Tồn thực tế: 15/)).toHaveTextContent('Khả dụng: 7 Cái')
  expect(screen.getByRole('link', { name: 'Xem trong tồn kho' })).toHaveAttribute(
    'href',
    '/inventory?productId=p&warehouseId=w'
  )
})

it('removes results immediately while a different keyword is waiting', async () => {
  mount()
  const input = screen.getByLabelText('Tìm nhanh hàng hóa')
  fireEvent.change(input, { target: { value: 'kinh' } })
  await screen.findByText('BH-002 · Kính bảo hộ')
  fireEvent.change(input, { target: { value: 'mu bao ho' } })
  expect(screen.queryByRole('link', { name: 'Xem trong tồn kho' })).not.toBeInTheDocument()
})

it('hides the control after permission revocation', async () => {
  const view = mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  await screen.findByText('BH-002 · Kính bảo hộ')
  session.allowed = false
  view.rerender(view.content())
  expect(screen.queryByText('BH-002 · Kính bảo hộ')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Tìm nhanh hàng hóa')).not.toBeInTheDocument()
})

it('does not query stock for an empty warehouse scope', async () => {
  vi.mocked(inventoryQuickSearchService.warehouses).mockResolvedValue([])
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  await screen.findByText('Bạn chưa có kho được phép truy cập.')
  expect(inventoryQuickSearchService.search).not.toHaveBeenCalled()
})

it('aborts an in-flight request when closing the popup', async () => {
  let signal: AbortSignal | undefined
  vi.mocked(inventoryQuickSearchService.search).mockImplementation((_params, nextSignal) => {
    signal = nextSignal
    return new Promise(() => undefined)
  })
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  await waitFor(() => expect(signal).toBeDefined())
  fireEvent.click(screen.getByLabelText('Đóng tìm kiếm'))
  await waitFor(() => expect(signal?.aborted).toBe(true))
})

it('refreshes the same keyword when reopened and returns focus to the launcher', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  await screen.findByText('BH-002 · Kính bảo hộ')
  fireEvent.click(screen.getByLabelText('Đóng tìm kiếm'))
  await waitFor(() => expect(screen.getByLabelText('Tìm hàng hóa')).toHaveFocus())
  fireEvent.click(screen.getByLabelText('Tìm hàng hóa'))
  await waitFor(() => expect(inventoryQuickSearchService.search).toHaveBeenCalledTimes(2))
  await screen.findByText('BH-002 · Kính bảo hộ')
})

it('clears a selected warehouse that disappears after scope refresh', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  await screen.findByText('BH-002 · Kính bảo hộ')
  fireEvent.change(screen.getByLabelText('Kho tìm kiếm'), { target: { value: 'w' } })
  await waitFor(() =>
    expect(vi.mocked(inventoryQuickSearchService.search).mock.lastCall?.[0].warehouseId).toBe('w')
  )
  fireEvent.click(screen.getByLabelText('Đóng tìm kiếm'))
  await waitFor(() => expect(screen.getByLabelText('Tìm hàng hóa')).toHaveFocus())
  vi.mocked(inventoryQuickSearchService.warehouses).mockResolvedValue([
    { id: 'w2', warehouseCode: 'HCM', warehouseName: 'HCM', canManageWarehouse: true },
  ])
  vi.mocked(inventoryQuickSearchService.search).mockClear()
  fireEvent.click(screen.getByLabelText('Tìm hàng hóa'))
  await waitFor(() => expect(inventoryQuickSearchService.search).toHaveBeenCalled())
  await screen.findByRole('option', { name: 'HCM · HCM' })
  expect(screen.getByLabelText('Kho tìm kiếm')).toHaveValue('')
  expect(
    vi.mocked(inventoryQuickSearchService.search).mock.lastCall?.[0].warehouseId
  ).toBeUndefined()
  expect(
    vi
      .mocked(inventoryQuickSearchService.search)
      .mock.calls.every(([params]) => !params.warehouseId)
  ).toBe(true)
})

it('validates seven words locally without sending a stock request', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), {
    target: { value: 'a b c d e f g' },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('Vui lòng nhập tối đa 6 từ tìm kiếm.')
  expect(inventoryQuickSearchService.search).not.toHaveBeenCalled()
})
it.each([400, 403])('shows the server reason without a retry loop for %s', async (statusCode) => {
  vi.mocked(inventoryQuickSearchService.search).mockRejectedValue({
    statusCode,
    message: 'Yêu cầu không được chấp nhận.',
  })
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('Yêu cầu không được chấp nhận.')
  expect(screen.queryByRole('button', { name: /Thử lại/ })).not.toBeInTheDocument()
})

it('opens inventory for the current keyword and selected warehouse on Enter, before debounce', async () => {
  mount()
  const input = screen.getByLabelText('Tìm nhanh hàng hóa')
  fireEvent.change(input, { target: { value: 'kinh' } })
  await screen.findByText('BH-002 · Kính bảo hộ')
  fireEvent.change(screen.getByLabelText('Kho tìm kiếm'), { target: { value: 'w' } })
  fireEvent.change(input, { target: { value: '  kính mới  ' } })
  fireEvent.submit(input.closest('form')!)
  expect(navigation.push).toHaveBeenCalledWith(
    '/inventory?searchTerm=k%C3%ADnh+m%E1%BB%9Bi&warehouseId=w'
  )
})

it('uses the product and warehouse when choosing a suggestion', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Tìm nhanh hàng hóa'), { target: { value: 'kinh' } })
  fireEvent.click(await screen.findByRole('link', { name: 'BH-002 · Kính bảo hộ' }))
  expect(navigation.push).toHaveBeenCalledWith('/inventory?productId=p&warehouseId=w')
})

it('lets an existing document click guard block Enter navigation', async () => {
  mount()
  const input = screen.getByLabelText('Tìm nhanh hàng hóa')
  fireEvent.change(input, { target: { value: 'kinh' } })
  await screen.findByText('BH-002 · Kính bảo hộ')
  const guard = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  document.addEventListener('click', guard, true)
  try {
    fireEvent.submit(input.closest('form')!)
  } finally {
    document.removeEventListener('click', guard, true)
  }
  expect(navigation.push).not.toHaveBeenCalled()
  expect(screen.getByText('BH-002 · Kính bảo hộ')).toBeInTheDocument()
})

it('opens scanning directly, loads warehouses and only submits a manual barcode once', async () => {
  const response = await inventoryQuickSearchService.search({
    searchTerm: 'seed',
    pageNumber: 1,
    pageSize: 10,
  })
  vi.mocked(inventoryQuickSearchService.search).mockClear()
  vi.mocked(inventoryQuickSearchService.search).mockResolvedValue({
    ...response,
    exactBarcodeApplied: true,
  })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Quét mã vạch hàng hóa' }))
  await screen.findByRole('option', { name: 'DN · Đà Nẵng' })
  fireEvent.click(screen.getByRole('button', { name: 'Nhập mã thủ công' }))
  fireEvent.change(screen.getByLabelText('Mã vạch cần tra cứu'), { target: { value: '001234' } })
  expect(inventoryQuickSearchService.search).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }))
  await screen.findByText('BH-002 · Kính bảo hộ')
  await waitFor(() => expect(screen.getByText('Tìm nhanh hàng hóa')).toHaveFocus())
  expect(screen.getByLabelText('Từ khóa tìm hàng hóa')).not.toHaveFocus()
  expect(inventoryQuickSearchService.search).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('link', { name: 'Tìm hàng hóa' })).not.toBeInTheDocument()
  const exactSearch = screen.getByRole('button', { name: 'Tìm hàng hóa' })
  expect(exactSearch).not.toHaveAttribute('href')
  fireEvent.click(exactSearch)
  expect(navigation.push).not.toHaveBeenCalled()
  expect(inventoryQuickSearchService.search).toHaveBeenCalledWith(
    expect.objectContaining({ searchTerm: '001234', exactBarcode: true }),
    expect.any(AbortSignal)
  )
})

it('rejects an old backend response instead of displaying fuzzy results after scanning', async () => {
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Quét mã vạch hàng hóa' }))
  await screen.findByRole('option', { name: 'DN · Đà Nẵng' })
  fireEvent.click(screen.getByRole('button', { name: 'Nhập mã thủ công' }))
  fireEvent.change(screen.getByLabelText('Mã vạch cần tra cứu'), { target: { value: 'x' } })
  fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }))
  await screen.findByText(/Phiên bản API hiện tại chưa hỗ trợ/)
  expect(screen.queryByText('BH-002 · Kính bảo hộ')).not.toBeInTheDocument()
})

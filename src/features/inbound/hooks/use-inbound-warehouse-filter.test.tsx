import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TooltipProvider } from '@/components/ui/tooltip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResponse } from '@/types/api'
import type { InboundRequestSummary } from '@/features/inbound-request/types/inbound-request.types'
import { P } from '@/config/permissionCodes'
import { USER_ROLES } from '@/config/roles'
import type { UserProfileResponse } from '@/features/auth/types/auth.types'
import { authService } from '@/features/auth/services/auth.service'
import { inboundRequestService } from '@/features/inbound-request/services/inbound-request.service'
import { inboundService } from '../services/inbound.service'
import InboundRequestsPage from '@/features/inbound-request/pages/InboundRequestsPage'
import InboundReceivingPage from '../pages/InboundReceivingPage'
import GoodsReceiptsPage from '../pages/GoodsReceiptsPage'
import InboundPutawayPage from '../pages/InboundPutawayPage'
import {
  inboundWarehouseHref,
  resolveInboundWarehouseFilter,
} from '../utils/inbound-warehouse-filter'

const navigation = vi.hoisted(() => ({
  url: '/inbound-requests',
  listeners: new Set<() => void>(),
  go(url: string) {
    this.url = url
    this.listeners.forEach((listener) => listener())
  },
}))
const exportOptions = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  const router = {
    push: (url: string) => navigation.go(url),
    replace: (url: string) => navigation.go(url),
    back: vi.fn(),
  }
  function useUrl() {
    return useSyncExternalStore(
      (listener) => {
        navigation.listeners.add(listener)
        return () => {
          navigation.listeners.delete(listener)
        }
      },
      () => navigation.url
    )
  }
  return {
    useRouter: () => router,
    usePathname: () => useUrl().split('?')[0],
    useSearchParams: () => new URLSearchParams(useUrl().split('?')[1]),
  }
})
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))
vi.mock('@/features/list-export/hooks/use-list-export', () => ({
  useListExport: (options: unknown) => {
    exportOptions(options)
    return { canExport: false }
  },
}))

const warehouseA = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  warehouseCode: 'DN-01',
  warehouseName: 'Đà Nẵng',
  status: 'Active',
}
const warehouseB = {
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  warehouseCode: 'HCM-01',
  warehouseName: 'Hồ Chí Minh',
  status: 'Inactive',
}
const emptyList = {
  items: [],
  totalCount: 0,
  pageNumber: 1,
  pageSize: 10,
  statusCounts: [],
  taskStats: { totalOpenCount: 0, unassignedCount: 0, inProgressCount: 0, pausedCount: 0 },
}
function profile(
  role: string = USER_ROLES.TenantOwner,
  warehouses = [warehouseA, warehouseB]
): UserProfileResponse {
  return {
    id: 'user-1',
    tenantId: 'tenant-1',
    fullName: 'QA',
    email: 'qa@example.test',
    phone: null,
    role,
    status: 'Active',
    lastLoginAt: null,
    emailVerified: true,
    phoneVerified: false,
    isTwoFactorEnabled: false,
    permissions: [P.INBOUND_REQUESTS_VIEW, P.GOODS_RECEIPTS_VIEW],
    assignedWarehouses: [],
    accessibleWarehouses: warehouses,
  }
}
const pages = [
  {
    label: 'Yêu cầu nhập kho',
    path: '/inbound-requests',
    Page: InboundRequestsPage,
    getList: () => inboundRequestService.getInboundRequests,
  },
  {
    label: 'Chờ nhận hàng',
    path: '/inbound',
    Page: InboundReceivingPage,
    getList: () => inboundService.getReceivingTasks,
  },
  {
    label: 'Phiếu nhận hàng',
    path: '/inbound/receipts',
    Page: GoodsReceiptsPage,
    getList: () => inboundService.getReceipts,
  },
  {
    label: 'Chờ cất hàng',
    path: '/inbound/putaway',
    Page: InboundPutawayPage,
    getList: () => inboundService.getPutawayTasks,
  },
]
function response<T>(data: T): ApiResponse<T> {
  return { data, isSuccess: true, statusCode: 200, message: 'OK' }
}
let client: QueryClient
let currentProfile: UserProfileResponse
function mount(Page = InboundRequestsPage) {
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <Page />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  )
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  })
  currentProfile = profile()
  navigation.url = '/inbound-requests'
  vi.spyOn(authService, 'getMe').mockImplementation(async () => response(currentProfile))
  vi.spyOn(inboundRequestService, 'getInboundRequests').mockResolvedValue(response(emptyList))
  for (const method of ['getReceivingTasks', 'getReceipts', 'getPutawayTasks'] as const) {
    vi.spyOn(inboundService, method).mockResolvedValue(response(emptyList))
  }
  exportOptions.mockClear()
})
afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Inbound warehouse filter across real list pages', () => {
  for (const { label, path, Page, getList } of pages) {
    it(`${label}: filters requests, exports and all tab links by the selected warehouse`, async () => {
      navigation.url = path
      mount(Page)
      const select = await screen.findByRole('combobox', { name: 'Kho nhận' })
      await waitFor(() => expect(select).toBeEnabled())
      expect(screen.getByRole('option', { name: /HCM-01.*Ngừng hoạt động/ })).toBeInTheDocument()
      fireEvent.change(select, { target: { value: warehouseB.id } })
      await waitFor(() =>
        expect(getList()).toHaveBeenLastCalledWith(
          expect.objectContaining({ warehouseId: warehouseB.id, pageNumber: 1 }),
          expect.any(AbortSignal)
        )
      )
      await waitFor(() =>
        expect(exportOptions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            filters: expect.objectContaining({ warehouseId: warehouseB.id }),
            blocked: false,
          })
        )
      )
      for (const link of screen.getAllByRole('link').filter((link) => link.closest('nav'))) {
        expect(link.getAttribute('href')).toContain(`warehouseId=${warehouseB.id}`)
        expect(link.getAttribute('href')).not.toContain('search=')
      }
      // Simulate browser history changing the URL, without using the control callback.
      act(() => navigation.go(path))
      await waitFor(() => expect(select).toHaveValue(''))
      await waitFor(() =>
        expect(exportOptions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            filters: expect.not.objectContaining({ warehouseId: expect.anything() }),
            blocked: false,
          })
        )
      )
    })
  }

  it('Manager with one warehouse has a fixed selection and sends that warehouse', async () => {
    currentProfile = profile(USER_ROLES.WarehouseManager, [warehouseA])
    mount()
    const select = await screen.findByRole('combobox', { name: 'Kho nhận' })
    await waitFor(() => expect(select).toHaveValue(warehouseA.id))
    expect(select).toBeDisabled()
    await waitFor(() =>
      expect(inboundRequestService.getInboundRequests).toHaveBeenCalledWith(
        expect.objectContaining({ warehouseId: warehouseA.id }),
        expect.any(AbortSignal)
      )
    )
  })

  it('Manager can choose from all assigned warehouses, including beyond twenty options', async () => {
    currentProfile = profile(
      USER_ROLES.WarehouseManager,
      Array.from({ length: 25 }, (_, index) => ({
        ...warehouseA,
        id: `warehouse-${index}`,
        warehouseCode: `QA-${index}`,
      }))
    )
    mount()
    const select = await screen.findByRole('combobox', { name: 'Kho nhận' })
    await waitFor(() => expect(select).toBeEnabled())
    expect(screen.getByRole('option', { name: 'Tất cả kho được phân công' })).toBeInTheDocument()
    expect(
      screen
        .getAllByRole('option')
        .some((option) => option.getAttribute('value') === 'warehouse-24')
    ).toBe(true)
    expect(screen.queryByRole('option', { name: /HCM-01/ })).not.toBeInTheDocument()
  })

  it('an out-of-scope URL blocks list and export until the user explicitly chooses again', async () => {
    currentProfile = profile(USER_ROLES.WarehouseManager, [warehouseA])
    navigation.url = `/inbound-requests?warehouseId=${warehouseB.id}`
    mount()
    await screen.findByText(/Kho đã chọn không còn trong phạm vi/)
    expect(inboundRequestService.getInboundRequests).not.toHaveBeenCalled()
    expect(exportOptions).toHaveBeenLastCalledWith(expect.objectContaining({ blocked: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Chọn lại kho' }))
    await waitFor(() =>
      expect(inboundRequestService.getInboundRequests).toHaveBeenCalledWith(
        expect.objectContaining({ warehouseId: warehouseA.id }),
        expect.any(AbortSignal)
      )
    )
  })

  it('no assignments is distinct from a network error and never fetches all warehouses', async () => {
    currentProfile = profile(USER_ROLES.WarehouseManager, [])
    mount()
    await screen.findByText(/Không có kho trong phạm vi truy cập/)
    expect(inboundRequestService.getInboundRequests).not.toHaveBeenCalled()
  })

  it('profile refresh failure does not turn into an empty assignment list', async () => {
    vi.mocked(authService.getMe).mockRejectedValue({
      statusCode: 500,
      message: 'Lỗi đọc phạm vi kho',
    })
    mount()
    await screen.findByText('Lỗi đọc phạm vi kho')
    expect(inboundRequestService.getInboundRequests).not.toHaveBeenCalled()
    expect(screen.getAllByRole('button', { name: 'Thử lại' })[0]).toBeEnabled()
  })

  it('a missing scope contract fails closed, with no fallback to assigned warehouses for Owner', async () => {
    currentProfile.accessibleWarehouses = undefined
    mount()
    await screen.findByText(/Không thể tải danh sách kho/)
    expect(inboundRequestService.getInboundRequests).not.toHaveBeenCalled()
  })

  it('revalidates on focus and blocks a warehouse after its assignment is revoked', async () => {
    currentProfile = profile(USER_ROLES.WarehouseManager)
    navigation.url = `/inbound-requests?warehouseId=${warehouseB.id}`
    mount()
    await waitFor(() => expect(inboundRequestService.getInboundRequests).toHaveBeenCalled())
    const callsBefore = vi.mocked(inboundRequestService.getInboundRequests).mock.calls.length
    currentProfile = profile(USER_ROLES.WarehouseManager, [warehouseA])
    fireEvent(window, new Event('focus'))
    await screen.findByText(/Kho đã chọn không còn trong phạm vi/)
    expect(vi.mocked(inboundRequestService.getInboundRequests).mock.calls).toHaveLength(callsBefore)
    expect(exportOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ blocked: true, totalCount: 0 })
    )
  })

  it('aborts the old list request when the warehouse changes', async () => {
    const signals: AbortSignal[] = []
    vi.mocked(inboundRequestService.getInboundRequests).mockImplementation((_params, signal) => {
      signals.push(signal!)
      return new Promise(() => {})
    })
    mount()
    await waitFor(() => expect(signals).toHaveLength(1))
    fireEvent.change(screen.getByRole('combobox', { name: 'Kho nhận' }), {
      target: { value: warehouseB.id },
    })
    await waitFor(() => expect(signals).toHaveLength(2))
    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)
  })

  it('opens the put-away deviation report for the selected warehouse', async () => {
    currentProfile.permissions.push(P.GOODS_RECEIPTS_PLAN_PUTAWAY)
    navigation.url = `/inbound/putaway?warehouseId=${warehouseB.id}`
    const report = vi.spyOn(inboundService, 'getPutawayDeviationReport').mockResolvedValue(
      response({
        from: '2026-11-01T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
        totalLines: 0,
        deviatedLines: 0,
        heldSlotLines: 0,
        codeConfirmedLines: 0,
        byReason: [],
        byStaff: [],
        bySlot: [],
        recent: [],
      })
    )
    mount(InboundPutawayPage)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Báo cáo cất khác khuyến nghị' })).toBeEnabled()
    )
    fireEvent.click(screen.getByRole('button', { name: 'Báo cáo cất khác khuyến nghị' }))
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({ warehouseId: warehouseB.id }),
        expect.any(AbortSignal)
      )
    )
  })

  it('resets pagination and bulk selection on warehouse changes, including browser history', async () => {
    const row: InboundRequestSummary = {
      id: 'request-1',
      inboundRequestCode: 'NK-QA-1',
      warehouseId: warehouseA.id,
      warehouseCode: warehouseA.warehouseCode,
      warehouseName: warehouseA.warehouseName,
      supplierId: null,
      supplierName: null,
      sourceType: 'Supplier',
      sourceName: 'QA',
      sourceReference: null,
      status: 'Draft',
      createdBy: 'user-1',
      createdByName: 'QA',
      expectedDate: null,
      createdAt: '2026-12-01T02:00:00Z',
      lineCount: 1,
      orderedQuantity: 1,
      receivedQuantity: 0,
    }
    vi.mocked(inboundRequestService.getInboundRequests).mockResolvedValue(
      response({ ...emptyList, items: [row], totalCount: 35 })
    )
    mount()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Trang sau' })).toBeEnabled())
    fireEvent.click(await screen.findByRole('button', { name: 'Trang sau' }))
    await waitFor(() =>
      expect(exportOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: expect.objectContaining({ pageNumber: 2 }) })
      )
    )
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn NK-QA-1' }))
    await waitFor(() =>
      expect(exportOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ selectedIds: ['request-1'] })
      )
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Kho nhận' }), {
      target: { value: warehouseB.id },
    })
    await waitFor(() =>
      expect(exportOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          selectedIds: [],
          filters: expect.objectContaining({ pageNumber: 1, warehouseId: warehouseB.id }),
        })
      )
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Trang sau' }))
    await waitFor(() =>
      expect(exportOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: expect.objectContaining({ pageNumber: 2 }) })
      )
    )
    act(() => navigation.go('/inbound-requests'))
    await waitFor(() =>
      expect(exportOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          selectedIds: [],
          filters: expect.objectContaining({ pageNumber: 1 }),
        })
      )
    )
  })
})

describe('scope and navigation rules', () => {
  it('does not lock an Owner with one warehouse to that warehouse', () => {
    expect(
      resolveInboundWarehouseFilter(profile(USER_ROLES.TenantOwner, [warehouseA]), '').fixed
    ).toBe(false)
  })
  it('uses a different cache scope when tenant, account, permissions or assignments change', () => {
    const initial = profile()
    const original = resolveInboundWarehouseFilter(initial, '').scopeKey
    for (const changed of [
      { ...initial, tenantId: 'other' },
      { ...initial, id: 'other' },
      { ...initial, permissions: [] },
      { ...initial, accessibleWarehouses: [warehouseA] },
    ]) {
      expect(resolveInboundWarehouseFilter(changed, '').scopeKey).not.toBe(original)
    }
  })
  it('treats GUID casing consistently and carries only warehouseId to sibling tabs', () => {
    expect(resolveInboundWarehouseFilter(profile(), warehouseA.id.toUpperCase()).warehouseId).toBe(
      warehouseA.id
    )
    expect(inboundWarehouseHref('/inbound', warehouseA.id)).toBe(
      `/inbound?warehouseId=${warehouseA.id}`
    )
  })
})

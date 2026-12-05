import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CreateWarehouseRelocationFormValues } from '../schemas/warehouse-relocation.schema'
import type { RelocationDestinationSuggestion } from '../types/relocation-preview.types'
import { warehouseTaskService } from '../services/warehouse-task.service'
import { useRelocationDestinationPreview } from './use-relocation-destination-preview'

vi.mock('../services/warehouse-task.service', () => ({
  warehouseTaskService: { previewRelocationDestinations: vi.fn() },
}))

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
  return renderHook(
    () => {
      const form = useForm<CreateWarehouseRelocationFormValues>({
        defaultValues: {
          warehouseId: 'warehouse',
          priority: 'Normal',
          dueAt: '',
          reason: 'Gom hàng',
          lines: [
            {
              sourceInventoryStockId: 'stock-1',
              sourceSlotId: 'source-1',
              availableQuantity: 10,
              quantity: 2,
              proposedDestinationSlotId: null,
            },
          ],
        },
      })
      const rows = useFieldArray({ control: form.control, name: 'lines' })
      return { form, rows, preview: useRelocationDestinationPreview(form, rows.fields, true) }
    },
    { wrapper: Wrapper }
  )
}

describe('relocation destination preview', () => {
  beforeEach(() => vi.resetAllMocks())

  it('fills a recommendation, then preserves a manual destination when quantity changes', async () => {
    vi.mocked(warehouseTaskService.previewRelocationDestinations).mockImplementation(
      async (request) =>
        request.lines.map((line) => ({
          key: line.key,
          slotId: line.destinationSlotId ?? 'auto',
          path: 'Khu A / Kệ A',
          reason: 'Gợi ý',
        }))
    )
    const { result } = setup()
    await waitFor(() =>
      expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('auto')
    )
    act(() => {
      result.current.preview.markManual(0, { value: 'manual', label: 'Kệ tự chọn' })
      result.current.form.setValue('lines.0.proposedDestinationSlotId', 'manual')
      result.current.form.setValue('lines.0.quantity', 3)
    })
    await waitFor(() =>
      expect(warehouseTaskService.previewRelocationDestinations).toHaveBeenLastCalledWith(
        expect.objectContaining({
          lines: [expect.objectContaining({ quantity: 3, destinationSlotId: 'manual' })],
        }),
        expect.any(AbortSignal)
      )
    )
    expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('manual')
    expect(result.current.preview.knownOption('manual')?.label).toBe('Kệ tự chọn')
  })

  it('does not apply a late response to a changed source', async () => {
    let finish: (value: RelocationDestinationSuggestion[]) => void = () => undefined
    vi.mocked(warehouseTaskService.previewRelocationDestinations)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      .mockResolvedValue([])
    const { result } = setup()
    await waitFor(() =>
      expect(warehouseTaskService.previewRelocationDestinations).toHaveBeenCalledTimes(1)
    )
    const key = result.current.rows.fields[0]!.id
    await act(async () => {
      result.current.form.setValue('lines.0.sourceInventoryStockId', 'stock-2')
      result.current.form.setValue('lines.0.sourceSlotId', 'source-2')
      finish([{ key, slotId: 'stale', path: 'Old', reason: 'Old' }])
    })
    expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBeNull()
    await waitFor(() =>
      expect(warehouseTaskService.previewRelocationDestinations).toHaveBeenCalledTimes(2)
    )
    expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBeNull()
  })

  it('a manual choice for the previous source does not disable automatic suggestions for a new source', async () => {
    vi.mocked(warehouseTaskService.previewRelocationDestinations).mockImplementation(
      async (request) =>
        request.lines.map((line) => ({
          key: line.key,
          slotId: line.destinationSlotId ?? line.sourceInventoryStockId,
          path: 'Kệ',
          reason: 'Gợi ý',
        }))
    )
    const { result } = setup()
    await waitFor(() =>
      expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('stock-1')
    )
    act(() => {
      result.current.preview.markManual(0)
      result.current.form.setValue('lines.0.proposedDestinationSlotId', 'manual')
    })
    act(() => {
      result.current.form.setValue('lines.0.sourceInventoryStockId', 'stock-2')
      result.current.form.setValue('lines.0.sourceSlotId', 'source-2')
      result.current.form.setValue('lines.0.proposedDestinationSlotId', null)
    })
    await waitFor(() =>
      expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('stock-2')
    )
  })

  it('resumes automatic suggestions after changing A to B and back to A', async () => {
    vi.mocked(warehouseTaskService.previewRelocationDestinations).mockImplementation(
      async (request) =>
        request.lines.map((line) => ({
          key: line.key,
          slotId: line.destinationSlotId ?? line.sourceInventoryStockId,
          path: 'Kệ',
          reason: 'Gợi ý',
        }))
    )
    const { result } = setup()
    await waitFor(() =>
      expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('stock-1')
    )
    act(() => {
      result.current.preview.markManual(0)
      result.current.form.setValue('lines.0.proposedDestinationSlotId', 'chosen')
    })
    const changeSource = (id: string) =>
      act(() => {
        result.current.preview.resetManual(0)
        result.current.form.setValue('lines.0.sourceInventoryStockId', id)
        result.current.form.setValue('lines.0.sourceSlotId', 'source-' + id)
        result.current.form.setValue('lines.0.proposedDestinationSlotId', null)
      })
    changeSource('stock-2')
    await waitFor(() =>
      expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('stock-2')
    )
    changeSource('stock-1')
    await waitFor(() =>
      expect(result.current.form.getValues('lines.0.proposedDestinationSlotId')).toBe('stock-1')
    )
  })

  it('keeps the form usable for manual selection when preview fails', async () => {
    vi.mocked(warehouseTaskService.previewRelocationDestinations).mockRejectedValue(
      new Error('offline')
    )
    const { result } = setup()
    await waitFor(() => expect(result.current.preview.note(0)).toContain('Chưa tải được gợi ý'))
    expect(result.current.preview.busy).toBe(false)
    expect(result.current.form.getValues('lines.0.sourceInventoryStockId')).toBe('stock-1')
  })
})

import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BarcodeLookupDialog } from './BarcodeLookupDialog'
const camera = vi.hoisted(() => ({
  stop: vi.fn(),
  code: undefined as ((code: string) => void) | undefined,
}))
vi.mock('@/lib/camera-scan', () => ({
  CAMERA_FAILURE_MESSAGES: {},
  startCameraScan: vi.fn(async (_video: HTMLVideoElement, code: (value: string) => void) => {
    camera.code = code
    return { stop: camera.stop }
  }),
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
it('accepts one camera result and releases the stream when closed, ignoring late frames', async () => {
  const onCode = vi.fn()
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    warehouses: [
      { id: 'w', warehouseCode: 'DN', warehouseName: 'Đà Nẵng', canManageWarehouse: true },
    ],
    warehouseId: 'w',
    loading: false,
    onRetry: vi.fn(),
    onWarehouseChange: vi.fn(),
    onCode,
    onClosed: vi.fn(),
  }
  const view = render(<BarcodeLookupDialog {...props} />)
  await waitFor(() => expect(camera.code).toBeDefined())
  camera.code?.('0012')
  camera.code?.('0012')
  expect(onCode).toHaveBeenCalledTimes(1)
  view.rerender(<BarcodeLookupDialog {...props} open={false} />)
  await waitFor(() => expect(camera.stop).toHaveBeenCalled())
  camera.code?.('9999')
  expect(onCode).toHaveBeenCalledTimes(1)
})

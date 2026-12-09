'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { CAMERA_FAILURE_MESSAGES, startCameraScan } from '@/lib/camera-scan'
import type { InventoryWarehouseOption } from '../../types/inventory.types'

interface Props {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly warehouses: readonly InventoryWarehouseOption[]
  readonly warehouseId: string
  readonly onWarehouseChange: (id: string) => void
  readonly loading: boolean
  readonly error?: string
  readonly onRetry: () => void
  readonly onCode: (code: string) => void
  readonly onClosed: () => void
}

export function BarcodeLookupDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          props.onClosed()
        }}
      >
        <DialogHeader>
          <DialogTitle>Quét mã hàng hóa</DialogTitle>
          <DialogDescription>Chọn kho và đưa mã vạch hàng hóa vào vùng quét.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {props.open && <BarcodeLookupBody {...props} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function BarcodeLookupBody({
  warehouses,
  warehouseId,
  onWarehouseChange,
  loading,
  error,
  onRetry,
  onCode,
  onOpenChange,
}: Props) {
  const [manual, setManual] = useState(false)
  const [code, setCode] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const accepted = useRef(false)
  const current = useRef(onCode)
  useEffect(() => {
    current.current = onCode
  }, [onCode])
  const ready =
    !loading &&
    !error &&
    warehouses.length > 0 &&
    (!warehouseId || warehouses.some((w) => w.id === warehouseId))
  useEffect(() => {
    if (manual || !ready || !video.current) return
    let cancelled = false
    let handle: { stop: () => void } | undefined
    const hidden = () => {
      if (document.hidden) {
        cancelled = true
        handle?.stop()
        onOpenChange(false)
      }
    }
    document.addEventListener('visibilitychange', hidden)
    void startCameraScan(
      video.current,
      (value) => {
        if (cancelled || accepted.current) return
        if (!value.trim() || value.length > 255) {
          setFailure('Mã không hợp lệ. Vui lòng nhập mã hoặc thử lại.')
          return
        }
        accepted.current = true
        current.current(value.trim())
      },
      (reason) => {
        if (!cancelled) setFailure(CAMERA_FAILURE_MESSAGES[reason])
      }
    ).then((started) => {
      if (cancelled) started.stop()
      else handle = started
    })
    return () => {
      cancelled = true
      handle?.stop()
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [manual, ready, warehouseId, attempt, onOpenChange])
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label htmlFor="barcode-lookup-warehouse">Kho tra cứu</label>
      <NativeSelect
        id="barcode-lookup-warehouse"
        aria-label="Kho tra cứu"
        value={warehouseId}
        disabled={loading}
        onChange={(e) => onWarehouseChange(e.target.value)}
      >
        <NativeSelectOption value="">Tất cả kho được phép truy cập</NativeSelectOption>
        {warehouses.map((w) => (
          <NativeSelectOption key={w.id} value={w.id}>
            {w.warehouseCode} · {w.warehouseName}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {loading && <p role="status">Đang xác minh kho…</p>}
      {error && (
        <div role="alert">
          {error}
          <Button type="button" onClick={onRetry}>
            Thử lại
          </Button>
        </div>
      )}
      {!loading && !error && !ready && (
        <p role="alert">Không có kho hợp lệ. Vui lòng chọn lại kho hoặc kiểm tra quyền truy cập.</p>
      )}
      {!manual && ready && (
        <video
          ref={video}
          playsInline
          muted
          aria-label="Hình ảnh từ camera"
          className="bg-muted aspect-video max-h-[40dvh] w-full border object-cover"
          onPlaying={() => setPlaying(true)}
        />
      )}
      {!manual && ready && !failure && !playing && (
        <p role="status">Đang mở camera… Hãy cấp quyền nếu được hỏi.</p>
      )}
      {failure && (
        <div role="alert">
          {failure}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFailure(null)
              setAttempt((a) => a + 1)
            }}
          >
            Thử lại camera
          </Button>
        </div>
      )}
      {manual ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && code.trim() && code.length <= 255 && !accepted.current) {
              accepted.current = true
              current.current(code.trim())
            }
          }}
        >
          <Input
            aria-label="Mã vạch cần tra cứu"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={255}
            autoComplete="off"
            autoFocus
          />
          <Button type="submit" disabled={!ready || !code.trim()}>
            Tra cứu
          </Button>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFailure(null)
            setManual(true)
          }}
        >
          Nhập mã thủ công
        </Button>
      )}
    </div>
  )
}

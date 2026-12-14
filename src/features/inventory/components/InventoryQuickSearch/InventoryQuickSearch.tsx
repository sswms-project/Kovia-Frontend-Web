'use client'

import { useId, useRef, useState } from 'react'
import Link from 'next/link'
import { ScanBarcode, Search, X } from 'lucide-react'
import { BarcodeLookupDialog } from './BarcodeLookupDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { APP_ROUTES } from '@/routes/app-routes'
import { P } from '@/config/permissionCodes'
import { canUseInventoryQuickSearch } from '@/config/inventory-search-access'
import { useMeQuery } from '@/features/auth/hooks/use-auth'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { WarehouseLocationMapButton } from '@/features/warehouse/components/WarehouseLocationMap'
import { useInventoryQuickSearch } from '../../hooks/use-inventory-quick-search'
import { inventoryQuickSearchTermSchema } from '../../schemas/inventory-quick-search.schema'
import { ErrorState } from '@/components/ErrorState'
import { getApiErrorMessage, isApiErrorResponse } from '@/lib/api-error'

export function InventoryQuickSearch() {
  const me = useMeQuery()
  if (!me.isSuccess || !canUseInventoryQuickSearch(me.data)) return null
  const scope = JSON.stringify([
    me.data.tenantId,
    me.data.id,
    me.data.permissions,
    me.dataUpdatedAt,
  ])
  return (
    <QuickSearchSession
      key={scope}
      scope={scope}
      canViewMap={me.data.permissions.includes(P.WAREHOUSES_VIEW)}
    />
  )
}

function QuickSearchSession({
  scope,
  canViewMap,
}: {
  readonly scope: string
  readonly canViewMap: boolean
}) {
  const titleId = useId()
  const trigger = useRef<HTMLAnchorElement>(null)
  const exactTrigger = useRef<HTMLButtonElement>(null)
  const resultTitle = useRef<HTMLElement>(null)
  const mobileInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [exactBarcode, setExactBarcode] = useState(false)
  const pendingCode = useRef<string | null>(null)
  const scanTrigger = useRef<HTMLButtonElement>(null)
  const [text, setText] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [page, setPage] = useState(1)
  const [warehouseNotice, setWarehouseNotice] = useState(false)
  const validation = exactBarcode
    ? { success: text.trim().length > 0 && text.length <= 255 }
    : inventoryQuickSearchTermSchema.safeParse(text)
  const validationError =
    text.trim() && !validation.success
      ? (inventoryQuickSearchTermSchema.safeParse(text).error?.issues[0]?.message ??
        'Mã không hợp lệ.')
      : undefined
  const debounced = useDebouncedValue(open ? text.trim() : '', 300)
  const term = exactBarcode ? text.trim() : debounced.length >= 2 ? debounced : ''
  const current = term === text.trim()
  const { warehouses, results, warehouseUnavailable, effectiveWarehouseId } =
    useInventoryQuickSearch(scope, term, warehouseId, page, open || scanOpen, exactBarcode, open)
  if (!exactBarcode && !scanOpen && warehouseUnavailable && warehouseId !== '') {
    setWarehouseId('')
    setPage(1)
    setWarehouseNotice(true)
  }
  const error = warehouses.error ?? results.error
  const retryable = !isApiErrorResponse(error) || error.statusCode >= 500
  const visible =
    open &&
    (!exactBarcode || !warehouseUnavailable) &&
    current &&
    !validationError &&
    !warehouses.isFetching &&
    !warehouses.isError &&
    !results.isFetching &&
    results.isSuccess
  const number = (value: number, precision: number) =>
    value.toLocaleString('vi-VN', { maximumFractionDigits: precision })
  const canNavigate =
    open &&
    validation.success &&
    warehouses.isSuccess &&
    !warehouses.isFetching &&
    warehouses.data.length > 0 &&
    !warehouseUnavailable
  const searchHref = {
    pathname: APP_ROUTES.inventory,
    query: { searchTerm: text.trim(), warehouseId: effectiveWarehouseId },
  }

  function submit() {
    if (exactBarcode) {
      setOpen(true)
      return
    }
    if (!canNavigate) {
      setOpen(true)
      return
    }
    // Use the same link as a pointer click so existing document click guards can block leaving.
    trigger.current?.click()
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <form
            className="bg-surface-container-lowest text-on-surface border-primary/60 focus-within:ring-primary-container mx-1 flex h-9 min-w-0 items-center rounded-full border shadow-sm focus-within:ring-2"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <Input
              name="searchTerm"
              autoComplete="off"
              spellCheck={false}
              aria-label="Tìm nhanh hàng hóa"
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-controls={`${titleId}-popup`}
              placeholder="Tìm nhanh hàng hóa…"
              maxLength={255}
              className="text-on-surface placeholder:text-on-surface-variant hidden h-8 w-48 rounded-full border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 lg:block xl:w-64"
              value={text}
              onFocus={() => setOpen(true)}
              onChange={(event) => {
                setExactBarcode(false)
                setText(event.target.value)
                setPage(1)
                setOpen(true)
              }}
            />
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="text-primary h-9 w-9 shrink-0 rounded-full"
            >
              {exactBarcode ? (
                <button
                  ref={exactTrigger}
                  type="button"
                  aria-label="Tìm hàng hóa"
                  aria-expanded={open}
                  aria-controls={`${titleId}-popup`}
                  onClick={() => setOpen(true)}
                >
                  <Search aria-hidden="true" />
                </button>
              ) : (
                <Link
                  ref={trigger}
                  href={searchHref}
                  prefetch={false}
                  aria-label="Tìm hàng hóa"
                  aria-expanded={open}
                  aria-controls={`${titleId}-popup`}
                  onClick={(event) => {
                    if (exactBarcode || !canNavigate) {
                      event.preventDefault()
                      setOpen(true)
                    }
                  }}
                  onNavigate={() => setOpen(false)}
                >
                  <Search aria-hidden="true" />
                </Link>
              )}
            </Button>
            <Button
              ref={scanTrigger}
              type="button"
              variant="ghost"
              size="icon"
              className="border-outline-variant size-9 shrink-0 rounded-full border-l"
              aria-label="Quét mã vạch hàng hóa"
              title="Quét mã vạch hàng hóa"
              onClick={() => {
                setOpen(false)
                setScanOpen(true)
              }}
            >
              <ScanBarcode aria-hidden="true" />
            </Button>
          </form>
        </PopoverAnchor>
        <PopoverContent
          id={`${titleId}-popup`}
          aria-labelledby={titleId}
          align="end"
          className="bg-surface-container-lowest text-on-surface border-outline-variant max-h-(--radix-popover-content-available-height) w-[min(42rem,calc(100vw-1rem))] gap-3 overflow-y-auto border p-3"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            if (exactBarcode) resultTitle.current?.focus()
            else if (mobileInput.current?.getClientRects().length) mobileInput.current.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (!scanOpen) {
              if (exactBarcode) exactTrigger.current?.focus()
              else trigger.current?.focus()
            }
          }}
          onInteractOutside={(event) => {
            if (event.target instanceof Element && event.target.closest('[role="dialog"]'))
              event.preventDefault()
          }}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <strong id={titleId} ref={resultTitle} tabIndex={-1}>
              Tìm nhanh hàng hóa
            </strong>
            <NativeSelect
              className="order-3 col-span-2 w-full min-w-0 sm:order-2 sm:col-span-1 sm:max-w-80 sm:justify-self-end"
              aria-label="Kho tìm kiếm"
              value={effectiveWarehouseId}
              onChange={(event) => {
                setWarehouseId(event.target.value)
                setWarehouseNotice(false)
                setPage(1)
              }}
            >
              <NativeSelectOption value="">Tất cả kho được phép truy cập</NativeSelectOption>
              {warehouses.data?.map((w) => (
                <NativeSelectOption key={w.id} value={w.id}>
                  {w.warehouseCode} · {w.warehouseName}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Đóng tìm kiếm"
              className="order-2 sm:order-3"
              onClick={() => setOpen(false)}
            >
              <X />
            </Button>
          </div>
          <Input
            name="searchTerm"
            autoComplete="off"
            spellCheck={false}
            ref={mobileInput}
            aria-label="Từ khóa tìm hàng hóa"
            placeholder="Tên, SKU hoặc barcode…"
            value={text}
            maxLength={255}
            className="lg:hidden"
            onChange={(event) => {
              setExactBarcode(false)
              setText(event.target.value)
              setPage(1)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
          />

          {exactBarcode && (
            <p role="status">
              Đang tra theo mã vạch chính xác{' '}
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOpen(false)
                  setScanOpen(true)
                }}
              >
                Quét lại
              </Button>
            </p>
          )}
          {exactBarcode && warehouseUnavailable && (
            <p role="alert">Kho đã chọn không còn khả dụng. Vui lòng chọn lại kho.</p>
          )}
          {warehouseNotice && (
            <p role="status">
              Kho đã chọn không còn trong danh sách khả dụng. Đã chuyển sang tất cả kho được phép
              truy cập.
            </p>
          )}
          {validationError ? (
            <p role="alert">{validationError}</p>
          ) : error ? (
            <ErrorState
              error={error}
              variant="inline"
              description={getApiErrorMessage(error)}
              onRetry={
                retryable
                  ? () => {
                      if (warehouses.isError) void warehouses.refetch()
                      else void results.refetch()
                    }
                  : undefined
              }
            />
          ) : warehouses.isFetching || (term && (!current || results.isFetching)) ? (
            <p role="status">Đang tìm kiếm…</p>
          ) : warehouses.isSuccess && !warehouses.data.length ? (
            <p>Bạn chưa có kho được phép truy cập.</p>
          ) : !term ? (
            <p>Nhập ít nhất 2 ký tự để xem gợi ý. Nhấn Enter để xem kết quả trong tồn kho.</p>
          ) : visible && !results.data.items.length ? (
            <p>Không có vị trí còn tồn phù hợp với từ khóa và phạm vi kho.</p>
          ) : null}
          <div className="max-h-[55dvh] space-y-2 overflow-y-auto">
            {visible &&
              results.data.items.map((item) => (
                <div
                  key={`${item.productId}:${item.warehouseId}:${item.slotId}:${item.unitId}`}
                  className="border-outline-variant space-y-1 border p-3"
                >
                  <strong>
                    <Link
                      href={{
                        pathname: APP_ROUTES.inventory,
                        query: { productId: item.productId, warehouseId: item.warehouseId },
                      }}
                      prefetch={false}
                      className="hover:underline"
                      onNavigate={() => setOpen(false)}
                    >
                      {item.sku} · {item.productName}
                    </Link>
                  </strong>
                  <p>
                    {item.warehouseName} · {item.locationLabel}
                  </p>
                  <p>
                    Tồn thực tế: {number(item.quantityOnHand, item.quantityPrecision)} · Khả dụng:{' '}
                    {number(item.availableQuantity, item.quantityPrecision)} {item.unitName}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="outline" className="h-10 sm:h-8">
                      <Link
                        href={{
                          pathname: APP_ROUTES.inventory,
                          query: { productId: item.productId, warehouseId: item.warehouseId },
                        }}
                        prefetch={false}
                        onNavigate={() => setOpen(false)}
                      >
                        Xem trong tồn kho
                      </Link>
                    </Button>
                    <WarehouseLocationMapButton
                      className="mt-0"
                      warehouseId={item.warehouseId}
                      warehouseName={item.warehouseName}
                      slotId={item.slotId}
                      locationLabel={item.locationLabel}
                      productLabel={`${item.sku} · ${item.productName}`}
                      canView={canViewMap}
                      accessScope={scope}
                      sourceVersion={results.data.snapshotAt}
                      ready={visible}
                    />
                  </div>
                </div>
              ))}
          </div>
          {visible && (
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Trước
              </Button>
              <span>Trang {page}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={!results.data.hasMore}
                onClick={() => setPage(page + 1)}
              >
                Sau
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      <BarcodeLookupDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        warehouses={warehouses.data ?? []}
        warehouseId={warehouseId}
        loading={warehouses.isFetching}
        error={warehouses.error?.message}
        onRetry={() => {
          void warehouses.refetch()
        }}
        onWarehouseChange={(id) => {
          setWarehouseId(id)
          setPage(1)
        }}
        onCode={(code) => {
          pendingCode.current = code
          setScanOpen(false)
        }}
        onClosed={() => {
          const code = pendingCode.current
          pendingCode.current = null
          if (code !== null) {
            setText(code)
            setExactBarcode(true)
            setPage(1)
            setOpen(true)
          } else scanTrigger.current?.focus()
        }}
      />
    </>
  )
}

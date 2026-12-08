'use client'

import { useId, useRef, useState } from 'react'
import Link from 'next/link'
import { PackageSearch, Search, SearchX, Warehouse, X, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyMedia } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { APP_ROUTES } from '@/routes/app-routes'
import { P } from '@/config/permissionCodes'
import { useMeQuery } from '@/features/auth/hooks/use-auth'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { useInventoryQuickSearch } from '../../hooks/use-inventory-quick-search'
import { inventoryQuickSearchTermSchema } from '../../schemas/inventory-quick-search.schema'
import { InventoryQuickSearchResult } from './InventoryQuickSearchResult'
import { ErrorState } from '@/components/ErrorState'
import { getApiErrorMessage, isApiErrorResponse } from '@/lib/api-error'

export function InventoryQuickSearch() {
  const me = useMeQuery()
  if (!me.isSuccess || !me.data.tenantId || !me.data.permissions.includes(P.INVENTORY_VIEW))
    return null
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
  const mobileInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [page, setPage] = useState(1)
  const [warehouseNotice, setWarehouseNotice] = useState(false)
  const validation = inventoryQuickSearchTermSchema.safeParse(text)
  const validationError =
    text.trim() && !validation.success ? validation.error.issues[0]?.message : undefined
  const debounced = useDebouncedValue(open ? text.trim() : '', 300)
  const term = debounced.length >= 2 ? debounced : ''
  const current = term === text.trim()
  const { warehouses, results, warehouseUnavailable, effectiveWarehouseId } =
    useInventoryQuickSearch(scope, term, warehouseId, page, open)
  if (warehouseUnavailable && warehouseId !== '') {
    setWarehouseId('')
    setPage(1)
    setWarehouseNotice(true)
  }
  const error = warehouses.error ?? results.error
  const retryable = !isApiErrorResponse(error) || error.statusCode >= 500
  const visible =
    open &&
    current &&
    !validationError &&
    !warehouses.isFetching &&
    !warehouses.isError &&
    !results.isFetching &&
    results.isSuccess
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
    if (!canNavigate) {
      setOpen(true)
      return
    }
    // Use the same link as a pointer click so existing document click guards can block leaving.
    trigger.current?.click()
  }

  return (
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
            <Link
              ref={trigger}
              href={searchHref}
              prefetch={false}
              aria-label="Tìm hàng hóa"
              aria-expanded={open}
              aria-controls={`${titleId}-popup`}
              onClick={(event) => {
                if (!canNavigate) {
                  event.preventDefault()
                  setOpen(true)
                }
              }}
              onNavigate={() => setOpen(false)}
            >
              <Search aria-hidden="true" />
            </Link>
          </Button>
        </form>
      </PopoverAnchor>
      <PopoverContent
        id={`${titleId}-popup`}
        aria-labelledby={titleId}
        align="end"
        className="bg-surface-container-lowest text-on-surface border-outline-variant max-h-(--radix-popover-content-available-height) w-[min(36rem,calc(100vw-1rem))] gap-0 overflow-y-auto border p-0 shadow-xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (mobileInput.current?.getClientRects().length) mobileInput.current.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          trigger.current?.focus()
        }}
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest('[role="dialog"]'))
            event.preventDefault()
        }}
      >
        <div className="bg-surface-container-low border-outline-variant space-y-3 border-b p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="bg-primary-container text-on-primary-container flex size-8 shrink-0 items-center justify-center rounded-full">
                <PackageSearch className="size-4" aria-hidden="true" />
              </span>
              <strong id={titleId} className="text-sm">
                Tìm nhanh hàng hóa
              </strong>
            </div>
            <NativeSelect
              className="order-3 col-span-2 w-full min-w-0 sm:order-2 sm:col-span-1 sm:max-w-72 sm:justify-self-end"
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
            className="bg-surface-container-lowest lg:hidden"
            onChange={(event) => {
              setText(event.target.value)
              setPage(1)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
          />
        </div>

        {warehouseNotice && (
          <p role="status" className="bg-warning-container text-on-warning-container px-3 py-2">
            Kho đã chọn không còn trong danh sách khả dụng. Đã chuyển sang tất cả kho được phép truy
            cập.
          </p>
        )}
        {validationError ? (
          <p role="alert" className="text-error p-3">
            {validationError}
          </p>
        ) : error ? (
          <div className="p-3">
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
          </div>
        ) : warehouses.isFetching || (term && (!current || results.isFetching)) ? (
          <div className="space-y-2 p-3">
            <p role="status" className="text-on-surface-variant">
              Đang tìm kiếm…
            </p>
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex gap-3" aria-hidden="true">
                <Skeleton className="size-16 shrink-0 sm:size-20" />
                <div className="flex-1 space-y-2 py-1">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : warehouses.isSuccess && !warehouses.data.length ? (
          <QuickSearchHint icon={Warehouse}>Bạn chưa có kho được phép truy cập.</QuickSearchHint>
        ) : !term ? (
          <QuickSearchHint icon={Search}>
            Nhập ít nhất 2 ký tự để xem gợi ý. Nhấn Enter để xem kết quả trong tồn kho.
          </QuickSearchHint>
        ) : visible && !results.data.items.length ? (
          <QuickSearchHint icon={SearchX}>
            Không có vị trí còn tồn phù hợp với từ khóa và phạm vi kho.
          </QuickSearchHint>
        ) : null}
        {visible && results.data.items.length > 0 && (
          <ul className="max-h-[55dvh] min-h-0 space-y-2 overflow-y-auto p-3">
            {results.data.items.map((item) => (
              <InventoryQuickSearchResult
                key={`${item.productId}:${item.warehouseId}:${item.slotId}:${item.unitId}`}
                item={item}
                accessScope={scope}
                snapshotAt={results.data.snapshotAt}
                canViewMap={canViewMap}
                onNavigate={() => setOpen(false)}
              />
            ))}
          </ul>
        )}
        {visible && (page > 1 || results.data.hasMore) && (
          <div className="border-outline-variant flex items-center justify-between gap-2 border-t p-3">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Trước
            </Button>
            <span className="text-on-surface-variant">Trang {page}</span>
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
  )
}

function QuickSearchHint({
  icon: Icon,
  children,
}: {
  readonly icon: LucideIcon
  readonly children: string
}) {
  return (
    <Empty className="flex-none gap-2 px-6 py-8">
      <EmptyMedia
        variant="icon"
        className="bg-primary-container text-on-primary-container mb-0 size-11 rounded-full"
      >
        <Icon className="size-5" aria-hidden="true" />
      </EmptyMedia>
      <EmptyDescription className="text-on-surface-variant max-w-xs">{children}</EmptyDescription>
    </Empty>
  )
}

import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProductThumbnail } from '@/components/ProductThumbnail'
import { WarehouseLocationMapButton } from '@/features/warehouse/components/WarehouseLocationMap'
import { APP_ROUTES } from '@/routes/app-routes'
import { cn } from '@/lib/utils'
import type { InventoryQuickSearchItem } from '../../types/inventory-quick-search.types'

interface InventoryQuickSearchResultProps {
  readonly item: InventoryQuickSearchItem
  readonly accessScope: string
  readonly snapshotAt: string
  readonly canViewMap: boolean
  readonly onNavigate: () => void
}

export function InventoryQuickSearchResult({
  item,
  accessScope,
  snapshotAt,
  canViewMap,
  onNavigate,
}: InventoryQuickSearchResultProps) {
  const href = {
    pathname: APP_ROUTES.inventory,
    query: { productId: item.productId, warehouseId: item.warehouseId },
  }
  const number = (value: number) =>
    value.toLocaleString('vi-VN', { maximumFractionDigits: item.quantityPrecision })

  return (
    <li className="border-outline-variant hover:border-primary/60 hover:bg-surface-container-low flex gap-3 border p-3 transition-colors">
      <ProductThumbnail
        key={item.imageUrl ?? 'none'}
        imageUrl={item.imageUrl}
        productName={item.productName}
        className="border-outline-variant bg-surface-container-lowest size-16 sm:size-20"
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Link
          href={href}
          prefetch={false}
          className="hover:text-primary line-clamp-2 text-sm font-semibold break-words hover:underline"
          onNavigate={onNavigate}
        >
          {item.sku} · {item.productName}
        </Link>
        <p className="text-on-surface-variant flex items-start gap-1">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {item.warehouseName} · {item.locationLabel}
          </span>
        </p>
        <p className="text-on-surface-variant">
          Tồn thực tế: {number(item.quantityOnHand)} · Khả dụng:{' '}
          <span
            className={cn(
              'inline-block px-1.5 py-0.5 font-semibold',
              item.availableQuantity > 0
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-warning-container text-on-warning-container'
            )}
          >
            {number(item.availableQuantity)} {item.unitName}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button asChild size="sm" variant="outline" className="h-10 sm:h-8">
            <Link href={href} prefetch={false} onNavigate={onNavigate}>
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
            accessScope={accessScope}
            sourceVersion={snapshotAt}
            ready
          />
        </div>
      </div>
    </li>
  )
}

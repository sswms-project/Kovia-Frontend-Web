import { USER_ROLES } from '@/config/roles'
import type { UserProfileResponse } from '@/features/auth/types/auth.types'

export function resolveInboundWarehouseFilter(
  profile: UserProfileResponse | undefined,
  requestedId: string
) {
  const warehouses = profile?.accessibleWarehouses ?? []
  const isOwner = profile?.role === USER_ROLES.TenantOwner
  const hasScope = Array.isArray(profile?.accessibleWarehouses)
  const selected = warehouses.find(
    (warehouse) => warehouse.id.toLowerCase() === requestedId.toLowerCase()
  )
  const invalid = Boolean(requestedId) && hasScope && !selected
  const fixed = !isOwner && warehouses.length === 1 && !invalid
  const warehouseId = selected?.id ?? (fixed ? warehouses[0]?.id : undefined)
  const scopeKey = JSON.stringify([
    profile?.tenantId,
    profile?.id,
    profile?.permissions.slice().sort(),
    warehouses.map((warehouse) => warehouse.id).sort(),
  ])
  return {
    warehouses,
    warehouseId,
    fixed,
    invalid,
    hasScope,
    empty: hasScope && warehouses.length === 0,
    allLabel: isOwner ? 'Tất cả kho' : 'Tất cả kho được phân công',
    scopeKey,
    contextKey: `${scopeKey}:${requestedId.toLowerCase()}:${warehouseId ?? ''}`,
  }
}

export function inboundWarehouseHref(pathname: string, warehouseId?: string) {
  return warehouseId ? `${pathname}?${new URLSearchParams({ warehouseId })}` : pathname
}

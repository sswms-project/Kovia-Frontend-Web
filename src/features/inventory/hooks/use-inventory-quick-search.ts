import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/query-keys'
import { inventoryQuickSearchService } from '../services/inventory-quick-search.service'
import { inventoryQuickSearchTermSchema } from '../schemas/inventory-quick-search.schema'

export function useInventoryQuickSearch(
  scope: string,
  searchTerm: string,
  warehouseId: string,
  pageNumber: number,
  enabled: boolean
) {
  const client = useQueryClient()
  useEffect(() => {
    if (!enabled) void client.cancelQueries({ queryKey: ['inventory', 'quick-search', scope] })
    return () => {
      void client.cancelQueries({ queryKey: ['inventory', 'quick-search', scope] })
    }
  }, [client, scope, enabled])
  const warehouses = useQuery({
    queryKey: queryKeys.inventory.quickSearch(scope, { kind: 'warehouses' }),
    queryFn: ({ signal }) => inventoryQuickSearchService.warehouses(signal),
    enabled,
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
  })
  const warehouseUnavailable =
    warehouses.isSuccess &&
    !warehouses.isFetching &&
    !!warehouseId &&
    !warehouses.data.some((warehouse) => warehouse.id === warehouseId)
  const effectiveWarehouseId = warehouseUnavailable ? '' : warehouseId
  const params = {
    searchTerm,
    ...(effectiveWarehouseId ? { warehouseId: effectiveWarehouseId } : {}),
    pageNumber: warehouseUnavailable ? 1 : pageNumber,
    pageSize: 10,
  }
  const results = useQuery({
    queryKey: queryKeys.inventory.quickSearch(scope, params),
    queryFn: ({ signal }) => inventoryQuickSearchService.search(params, signal),
    enabled:
      enabled &&
      inventoryQuickSearchTermSchema.safeParse(searchTerm).success &&
      warehouses.isSuccess &&
      !warehouses.isFetching &&
      warehouses.data.length > 0,
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
  })
  return { warehouses, results, warehouseUnavailable, effectiveWarehouseId }
}

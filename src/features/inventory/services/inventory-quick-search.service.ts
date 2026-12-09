import { axiosClient } from '@/lib/axios'
import { API_ENDPOINTS } from '@/routes/api-endpoints'
import type { ApiResponse } from '@/types/api'
import type { InventoryWarehouseOption } from '../types/inventory.types'
import type { InventoryQuickSearchResponse } from '../types/inventory-quick-search.types'

export const inventoryQuickSearchService = {
  async search(
    params: {
      searchTerm: string
      warehouseId?: string
      pageNumber: number
      pageSize: number
      exactBarcode?: boolean
    },
    signal?: AbortSignal
  ) {
    const response = await axiosClient.get<ApiResponse<InventoryQuickSearchResponse>>(
      API_ENDPOINTS.inventory.quickSearch,
      { params, signal }
    )
    return response.data.data
  },
  async warehouses(signal?: AbortSignal) {
    const response = await axiosClient.get<ApiResponse<InventoryWarehouseOption[]>>(
      API_ENDPOINTS.inventory.quickSearchWarehouses,
      { signal }
    )
    return response.data.data
  },
}

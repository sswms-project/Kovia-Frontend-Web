export interface InventoryQuickSearchItem {
  productId: string
  sku: string
  productName: string
  warehouseId: string
  warehouseName: string
  slotId: string
  locationLabel: string
  unitId: string
  unitName: string
  quantityPrecision: number
  quantityOnHand: number
  reservedQuantity: number
  holdQuantity: number
  availableQuantity: number
}
export interface InventoryQuickSearchResponse {
  items: InventoryQuickSearchItem[]
  pageNumber: number
  pageSize: number
  hasMore: boolean
  exactBarcodeApplied?: boolean
  snapshotAt: string
}

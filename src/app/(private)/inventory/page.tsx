import { InventoryPage } from '@/features/inventory/pages'

export default async function InventoryRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ warehouseId?: string; productId?: string; searchTerm?: string }>
}) {
  const { warehouseId, productId, searchTerm } = await searchParams
  return (
    <InventoryPage
      key={JSON.stringify([warehouseId, productId, searchTerm])}
      initialWarehouseId={warehouseId}
      initialProductId={productId}
      initialSearchTerm={searchTerm}
    />
  )
}

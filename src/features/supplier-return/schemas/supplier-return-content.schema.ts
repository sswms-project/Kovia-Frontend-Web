import { z } from 'zod'
import { createSupplierReturnSchema } from './supplier-return.schema'

export const supplierReturnContentSchema = z.object({
  supplierReturnCode: z.string().max(5000).optional(),
  warehouseId: z.string(),
  supplierId: z.string(),
  sourceGoodsReceiptId: z.string(),
  reason: z.string().max(5000),
  negotiationNote: z.string().max(5000),
  lines: z
    .array(
      createSupplierReturnSchema.shape.lines.element.extend({
        inventoryStockId: z.string(),
        quantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
      })
    )
    .max(500),
})

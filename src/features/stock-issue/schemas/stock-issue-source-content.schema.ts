import { z } from 'zod'

export const stockIssueSourceContentSchema = z.object({
  reason: z.string().max(5000),
  allocations: z
    .array(
      z.object({
        itemId: z.string(),
        inventoryStockId: z.string(),
        path: z.string(),
        quantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
      })
    )
    .max(500),
})

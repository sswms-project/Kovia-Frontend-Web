import { z } from 'zod'

export const relocationContentSchema = z.object({
  warehouseId: z.string(),
  priority: z.enum(['Normal', 'Urgent']),
  dueAt: z.string(),
  reason: z.string().max(5000),
  lines: z
    .array(
      z.object({
        sourceInventoryStockId: z.string(),
        sourceSlotId: z.string(),
        availableQuantity: z.number(),
        quantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
        proposedDestinationSlotId: z.string().nullable(),
      })
    )
    .max(200),
})

export const relocationExecutionContentSchema = z.object({
  lineId: z.string(),
  destinationSlotId: z.string(),
  quantity: z
    .number()
    .nullable()
    .transform((value) => value ?? Number.NaN),
  overrideReason: z.string().max(5000),
})

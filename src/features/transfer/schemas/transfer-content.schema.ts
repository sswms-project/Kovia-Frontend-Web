import { z } from 'zod'
const text = z.string().max(5000)
export const transferContentSchema = z.object({
  transferCode: text,
  requesterName: text,
  requestingDepartment: text,
  sourceWarehouseId: text,
  destinationWarehouseId: text,
  reason: text,
  requiredBy: text,
  plannedTransferDate: text.optional(),
  note: text,
  lines: z
    .array(
      z.object({
        itemId: text.nullable(),
        productId: text,
        unitId: text,
        destinationSlotId: text,
        sourceSlotId: text,
        quantity: z
          .number()
          .finite()
          .nullable()
          .transform((value) => value ?? Number.NaN),
      })
    )
    .max(200),
})

import { z } from 'zod'

export const supplierDeliveryContentSchema = z.object({
  items: z
    .array(
      z.object({
        itemId: z.string(),
        approvedQuantity: z.number(),
        deliveredQuantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
        scannedSlotCode: z
          .string()
          .optional()
          .transform(() => ''),
        scannedProductCode: z
          .string()
          .optional()
          .transform(() => ''),
        quantityPrecision: z.number().optional(),
      })
    )
    .max(500),
})

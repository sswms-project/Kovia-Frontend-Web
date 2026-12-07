import { z } from 'zod'
import { recordStockPickingLineSchema } from './stock-issue.schema'

const scan = z
  .string()
  .optional()
  .transform(() => '')
export const stockPickingContentSchema = z.object({
  lines: z
    .array(
      recordStockPickingLineSchema.extend({
        pickedQuantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
        scannedBarcode: scan,
        scannedSlotCode: scan,
        scannedStagingSlotCode: scan,
      })
    )
    .max(500),
})

import { z } from 'zod'
import { transferCountEntrySchema } from './transfer-receipt.schema'
import { transferPutAwayEntrySchema } from './transfer-putaway.schema'
import { transferReceiptEntrySchema } from './transfer-fulfillment.schema'

const quantity = z
  .number()
  .nullable()
  .transform((value) => value ?? Number.NaN)
const scan = z.string().transform(() => '')
export const transferReceivingLocationContentSchema = z.object({
  receivingSlotId: z.string(),
  scannedSlotCode: scan,
})
export const transferCountContentSchema = z.object({
  keepAtReceiving: z.boolean().optional(),
  damagedSlotId: z.string().optional(),
  scannedDamagedSlotCode: scan.optional(),
  entries: z
    .array(
      transferCountEntrySchema.extend({
        goodQuantity: quantity,
        damagedQuantity: quantity,
        missingQuantity: quantity,
      })
    )
    .max(500),
})
export const transferPutAwayContentSchema = z.object({
  entries: z
    .array(
      transferPutAwayEntrySchema.extend({
        quantity,
        scannedSlotCode: scan,
        scannedProductCode: scan,
        slotCodeUnreadable: z.boolean().transform(() => false),
      })
    )
    .max(500),
})

export const transferLegacyReceiptContentSchema = z.object({
  entries: z
    .array(
      transferReceiptEntrySchema.extend({
        goodQuantity: quantity,
        damagedQuantity: quantity,
        missingQuantity: quantity,
        scannedSlotCode: scan,
        scannedProductCode: scan,
        slotCodeUnreadable: z
          .boolean()
          .optional()
          .transform(() => false),
      })
    )
    .max(500),
})

import { z } from 'zod'
import { putawayLineSchema } from './inbound.schema'

export const putawayContentSchema = z.object({
  lines: z
    .array(
      putawayLineSchema.extend({
        goodsReceiptItemId: z.string(),
        slotId: z.string(),
        enteredUnitId: z.string(),
        enteredQuantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
        confirmedSlotCode: z
          .string()
          .optional()
          .transform(() => ''),
      })
    )
    .max(500),
  overrideReason: z.string().max(5000).optional(),
  overrideReasonCode: z
    .enum(['', 'SlotFull', 'SlotBlocked', 'LabelMismatch', 'Consolidation', 'Other'])
    .optional(),
})

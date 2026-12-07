import { z } from 'zod'

export const damageIsolationContentSchema = z.object({
  goodsReceiptItemId: z.string(),
  localIsolationSlotId: z.string().optional(),
  quantity: z
    .number()
    .nullable()
    .transform((value) => value ?? Number.NaN),
  confirmedSlotCode: z.string().transform(() => ''),
  physicallySeparated: z.boolean().transform(() => false),
})

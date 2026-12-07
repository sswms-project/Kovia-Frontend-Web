import { z } from 'zod'
import { returnLineSchema } from './stock-issue.schema'

export const goodsReturnContentSchema = z.object({
  goodsReturnRequestCode: z.string().max(5000).optional(),
  reason: z.string().max(5000),
  lines: z
    .array(
      returnLineSchema.extend({
        stockIssuePickDetailId: z.string(),
        quantity: z
          .number()
          .nullable()
          .transform((value) => value ?? Number.NaN),
        returnableQuantity: z.number(),
      })
    )
    .max(500),
})

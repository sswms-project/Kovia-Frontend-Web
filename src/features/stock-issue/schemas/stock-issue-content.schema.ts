import { z } from 'zod'
const text = z.string().max(5000)
export const stockIssueContentSchema = z.object({
  stockIssueRequestCode: text,
  stockRecipientId: text,
  warehouseId: text,
  purpose: text,
  referenceCode: text,
  issueDate: text,
  note: text,
  lines: z
    .array(
      z.object({
        productId: text,
        unitId: text,
        note: text,
        quantity: z
          .number()
          .finite()
          .nullable()
          .transform((value) => value ?? Number.NaN),
      })
    )
    .max(500),
})

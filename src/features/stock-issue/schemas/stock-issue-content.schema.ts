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

export const stockIssueDraftDefaultsSchema = z.object({
  warehouseId: text,
  stockRecipientId: text,
  issueDate: text,
})

export function hasStockIssueDraftContent(
  values: z.infer<typeof stockIssueContentSchema>,
  defaults: unknown
) {
  const baseline = stockIssueDraftDefaultsSchema.safeParse(defaults)
  // Old records cannot prove which date or warehouse was prefilled; preserve their content.
  if (!baseline.success) return true
  return Boolean(
    values.warehouseId !== baseline.data.warehouseId ||
    values.stockRecipientId !== baseline.data.stockRecipientId ||
    values.purpose.trim() ||
    values.referenceCode.trim() ||
    values.note.trim() ||
    values.issueDate !== baseline.data.issueDate ||
    values.lines.some(
      (line) =>
        line.productId.trim() || line.unitId.trim() || line.note.trim() || line.quantity !== 1
    )
  )
}

import { z } from 'zod'
import { inboundSourceTypes } from './inbound-request.schema'

const text = z.string().max(5000)
export const inboundRequestDraftSchema = z.object({
  inboundRequestCode: text,
  warehouseId: text,
  receivingAssignedTo: text.optional(),
  sourceType: z.enum(inboundSourceTypes),
  supplierId: text,
  sourceName: text,
  sourceReference: text,
  expectedDate: text,
  lines: z
    .array(
      z.object({
        productId: text,
        unitId: text,
        quantity: z
          .number()
          .finite()
          .nullable()
          .transform((value) => value ?? Number.NaN),
      })
    )
    .max(500),
})

export function hasInboundRequestDraftContent(values: z.infer<typeof inboundRequestDraftSchema>) {
  return Boolean(
    values.warehouseId.trim() ||
    values.receivingAssignedTo?.trim() ||
    values.sourceType !== 'Supplier' ||
    values.supplierId.trim() ||
    values.sourceName.trim() ||
    values.sourceReference.trim() ||
    values.expectedDate.trim() ||
    values.lines.some((line) => line.productId.trim() || line.unitId.trim() || line.quantity !== 1)
  )
}

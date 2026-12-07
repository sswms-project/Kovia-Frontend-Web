import { z } from 'zod'

const text = z.string().max(5000)
const quantity = z
  .number()
  .nullable()
  .transform((value) => value ?? Number.NaN)
const lot = {
  exceptionReason: text,
  isLotTracked: z.boolean(),
  lotNumber: text,
  manufacturedDate: text,
  expiryDate: text,
}
export const receivingContentSchema = z.object({
  localReceivingSlotId: z.string().optional(),
  receiptCode: text,
  inboundRequestId: text,
  lines: z
    .array(
      z.object({
        inboundRequestItemId: text,
        enteredUnitId: text.optional(),
        receivedQty: quantity,
        damagedQty: quantity,
        rejectedQty: quantity.optional(),
        ...lot,
      })
    )
    .max(500),
})
export const documentReviewContentSchema = z.object({
  header: z.object({
    documentNumber: text,
    inboundRequestCode: text,
    supplierName: text,
    documentDate: text,
    supplierDeliveryDate: text,
    warehouseCode: text,
    warehouseName: text,
  }),
  inboundRequestId: text,
  // Acknowledgement must be given again after restoring against current warehouse data.
  acknowledgeWarehouseMismatch: z.boolean().transform(() => false),
  lines: z
    .array(
      z.object({
        sourceLineNumber: z.number(),
        inboundRequestItemId: text,
        confirmedQuantity: quantity,
        damagedQuantity: quantity,
        ...lot,
      })
    )
    .max(500),
})

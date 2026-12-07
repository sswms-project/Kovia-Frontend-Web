import { z } from 'zod'
import { TRANSFER_PICK_REASONS } from '../types/transfer.types'

const unfinishedQuantity = z
  .number()
  .nullable()
  .transform((value) => value ?? Number.NaN)
export const transferSwitchContentSchema = z.object({
  toInventoryStockId: z.string(),
  quantity: unfinishedQuantity,
  reasonCode: z.enum(TRANSFER_PICK_REASONS),
  note: z.string().max(500),
})
export const transferEscalateContentSchema = z.object({
  reasonCode: z.enum(TRANSFER_PICK_REASONS),
  note: z.string().max(500),
})
export const transferReturnPickContentSchema = z.object({
  pickDetailId: z.string(),
  quantity: unfinishedQuantity,
  scannedSlotCode: z
    .string()
    .optional()
    .transform(() => ''),
})

export const transferPickContentSchema = z.object({
  lineId: z.string().nullable(),
  quantity: z.number().nullable(),
  stagingSlotId: z.string().optional().default(''),
})

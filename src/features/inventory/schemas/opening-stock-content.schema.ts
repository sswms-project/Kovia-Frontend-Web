import { z } from 'zod'

const text = z.string().max(5000)
const physical = z.enum(['Good', 'Damaged'])
const eligibility = z.enum(['Available', 'InspectionHold', 'DamageHold', 'Quarantine'])
export const openingStockContentLineSchema = z.object({
  id: text.optional(),
  productId: text,
  slotId: text,
  lotId: text.optional(),
  newLot: z
    .object({ lotNumber: text, manufacturedDate: text.nullable(), expiryDate: text.nullable() })
    .optional(),
  quantity: z
    .number()
    .finite()
    .nullable()
    .transform((value) => value ?? Number.NaN),
  enteredUnitId: text,
  enteredUnitName: text,
  conversionFactor: z.number().finite(),
  qualityStatus: physical,
  eligibilityStatus: eligibility,
  productLabel: text,
  slotLabel: text,
  lotLabel: text.optional(),
})
export const openingStockContentSchema = z.object({
  code: text,
  enteredUnitId: text.optional(),
  warehouseId: text,
  effectiveDate: text,
  newLotNumber: text,
  manufacturedDate: text,
  expiryDate: text,
  acknowledgePendingLots: z.boolean(),
  productId: text,
  slotId: text,
  lotId: text,
  quantity: z
    .number()
    .finite()
    .nullable()
    .transform((value) => value ?? Number.NaN),
  qualityStatus: physical,
  eligibilityStatus: eligibility,
  localDraftLines: z.array(openingStockContentLineSchema).max(200).optional(),
})

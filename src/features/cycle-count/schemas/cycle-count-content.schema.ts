import { z } from 'zod'
const text = z.string().max(5000)
export const cycleCountContentSchema = z.object({
  code: text.optional(),
  warehouseId: text,
  zoneId: text,
  scheduledDate: text,
  priority: z.enum(['Normal', 'Urgent']),
  assignedTo: text,
  items: z
    .array(
      z.object({
        productId: text,
        slotId: text,
        lotId: text.nullable(),
        qualityStatus: z.enum(['Good', 'Damaged', 'Quarantine']),
      })
    )
    .max(500),
  isBlindCount: z.boolean(),
  purpose: text,
  dueDate: text,
})

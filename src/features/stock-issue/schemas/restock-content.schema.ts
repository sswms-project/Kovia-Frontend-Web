import { z } from 'zod'
import { GOODS_RETURN_REQUEST_ITEM_CONDITIONS } from '../types/stock-issue.types'

export const restockContentSchema = z.object({
  items: z
    .array(
      z.object({
        returnItemId: z.string(),
        condition: z.enum(GOODS_RETURN_REQUEST_ITEM_CONDITIONS),
        restockSlotId: z.string().nullable(),
        scannedSlotCode: z
          .string()
          .optional()
          .transform(() => ''),
      })
    )
    .max(500),
})

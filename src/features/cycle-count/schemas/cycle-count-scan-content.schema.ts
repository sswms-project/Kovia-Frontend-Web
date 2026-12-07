import { z } from 'zod'

export const cycleCountScanContentSchema = z.object({
  activeItemId: z.string().nullable(),
  quantity: z.string().max(40),
  damaged: z.string().max(40),
  damageReason: z.string().max(500),
})

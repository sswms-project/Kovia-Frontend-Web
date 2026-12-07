import { z } from 'zod'

export const transferPlanContentSchema = z.object({
  draft: z
    .array(
      z.object({
        itemId: z.string(),
        lines: z
          .array(
            z.object({
              slotId: z.string(),
              path: z.string(),
              plannedTotal: z
                .number()
                .nullable()
                .transform((value) => value ?? Number.NaN),
            })
          )
          .max(20),
      })
    )
    .max(500),
})

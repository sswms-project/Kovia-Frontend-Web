import { z } from 'zod'

export const putawayPlanContentSchema = z.object({
  drafts: z
    .record(
      z.string(),
      z
        .array(
          z.object({
            key: z.string(),
            slotId: z.string(),
            quantity: z
              .number()
              .nullable()
              .transform((value) => value ?? Number.NaN),
          })
        )
        .max(500)
    )
    .refine((value) => Object.values(value).reduce((total, rows) => total + rows.length, 0) <= 500),
})

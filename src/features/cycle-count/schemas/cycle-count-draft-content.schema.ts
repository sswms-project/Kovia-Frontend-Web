import { z } from 'zod'

const fields = z
  .record(z.string(), z.string().max(5000))
  .refine((value) => Object.keys(value).length <= 500, 'Bản lưu vượt 500 dòng.')
export const cycleCountDraftContentSchema = z.object({
  quantities: fields.default({}),
  damaged: fields.default({}),
  notes: fields.default({}),
  damage: z
    .record(
      z.string(),
      z.object({
        reason: z.string().max(5000),
        evidence: z
          .array(z.unknown())
          .transform(() => [] as { id: string; fileName: string }[])
          .default([]),
      })
    )
    .default({}),
})

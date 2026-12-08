import { z } from 'zod'

export const inventoryQuickSearchTermSchema = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập từ khóa tìm kiếm.')
  .max(255, 'Từ khóa tìm kiếm tối đa 255 ký tự.')
  .refine(
    (value) => value.split(/\s+/u).filter(Boolean).length <= 6,
    'Vui lòng nhập tối đa 6 từ tìm kiếm.'
  )

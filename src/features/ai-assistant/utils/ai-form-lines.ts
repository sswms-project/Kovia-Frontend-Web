import type { StockIssueProductOption } from '@/features/stock-issue/types/stock-issue.types'
import {
  formatStockIssueQuantity,
  isStockIssueQuantityWithinPrecision,
  stockIssueBaseQuantity,
} from '@/features/stock-issue/utils/stock-issue-format'
import { QUANTITY_MAX_DECIMALS } from '@/lib/quantity-rules'
import type { AiDraftLine } from '../schemas/ai-draft-line.schema'
import type { AiFormLine, AiFormProductSnapshot } from '../schemas/ai-form-card.schema'
import type { AiFormSubmitLine } from '../types/ai-form.types'

export interface AiFormLineErrors {
  readonly product?: string
  readonly quantity?: string
  /** Only a server answer names the unit (the form always offers one of the product's own). */
  readonly unit?: string
}

export function createAiFormLine(sequence: number): AiFormLine {
  return { key: `line-${sequence}`, product: null, quantity: '', unitId: '' }
}

/** Highest number used in the keys of restored lines, so new keys never repeat. */
export function getAiFormLineSequence(lines: readonly AiFormLine[]): number {
  return lines.reduce((highest, line) => Math.max(highest, Number(line.key.slice(5)) || 0), 0)
}

export function toAiFormProduct(option: StockIssueProductOption): AiFormProductSnapshot {
  return {
    id: option.id,
    sku: option.sku,
    name: option.productName,
    baseUnitId: option.unitId,
    baseUnitName: option.unitName,
    availableQuantity: option.availableQuantity,
    units:
      option.units.length > 0
        ? option.units.map(({ unitId, unitName, conversionFactor, quantityPrecision }) => ({
            unitId,
            unitName,
            conversionFactor,
            quantityPrecision,
          }))
        : [
            {
              unitId: option.unitId,
              unitName: option.unitName,
              conversionFactor: 1,
              quantityPrecision: 0,
            },
          ],
  }
}

/**
 * A line of the editor DTO (or of a `collect_input` prefill) as a form row. The full product snapshot
 * (units, base unit, availability) comes with it, so the row needs no lookup, even when its product
 * has no stock left to be searched.
 */
export function toAiFormLine(line: AiDraftLine, index: number): AiFormLine {
  const units =
    line.units.length > 0
      ? line.units.map((unit) => ({
          unitId: unit.unitId,
          unitName: unit.name,
          conversionFactor: unit.factor,
          quantityPrecision: unit.quantityPrecision,
        }))
      : [
          {
            unitId: line.baseUnitId,
            unitName: line.baseUnitName,
            conversionFactor: 1,
            quantityPrecision: 0,
          },
        ]
  return {
    key: `line-${index + 1}`,
    product: {
      id: line.productId,
      sku: line.sku,
      name: line.productName,
      baseUnitId: line.baseUnitId,
      baseUnitName: line.baseUnitName,
      availableQuantity: line.availableBaseQuantity,
      units,
    },
    quantity: String(line.quantity),
    unitId: line.unitId,
  }
}

export function getAiFormLineUnit(line: AiFormLine) {
  const unitId = line.unitId || line.product?.baseUnitId
  return line.product?.units.find((unit) => unit.unitId === unitId)
}

export function parseAiFormQuantity(text: string): number {
  // Plain numbers only: Number() would also read "1e3" as 1000 and "0x10" as 16.
  return /^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : Number.NaN
}

/**
 * What the user typed in a quantity box, as the plain "1234.5" the line keeps, read the Vietnamese way: "," is the
 * decimal mark, "." groups thousands ("1.000" = 1000, "1.000,25" = 1000.25, "1 000" = 1000). A single "." followed by
 * one, two or four+ digits is a decimal mark ("0.5", "1.25"); with the other mark present, the last one is decimal.
 * Anything else ("1e3", "1,2,3", ",") is kept as typed so validation reports it; nothing is rounded.
 */
export function normalizeAiQuantityText(text: string): string {
  const compact = text.trim().replace(/\s+/g, '')
  if (!/^-?[\d.,]+$/.test(compact)) return compact
  const commas = (compact.match(/,/g) ?? []).length
  const dots = (compact.match(/\./g) ?? []).length
  if (commas > 0 && dots > 0) {
    const decimal = compact.lastIndexOf(',') > compact.lastIndexOf('.') ? ',' : '.'
    const [whole, fraction] = [
      compact.slice(0, compact.lastIndexOf(decimal)),
      compact.slice(compact.lastIndexOf(decimal) + 1),
    ]
    // The whole part must group thousands with the other mark only ("1.000,25"); "1,2.3" stays as typed.
    const grouping = decimal === ',' ? /^-?\d{1,3}(\.\d{3})*$/ : /^-?\d{1,3}(,\d{3})*$/
    return grouping.test(whole) ? `${whole.replace(/[.,]/g, '')}.${fraction}` : compact
  }
  if (commas > 1) return compact
  if (commas === 1) return compact.replace(',', '.')
  if (dots > 1) return /^-?\d{1,3}(\.\d{3})+$/.test(compact) ? compact.replace(/\./g, '') : compact
  if (dots === 1 && /^-?[1-9]\d{0,2}\.\d{3}$/.test(compact)) return compact.replace('.', '')
  return compact
}

/** The line's plain quantity as the box shows it ("0,5"). */
export function displayAiQuantity(quantity: string): string {
  return quantity.replace('.', ',')
}

/** Quantity of the line in the product's base unit. */
export function getAiFormLineBaseQuantity(line: AiFormLine): number {
  return stockIssueBaseQuantity(
    parseAiFormQuantity(line.quantity),
    getAiFormLineUnit(line)?.conversionFactor ?? 1
  )
}

export function exceedsAiFormLineAvailable(line: AiFormLine): boolean {
  return (
    Boolean(line.product) &&
    // Rounded so 3 × 0,1 (0.30000000000000004) is not "above" 0,3 available.
    Number(getAiFormLineBaseQuantity(line).toFixed(6)) > (line.product?.availableQuantity ?? 0)
  )
}

/**
 * The shortage of a line above the available quantity, with the numbers the user needs to fix it: what was asked, what
 * is available, what is missing and the most this line may take (in the entered unit too when it is not the base one).
 * Null when the line is within stock.
 */
export function describeAiFormLineShortage(line: AiFormLine): string | null {
  const { product } = line
  if (!product || !exceedsAiFormLineAvailable(line)) return null
  const base = product.baseUnitName
  const available = Math.max(0, product.availableQuantity)
  const requested = Number(getAiFormLineBaseQuantity(line).toFixed(QUANTITY_MAX_DECIMALS))
  const shortage = Number((requested - available).toFixed(QUANTITY_MAX_DECIMALS))
  const unit = getAiFormLineUnit(line)
  const factor = unit?.conversionFactor ?? 1
  const asked =
    unit && factor !== 1
      ? `${formatStockIssueQuantity(parseAiFormQuantity(line.quantity))} ${unit.unitName} = ${formatStockIssueQuantity(requested)} ${base}`
      : `${formatStockIssueQuantity(requested)} ${base}`
  let most = `${formatStockIssueQuantity(available)} ${base}`
  if (unit && factor !== 1) {
    const decimals = Math.min(unit.quantityPrecision, QUANTITY_MAX_DECIMALS)
    const scale = 10 ** decimals
    const inUnit = Math.floor(Number(((available / factor) * scale).toFixed(6))) / scale
    if (inUnit > 0) most = `${formatStockIssueQuantity(inUnit)} ${unit.unitName} hoặc ${most}`
  }
  return (
    `Vượt tồn khả dụng: cần ${asked}, khả dụng ${formatStockIssueQuantity(available)} ${base}, ` +
    `thiếu ${formatStockIssueQuantity(shortage)} ${base}. Hãy giảm số lượng (tối đa ${most}).`
  )
}

export function validateAiFormLine(line: AiFormLine): AiFormLineErrors {
  if (!line.product) return { product: 'Chọn sản phẩm.' }
  const quantity = parseAiFormQuantity(line.quantity)
  if (line.quantity.trim() === '') return { quantity: 'Nhập số lượng.' }
  if (Number.isNaN(quantity))
    return { quantity: 'Số lượng không hợp lệ. Dùng dấu phẩy cho phần thập phân, ví dụ 1,5.' }
  if (quantity <= 0) return { quantity: 'Số lượng phải lớn hơn 0.' }
  const unit = getAiFormLineUnit(line)
  // Stock keeps QUANTITY_MAX_DECIMALS decimals, so a unit with a finer precision (Tấn: 3) is capped like the server does.
  const decimals = unit
    ? Math.min(unit.quantityPrecision, QUANTITY_MAX_DECIMALS)
    : QUANTITY_MAX_DECIMALS
  if (unit && !isStockIssueQuantityWithinPrecision(quantity, decimals)) {
    return {
      quantity:
        decimals === 0
          ? `Đơn vị ${unit.unitName} chỉ nhận số nguyên.`
          : `Đơn vị ${unit.unitName} chỉ nhận tối đa ${decimals} chữ số thập phân.`,
    }
  }
  return {}
}

export function toAiFormSubmitLines(lines: readonly AiFormLine[]): AiFormSubmitLine[] {
  return lines.flatMap((line) =>
    line.product
      ? [
          {
            productId: line.product.id,
            quantity: parseAiFormQuantity(line.quantity),
            unitId: line.unitId || line.product.baseUnitId,
          },
        ]
      : []
  )
}

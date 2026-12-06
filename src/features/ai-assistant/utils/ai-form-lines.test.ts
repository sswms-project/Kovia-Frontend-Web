import { describe, expect, it } from 'vitest'

import type { AiFormLine } from '../schemas/ai-form-card.schema'
import {
  describeAiFormLineShortage,
  displayAiQuantity,
  exceedsAiFormLineAvailable,
  getAiFormLineBaseQuantity,
  normalizeAiQuantityText,
  parseAiFormQuantity,
  toAiFormSubmitLines,
  validateAiFormLine,
} from './ai-form-lines'

const CAI = '11111111-1111-4111-8111-111111111111'
const HOP = '22222222-2222-4222-8222-222222222222'
const TAN = '33333333-3333-4333-8333-333333333333'
const KG = '44444444-4444-4444-8444-444444444444'
const GRAM = '55555555-5555-4555-8555-555555555555'

/** Pin AA: base Cái (whole numbers), Hộp = 8 Cái. */
function pinLine(quantity: string, unitId = CAI): AiFormLine {
  return {
    key: 'line-1',
    product: {
      id: '66666666-6666-4666-8666-666666666666',
      sku: 'SKU000002',
      name: 'Pin AA',
      baseUnitId: CAI,
      baseUnitName: 'Cái',
      availableQuantity: 267,
      units: [
        { unitId: CAI, unitName: 'Cái', conversionFactor: 1, quantityPrecision: 0 },
        { unitId: HOP, unitName: 'Hộp', conversionFactor: 8, quantityPrecision: 0 },
      ],
    },
    quantity,
    unitId,
  }
}

/** Sugar: base Kilôgam, Gram = 0,001 kg; Tấn keeps 3 decimals but stock stores 2. */
function sugarLine(quantity: string, unitId = KG): AiFormLine {
  return {
    key: 'line-1',
    product: {
      id: '77777777-7777-4777-8777-777777777777',
      sku: 'QI-KG',
      name: 'Đường cát QA',
      baseUnitId: KG,
      baseUnitName: 'Kilôgam',
      availableQuantity: 100.5,
      units: [
        { unitId: KG, unitName: 'Kilôgam', conversionFactor: 1, quantityPrecision: 3 },
        { unitId: GRAM, unitName: 'Gram', conversionFactor: 0.001, quantityPrecision: 3 },
        { unitId: TAN, unitName: 'Tấn', conversionFactor: 1000, quantityPrecision: 3 },
      ],
    },
    quantity,
    unitId,
  }
}

describe('normalizeAiQuantityText', () => {
  it.each([
    ['1.000', '1000'],
    ['1 000', '1000'],
    ['100.000', '100000'],
    ['1.000,25', '1000.25'],
    ['1,000.25', '1000.25'],
    ['1,5', '1.5'],
    ['0,25', '0.25'],
    ['0.5', '0.5'],
    ['1.25', '1.25'],
    ['12,5\t\r\n', '12.5'],
    [' 2 ', '2'],
  ])('reads %j the Vietnamese way as %j', (typed, expected) => {
    expect(normalizeAiQuantityText(typed)).toBe(expected)
  })

  it.each(['1e3', '0x10', '1,2,3', 'abc', '1,2.3', '1.2.3', '12.34.5,6'])(
    'keeps %j as typed so validation reports it',
    (typed) => {
      expect(normalizeAiQuantityText(typed)).toBe(typed)
    }
  )
})

describe('parseAiFormQuantity', () => {
  it('reads plain numbers only', () => {
    expect(parseAiFormQuantity('1000')).toBe(1000)
    expect(parseAiFormQuantity('0.25')).toBe(0.25)
    expect(parseAiFormQuantity('1e3')).toBeNaN()
    expect(parseAiFormQuantity('0x10')).toBeNaN()
    expect(parseAiFormQuantity(',')).toBeNaN()
    expect(parseAiFormQuantity('')).toBeNaN()
  })
})

describe('displayAiQuantity', () => {
  it('shows the decimal mark as a comma', () => {
    expect(displayAiQuantity('0.5')).toBe('0,5')
    expect(displayAiQuantity('1000')).toBe('1000')
  })
})

describe('validateAiFormLine', () => {
  it('asks for a product and a quantity', () => {
    expect(validateAiFormLine({ ...pinLine('2'), product: null })).toEqual({
      product: 'Chọn sản phẩm.',
    })
    expect(validateAiFormLine(pinLine(''))).toEqual({ quantity: 'Nhập số lượng.' })
  })

  it('reports an unreadable number instead of turning it into 0 or 1000', () => {
    const invalid = 'Số lượng không hợp lệ. Dùng dấu phẩy cho phần thập phân, ví dụ 1,5.'
    expect(validateAiFormLine(pinLine('1e3'))).toEqual({ quantity: invalid })
    expect(validateAiFormLine(pinLine(','))).toEqual({ quantity: invalid })
  })

  it('refuses zero and negative quantities', () => {
    expect(validateAiFormLine(pinLine('0'))).toEqual({ quantity: 'Số lượng phải lớn hơn 0.' })
    expect(validateAiFormLine(pinLine('-1'))).toEqual({ quantity: 'Số lượng phải lớn hơn 0.' })
  })

  it('accepts only whole numbers for a whole-number unit, in the base unit and in Hộp', () => {
    expect(validateAiFormLine(pinLine('12.5'))).toEqual({
      quantity: 'Đơn vị Cái chỉ nhận số nguyên.',
    })
    expect(validateAiFormLine(pinLine('0.25', HOP))).toEqual({
      quantity: 'Đơn vị Hộp chỉ nhận số nguyên.',
    })
    expect(validateAiFormLine(pinLine('2', HOP))).toEqual({})
  })

  it('caps a unit with 3 decimals at the 2 decimals stock keeps', () => {
    expect(validateAiFormLine(sugarLine('1.25'))).toEqual({})
    expect(validateAiFormLine(sugarLine('0.125'))).toEqual({
      quantity: 'Đơn vị Kilôgam chỉ nhận tối đa 2 chữ số thập phân.',
    })
    expect(validateAiFormLine(sugarLine('0.001', TAN))).toEqual({
      quantity: 'Đơn vị Tấn chỉ nhận tối đa 2 chữ số thập phân.',
    })
  })

  it('accepts a thousand typed with a grouping dot once normalized', () => {
    expect(validateAiFormLine(pinLine(normalizeAiQuantityText('1.000')))).toEqual({})
  })
})

describe('base quantity and availability', () => {
  it('converts the entered unit to the base unit with the product factor', () => {
    expect(getAiFormLineBaseQuantity(pinLine('2', HOP))).toBe(16)
    expect(getAiFormLineBaseQuantity(sugarLine('1250', GRAM))).toBeCloseTo(1.25)
  })

  it('flags a line above the available base quantity', () => {
    expect(exceedsAiFormLineAvailable(pinLine('33', HOP))).toBe(false)
    expect(exceedsAiFormLineAvailable(pinLine('34', HOP))).toBe(true)
  })

  it('spells out the shortage with what was asked, what is available and the most allowed', () => {
    expect(describeAiFormLineShortage(pinLine('300'))).toBe(
      'Vượt tồn khả dụng: cần 300 Cái, khả dụng 267 Cái, thiếu 33 Cái. Hãy giảm số lượng (tối đa 267 Cái).'
    )
    expect(describeAiFormLineShortage(pinLine('34', HOP))).toBe(
      'Vượt tồn khả dụng: cần 34 Hộp = 272 Cái, khả dụng 267 Cái, thiếu 5 Cái. ' +
        'Hãy giảm số lượng (tối đa 33 Hộp hoặc 267 Cái).'
    )
  })

  it('says nothing about a line within stock', () => {
    expect(describeAiFormLineShortage(pinLine('267'))).toBeNull()
    expect(describeAiFormLineShortage(pinLine('33', HOP))).toBeNull()
  })

  it('does not flag a line equal to the available quantity because of float error', () => {
    const line = sugarLine('3', GRAM)
    const tenth = {
      ...line,
      product: {
        ...line.product!,
        availableQuantity: 0.3,
        units: [{ unitId: GRAM, unitName: 'Lạng', conversionFactor: 0.1, quantityPrecision: 0 }],
      },
    }
    expect(exceedsAiFormLineAvailable(tenth)).toBe(false)
  })
})

describe('toAiFormSubmitLines', () => {
  it('sends the plain number and the chosen unit, falling back to the base unit', () => {
    expect(toAiFormSubmitLines([pinLine('2', HOP), { ...pinLine('3'), unitId: '' }])).toEqual([
      { productId: '66666666-6666-4666-8666-666666666666', quantity: 2, unitId: HOP },
      { productId: '66666666-6666-4666-8666-666666666666', quantity: 3, unitId: CAI },
    ])
  })

  it('skips rows without a product', () => {
    expect(toAiFormSubmitLines([{ ...pinLine('2'), product: null }])).toEqual([])
  })
})

import { isApiErrorResponse } from '@/lib/api-error'

export function isOpeningStockRejected(error: unknown) {
  if (!isApiErrorResponse(error)) return false
  if ([400, 401, 403, 404, 422, 429].includes(error.statusCode)) return true
  return (
    error.statusCode === 409 &&
    (error.errors?.errorCode ?? []).some((code) =>
      [
        'OPENING_STOCK_SCOPE_ALREADY_USED',
        'OPENING_STOCK_EXISTING_BALANCE_WITHOUT_LEDGER',
        'OPENING_STOCK_LOT_CHANGED',
        'OPENING_STOCK_CODE_DUPLICATE',
      ].includes(code)
    )
  )
}

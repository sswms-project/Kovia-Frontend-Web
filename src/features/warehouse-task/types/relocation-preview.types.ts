export interface RelocationPreviewRequest {
  readonly warehouseId: string
  readonly lines: readonly {
    readonly key: string
    readonly sourceInventoryStockId: string
    readonly quantity: number
    readonly destinationSlotId: string | null
  }[]
}

export interface RelocationDestinationSuggestion {
  readonly key: string
  readonly slotId: string | null
  readonly path: string | null
  readonly reason: string
}

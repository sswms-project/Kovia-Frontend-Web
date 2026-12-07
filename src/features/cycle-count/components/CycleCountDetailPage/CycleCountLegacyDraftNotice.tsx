import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { CycleCountItem } from '../../types/cycle-count.types'

export function CycleCountLegacyDraftNotice({
  legacy,
  error,
  items,
  onImport,
}: {
  readonly legacy: {
    quantities: Record<string, string>
    damaged: Record<string, string>
    notes: Record<string, string>
    damage: Record<string, unknown>
  } | null
  readonly error: string | null
  readonly items: readonly CycleCountItem[]
  readonly onImport: () => Promise<void>
}) {
  if (!legacy && !error) return null
  const ids = new Set(legacy ? Object.values(legacy).flatMap((field) => Object.keys(field)) : [])
  const unknown = [...ids].some((id) => !items.some((item) => item.id === id))
  return (
    <Alert>
      <AlertTitle>Bản lưu kiểm kê từ phiên bản cũ</AlertTitle>
      <AlertDescription>
        {error ??
          'Bản cũ chưa ghi phiên bản phiếu. Đối chiếu các dòng dưới đây với phiếu hiện tại trước khi chuyển; ảnh cần đính kèm lại.'}
        {legacy && (
          <>
            <div className="max-h-64 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sản phẩm</TableHead>
                    <TableHead>Số đếm cũ</TableHead>
                    <TableHead>Hỏng</TableHead>
                    <TableHead>Ghi chú</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...ids].map((id) => (
                    <TableRow key={id}>
                      <TableCell>
                        {items.find((item) => item.id === id)?.productName ??
                          'Dòng không còn trong phiếu'}
                      </TableCell>
                      <TableCell>{legacy.quantities[id] ?? '—'}</TableCell>
                      <TableCell>{legacy.damaged[id] ?? '—'}</TableCell>
                      <TableCell>{legacy.notes[id] ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {unknown && (
              <p>
                Chưa thể chuyển: bản cũ chứa dòng không còn thuộc phiếu. Bản gốc vẫn được giữ
                nguyên.
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={unknown}
              onClick={() => {
                void onImport()
              }}
            >
              Đã đối chiếu, chuyển bản lưu cũ
            </Button>
          </>
        )}
      </AlertDescription>
    </Alert>
  )
}

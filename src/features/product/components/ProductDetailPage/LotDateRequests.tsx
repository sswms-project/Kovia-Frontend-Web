'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatApiError, getApiErrorMessage } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import {
  useDecideLotDateRequestMutation,
  useLotDateRequestsQuery,
  useProductLotImpactQuery,
  useSubmitLotDateRequestMutation,
  useWithdrawLotDateRequestMutation,
} from '../../hooks/use-products'
import type { LotDateRequestFormValues } from '../../schemas/product.schema'
import { productService } from '../../services/product.service'
import type { DecideLotDateRequest, ProductLot } from '../../types/product.types'
import { LotDateRequestCard } from './LotDateRequestCard'
import { LotDateRequestDialog } from './LotDateRequestDialog'

interface LotDateRequestsProps {
  readonly productId: string
  readonly declareLot: ProductLot | null
  readonly onCloseDeclare: () => void
}

function report(error: unknown, fallback: string) {
  logger.error(formatApiError(error))
  toast.error(getApiErrorMessage(error, fallback))
}

export function LotDateRequests({ productId, declareLot, onCloseDeclare }: LotDateRequestsProps) {
  const requestsQuery = useLotDateRequestsQuery(productId)
  const stockQuery = useProductLotImpactQuery(productId, declareLot?.id ?? null)
  const submitMutation = useSubmitLotDateRequestMutation(productId)
  const decideMutation = useDecideLotDateRequestMutation(productId)
  const withdrawMutation = useWithdrawLotDateRequestMutation(productId)
  const [isUploading, setIsUploading] = useState(false)
  const stockError = declareLot && stockQuery.isError ? stockQuery.error : null
  const hasNoStock = Boolean(declareLot) && stockQuery.data?.warehouses.length === 0

  // Hộp thoại cần danh sách kho; nếu không mở được thì phải nói lý do thay vì im lặng.
  useEffect(() => {
    if (stockError) report(stockError, 'Không thể tải tồn kho của lô.')
    else if (hasNoStock)
      toast.error('Lô không còn hàng ở kho nào bạn được xem nên không khai được.')
    else return
    onCloseDeclare()
  }, [stockError, hasNoStock, onCloseDeclare])

  async function withdraw(requestId: string) {
    try {
      await withdrawMutation.mutateAsync(requestId)
      toast.success('Đã rút tờ khai.')
    } catch (error) {
      report(error, 'Không thể rút tờ khai.')
    }
  }

  async function submit(lot: ProductLot, values: LotDateRequestFormValues) {
    setIsUploading(true)
    try {
      const evidenceIds: string[] = []
      for (const file of Array.from(values.files ?? [])) {
        const response = await productService.uploadLotDateEvidence(values.warehouseId, file)
        evidenceIds.push(response.data.id)
      }
      await submitMutation.mutateAsync({
        lotId: lot.id,
        request: {
          warehouseId: values.warehouseId,
          manufacturedDate: values.manufacturedDate || null,
          expiryDate: values.expiryDate || null,
          reason: values.reason,
          evidenceIds,
          accuracyConfirmed: values.accuracyConfirmed,
        },
      })
      toast.success('Đã gửi tờ khai, chờ duyệt.')
      return true
    } catch (error) {
      report(error, 'Không thể gửi tờ khai.')
      return false
    } finally {
      setIsUploading(false)
    }
  }

  async function decide(requestId: string, request: DecideLotDateRequest) {
    try {
      await decideMutation.mutateAsync({ requestId, request })
      toast.success(request.approve ? 'Đã duyệt và đổi ngày của lô.' : 'Đã từ chối tờ khai.')
    } catch (error) {
      report(error, 'Không thể xử lý tờ khai.')
    }
  }

  async function download(requestId: string, evidenceId: string, fileName: string) {
    try {
      await productService.downloadLotDateEvidence(productId, requestId, evidenceId, fileName)
    } catch (error) {
      report(error, 'Không thể tải bằng chứng.')
    }
  }

  const requests = requestsQuery.data ?? []

  return (
    <>
      {requestsQuery.isError ? (
        <p role="alert" className="text-destructive mt-4 text-sm">
          Không thể tải danh sách tờ khai sửa hạn.
        </p>
      ) : null}
      {requests.length > 0 ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Tờ khai sửa hạn</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {requests.map((request) => (
                <LotDateRequestCard
                  key={request.id}
                  request={request}
                  isDeciding={decideMutation.isPending || withdrawMutation.isPending}
                  onWithdraw={() => void withdraw(request.id)}
                  onDecide={(decision) => void decide(request.id, decision)}
                  onDownload={(evidenceId, fileName) =>
                    void download(request.id, evidenceId, fileName)
                  }
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {declareLot && stockQuery.isLoading ? (
        <p role="status" className="text-muted-foreground mt-4 text-sm">
          Đang tải kho đang giữ lô {declareLot.lotNumber}…
        </p>
      ) : null}
      {declareLot && stockQuery.data && stockQuery.data.warehouses.length > 0 ? (
        <LotDateRequestDialog
          lot={declareLot}
          warehouses={stockQuery.data.warehouses}
          isSaving={isUploading || submitMutation.isPending}
          onClose={onCloseDeclare}
          onSubmit={(values) => submit(declareLot, values)}
        />
      ) : null}
    </>
  )
}

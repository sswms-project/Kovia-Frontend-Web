'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { inventoryService } from '@/features/inventory/services/inventory.service'
import { formatApiError, getApiErrorMessage } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import {
  useDecideLotDateRequestMutation,
  useLotDateRequestsQuery,
  useProductLotImpactQuery,
  useSubmitLotDateRequestMutation,
} from '../../hooks/use-products'
import type { LotDateRequestFormValues } from '../../schemas/product.schema'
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
  const [isUploading, setIsUploading] = useState(false)

  async function submit(lot: ProductLot, values: LotDateRequestFormValues) {
    setIsUploading(true)
    try {
      const evidenceIds: string[] = []
      for (const file of Array.from(values.files ?? [])) {
        const response = await inventoryService.uploadEvidence(values.warehouseId, file)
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

  async function download(evidenceId: string, fileName: string) {
    try {
      await inventoryService.downloadEvidence(evidenceId, fileName)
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
                  isDeciding={decideMutation.isPending}
                  onDecide={(decision) => void decide(request.id, decision)}
                  onDownload={(evidenceId, fileName) => void download(evidenceId, fileName)}
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {declareLot && stockQuery.data ? (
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

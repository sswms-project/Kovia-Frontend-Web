import { useEffect, useState } from 'react'
import { z } from 'zod'
import { useAuthStore } from '@/stores/auth.store'
import { axiosClient } from '@/lib/axios'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { productService } from '@/features/product/services/product.service'
import { logger } from '@/lib/logger'
import { formatApiError, isApiErrorResponse, logApiError } from '@/lib/api-error'
import { queryKeys } from '@/lib/query-keys'
import type { ApiErrorResponse, ApiResponse } from '@/types/api'
import { inboundRequestService } from '../services/inbound-request.service'
import type {
  AllowedActionsResponse,
  LookupListResponse,
  LookupQuery,
  InboundRequestListResponse,
  ProductOption,
  InboundProductAvailability,
  InboundProductAvailabilityQuery,
  InboundRequestDetail,
  InboundRequestListQuery,
  SaveInboundRequestRequest,
  SupplierEmailDispatch,
  SupplierInboundResponsePreview,
  SupplierInboundResponseRequest,
  SupplierOption,
} from '../types/inbound-request.types'

interface UpdateInboundRequestVariables {
  inboundRequestId: string
  request: SaveInboundRequestRequest
}

interface RejectInboundRequestVariables {
  inboundRequestId: string
  reason: string
  expectedVersion: string
  selfApprovalAcknowledged: boolean
}

interface ApproveInboundRequestVariables {
  inboundRequestId: string
  expectedVersion: string
  selfApprovalAcknowledged: boolean
}

interface ReconcileInboundRequestVariables {
  inboundRequestId: string
  action: 'cancel' | 'closeRemaining' | 'withdraw'
  reason: string
  expectedVersion: string
}

export function useInboundRequestsQuery(
  params: InboundRequestListQuery,
  enabled = true,
  scopeKey?: string
) {
  return useQuery<InboundRequestListResponse, ApiErrorResponse>({
    queryKey: scopeKey
      ? [...queryKeys.inboundRequests.list(params), scopeKey]
      : queryKeys.inboundRequests.list(params),
    queryFn: ({ signal }) =>
      inboundRequestService.getInboundRequests(params, signal).then((response) => response.data),
    enabled,
    placeholderData: scopeKey ? undefined : (previousData) => previousData,
  })
}

export function useNextInboundRequestCodeQuery(enabled: boolean, sessionKey?: string) {
  return useQuery({
    queryKey: [...queryKeys.inboundRequests.nextCode, sessionKey ?? null],
    queryFn: () => inboundRequestService.getNextCode().then((response) => response.data),
    enabled,
    staleTime: 0,
  })
}

export function useUpdateInboundRequestCodeMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation({
    mutationFn: ({
      id,
      request,
    }: {
      id: string
      request: { inboundRequestCode: string; reason: string; expectedVersion: string }
    }) => inboundRequestService.updateCode(id, request),
    onSuccess: (_, variables) => invalidate(variables.id),
    onError: (error) => {
      if (isApiErrorResponse(error) && error.statusCode >= 400 && error.statusCode < 500)
        logger.warn(formatApiError(error))
      else logger.error(formatApiError(error))
    },
  })
}

export function useInboundRequestQuery(inboundRequestId: string) {
  return useQuery<InboundRequestDetail, ApiErrorResponse>({
    queryKey: queryKeys.inboundRequests.detail(inboundRequestId),
    queryFn: () =>
      inboundRequestService.getInboundRequest(inboundRequestId).then((response) => response.data),
    enabled: Boolean(inboundRequestId),
  })
}

export function useInboundRequestAllowedActionsQuery(inboundRequestId: string) {
  return useQuery<AllowedActionsResponse, ApiErrorResponse>({
    queryKey: queryKeys.inboundRequests.allowedActions(inboundRequestId),
    queryFn: () =>
      inboundRequestService.getAllowedActions(inboundRequestId).then((response) => response.data),
    enabled: Boolean(inboundRequestId),
  })
}

export function useProductOptionsQuery(params: LookupQuery) {
  return useQuery<LookupListResponse<ProductOption>, ApiErrorResponse>({
    queryKey: queryKeys.inboundRequests.products(params),
    queryFn: () => inboundRequestService.getProducts(params).then((response) => response.data),
    placeholderData: (previousData) => previousData,
  })
}

export function useInboundProductAvailabilityQuery(
  params: InboundProductAvailabilityQuery,
  enabled: boolean
) {
  return useQuery<InboundProductAvailability[], ApiErrorResponse>({
    queryKey: queryKeys.inboundRequests.productAvailability(params.warehouseId, params.productIds),
    queryFn: () =>
      inboundRequestService
        .getProductAvailability(params.warehouseId, params.productIds)
        .then((response) => response.data),
    enabled: enabled && Boolean(params.warehouseId) && params.productIds.length > 0,
    retry: false,
  })
}

export function useSupplierOptionsQuery(params: LookupQuery, enabled = true) {
  return useQuery<LookupListResponse<SupplierOption>, ApiErrorResponse>({
    queryKey: queryKeys.suppliers.list(params),
    queryFn: () => inboundRequestService.getSuppliers(params).then((response) => response.data),
    placeholderData: (previousData) => previousData,
    enabled,
  })
}

export function useInboundRequestProductDetails(productIds: readonly string[]) {
  return useQueries({
    queries: productIds.map((id) => ({
      queryKey: queryKeys.products.detail(id),
      queryFn: () => productService.getProductById(id).then((response) => response.data),
    })),
  })
}

export function useInboundRequestUnitConversions(productIds: readonly string[]) {
  return useQueries({
    queries: productIds.map((id) => ({
      queryKey: queryKeys.products.unitConversions(id),
      queryFn: () => productService.getUnitConversions(id).then((response) => response.data),
    })),
  })
}

function useInvalidateInboundRequests() {
  const queryClient = useQueryClient()
  return async (inboundRequestId?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.inboundRequests.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts.all }),
      ...(inboundRequestId
        ? [
            queryClient.invalidateQueries({
              queryKey: queryKeys.inboundRequests.detail(inboundRequestId),
            }),
          ]
        : []),
    ])
  }
}

export function useCreateInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<
    ApiResponse<string>,
    ApiErrorResponse,
    Parameters<typeof inboundRequestService.createInboundRequest>[0]
  >({
    mutationFn: inboundRequestService.createInboundRequest,
    onSuccess: () => invalidate(),
    onError: (error) => logger.error(error),
  })
}

export function useDuplicateInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<string>, ApiErrorResponse, string>({
    mutationFn: inboundRequestService.duplicateInboundRequest,
    onSuccess: (_, inboundRequestId) => invalidate(inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

export function useUpdateInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, UpdateInboundRequestVariables>({
    mutationFn: ({ inboundRequestId, request }) =>
      inboundRequestService.updateInboundRequest(inboundRequestId, request),
    onSuccess: (_, variables) => invalidate(variables.inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

export function useDeleteInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<
    ApiResponse<unknown>,
    ApiErrorResponse,
    { id: string; expectedVersion: string }
  >({
    mutationFn: ({ id, expectedVersion }) =>
      inboundRequestService.deleteInboundRequest(id, expectedVersion),
    onSuccess: (_, variables) => invalidate(variables.id),
    onError: (error) => logger.error(error),
  })
}

export function useDeleteInboundRequestsMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<
    ApiResponse<unknown>,
    ApiErrorResponse,
    { ids: readonly string[]; expectedVersions: Readonly<Record<string, string>> }
  >({
    mutationFn: ({ ids, expectedVersions }) =>
      inboundRequestService.deleteInboundRequests(ids, expectedVersions),
    onSuccess: () => invalidate(),
    onError: (error) => logger.error(error),
  })
}

export function useSubmitInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, string>({
    mutationFn: inboundRequestService.submitInboundRequest,
    onSuccess: (_, inboundRequestId) => invalidate(inboundRequestId),
    onError: logApiError,
  })
}

export function useSubmitInboundRequestsMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, readonly string[]>({
    mutationFn: inboundRequestService.submitInboundRequests,
    onSuccess: () => invalidate(),
    onError: (error) => logger.error(error),
  })
}

export function useApproveInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, ApproveInboundRequestVariables>({
    mutationFn: ({ inboundRequestId, ...request }) =>
      inboundRequestService.approveInboundRequest(inboundRequestId, request),
    onSuccess: (_, variables) => invalidate(variables.inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

export function useApproveInboundRequestsMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, readonly string[]>({
    mutationFn: inboundRequestService.approveInboundRequests,
    onSuccess: () => invalidate(),
    onError: (error) => logger.error(error),
  })
}

export function useApproveAndSendInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<
    ApiResponse<SupplierEmailDispatch>,
    ApiErrorResponse,
    ApproveInboundRequestVariables
  >({
    mutationFn: ({ inboundRequestId, ...request }) =>
      inboundRequestService.approveAndSendInboundRequest(inboundRequestId, request),
    onSuccess: (_, variables) => invalidate(variables.inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

export function useSendInboundRequestToSupplierMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<SupplierEmailDispatch>, ApiErrorResponse, string>({
    mutationFn: inboundRequestService.sendInboundRequestToSupplier,
    onSuccess: (_, inboundRequestId) => invalidate(inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

interface AcceptSupplierProposedDateVariables {
  inboundRequestId: string
  expectedVersion: string
}

export function useAcceptSupplierProposedDateMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, AcceptSupplierProposedDateVariables>({
    mutationFn: ({ inboundRequestId, expectedVersion }) =>
      inboundRequestService.acceptSupplierProposedDate(inboundRequestId, {
        expectedVersion,
        selfApprovalAcknowledged: false,
      }),
    onSuccess: (_, { inboundRequestId }) => invalidate(inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

export function useSupplierResponsePreviewQuery(token: string) {
  return useQuery<SupplierInboundResponsePreview, ApiErrorResponse>({
    queryKey: queryKeys.inboundRequests.supplierResponse(token),
    queryFn: () =>
      inboundRequestService.getSupplierResponsePreview(token).then((response) => response.data),
    enabled: Boolean(token),
    retry: false,
  })
}

interface RespondAsSupplierVariables {
  token: string
  request: SupplierInboundResponseRequest
}

export function useRespondAsSupplierMutation() {
  const queryClient = useQueryClient()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, RespondAsSupplierVariables>({
    mutationFn: ({ token, request }) => inboundRequestService.respondAsSupplier(token, request),
    onSettled: (_, __, { token }) =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.inboundRequests.supplierResponse(token),
      }),
    onError: (error) => logger.error(error),
  })
}

export function useRejectInboundRequestMutation() {
  const invalidate = useInvalidateInboundRequests()
  return useMutation<ApiResponse<unknown>, ApiErrorResponse, RejectInboundRequestVariables>({
    mutationFn: ({ inboundRequestId, reason, expectedVersion, selfApprovalAcknowledged }) =>
      inboundRequestService.rejectInboundRequest(inboundRequestId, reason, {
        expectedVersion,
        selfApprovalAcknowledged,
      }),
    onSuccess: (_, variables) => invalidate(variables.inboundRequestId),
    onError: (error) => logger.error(error),
  })
}

const pendingCloseSchema = z.object({
  inboundRequestId: z.string(),
  reason: z.string(),
  expectedVersion: z.string(),
  commandId: z.uuid(),
})

export function useReconcileInboundRequestMutation(requestId?: string) {
  const invalidate = useInvalidateInboundRequests()
  const identity = useAuthStore((state) => state.user)
  const recoveryKey =
    requestId && identity
      ? JSON.stringify([
          'inbound-close',
          axiosClient.defaults.baseURL,
          identity.tenantId,
          identity.id,
          identity.loginSessionId,
          requestId,
        ])
      : null
  const [recovery, setRecovery] = useState<{
    key: string
    command: z.infer<typeof pendingCloseSchema> | null
    error?: string
  } | null>(null)
  useEffect(() => {
    let active = true
    if (recoveryKey)
      void Promise.resolve().then(() => {
        try {
          const stored = sessionStorage.getItem(recoveryKey)
          const command = stored ? pendingCloseSchema.parse(JSON.parse(stored)) : null
          if (active) setRecovery({ key: recoveryKey, command })
        } catch {
          if (active)
            setRecovery({
              key: recoveryKey,
              command: null,
              error:
                'Không đọc được lệnh đóng đang lưu. Giữ màn mở và đối chiếu lịch sử trước khi thao tác.',
            })
        }
      })
    return () => {
      active = false
    }
  }, [recoveryKey])
  const mutation = useMutation<
    ApiResponse<unknown>,
    ApiErrorResponse,
    ReconcileInboundRequestVariables
  >({
    mutationFn: async ({ inboundRequestId, action, reason, expectedVersion }) => {
      if (action === 'closeRemaining') {
        const user = useAuthStore.getState().user
        if (!user) throw new Error('Vui lòng đăng nhập lại trước khi đóng yêu cầu.')
        const key = JSON.stringify([
          'inbound-close',
          axiosClient.defaults.baseURL,
          user.tenantId,
          user.id,
          user.loginSessionId,
          inboundRequestId,
        ])
        const stored = sessionStorage.getItem(key)
        const previous = stored ? pendingCloseSchema.parse(JSON.parse(stored)) : null
        if (
          previous &&
          (previous.inboundRequestId !== inboundRequestId ||
            previous.reason !== reason ||
            previous.expectedVersion !== expectedVersion)
        )
          throw new Error(
            'Lần đóng trước chưa rõ kết quả. Đối chiếu yêu cầu và lịch sử trước khi thay đổi nội dung.'
          )
        const pending = previous ?? {
          inboundRequestId,
          reason,
          expectedVersion,
          commandId: crypto.randomUUID(),
        }
        sessionStorage.setItem(key, JSON.stringify(pending))
        setRecovery({ key, command: pending })
        const cleanup = () => {
          try {
            sessionStorage.removeItem(key)
            setRecovery({ key, command: null })
          } catch (error) {
            logger.error(error)
          }
        }
        try {
          const result = await inboundRequestService.closeRemainingInboundQuantity(
            inboundRequestId,
            {
              reason: pending.reason,
              expectedVersion: pending.expectedVersion,
              commandId: pending.commandId,
            }
          )
          cleanup()
          return result
        } catch (error) {
          if (
            isApiErrorResponse(error) &&
            [400, 401, 403, 404, 409, 422, 429].includes(error.statusCode)
          )
            cleanup()
          throw error
        }
      }
      const request = { reason, expectedVersion, commandId: crypto.randomUUID() }
      if (action === 'withdraw')
        return inboundRequestService.withdrawInboundRequest(inboundRequestId, request)
      return action === 'cancel'
        ? inboundRequestService.cancelInboundRequest(inboundRequestId, request)
        : inboundRequestService.closeRemainingInboundQuantity(inboundRequestId, request)
    },
    onSuccess: (_, variables) => invalidate(variables.inboundRequestId),
    onError: logApiError,
  })
  const currentRecovery = recovery?.key === recoveryKey ? recovery : null
  return {
    ...mutation,
    pendingClose: currentRecovery?.command,
    recoveryError: currentRecovery?.error,
    retryPendingClose: async () => {
      const command = currentRecovery?.command
      if (!command || !identity || requestId !== command.inboundRequestId)
        throw new Error('Chưa có lệnh đóng hợp lệ để đối soát.')
      return mutation.mutateAsync({ ...command, action: 'closeRemaining' })
    },
  }
}

'use client'

import { useEffect } from 'react'
import { useQueryClient, type QueryFilters } from '@tanstack/react-query'
import { z } from 'zod'
import { queryKeys } from '@/lib/query-keys'
import { useNotificationHub } from '@/features/platform-services/providers/notification-hub-context'

const changedSchema = z.object({ warehouseId: z.string().uuid() })

/** Only mounted read views subscribe; edit forms do not opt in to background refresh. */
export function useStockIssueRealtime(
  id: string | null,
  enabled = true,
  warehouseId?: string | null
) {
  const client = useQueryClient()
  const { connection, session } = useNotificationHub()
  useEffect(() => {
    if (!enabled) return
    let disposed = false
    let refreshing = false
    let pending = false
    const refresh = async () => {
      if (document.hidden || disposed) return
      pending = true
      if (refreshing) return
      refreshing = true
      const filters: QueryFilters[] = id
        ? [
            { queryKey: queryKeys.stockIssueRequests.detail(id) },
            { queryKey: [...queryKeys.stockIssueRequests.all, 'editing-actions', id] },
          ]
        : [
            { queryKey: [...queryKeys.stockIssueRequests.all, 'list'] },
            { queryKey: [...queryKeys.stockIssueRequests.all, 'detail'], type: 'active' },
          ]
      try {
        // Replace a pre-event snapshot once; later hints queue a trailing read, not another cancellation.
        await Promise.all(filters.map((filter) => client.cancelQueries(filter)))
        while (pending && !disposed && !document.hidden) {
          pending = false
          await Promise.all(
            filters.map((filter) => client.invalidateQueries(filter, { cancelRefetch: false }))
          )
        }
      } finally {
        refreshing = false
      }
    }
    const changed = (payload: unknown) => {
      const parsed = changedSchema.safeParse(payload)
      if (parsed.success && (!warehouseId || parsed.data.warehouseId === warehouseId))
        void refresh()
    }
    connection?.on('StockIssueChanged', changed)
    // Covers the initial connection gap, reconnect and a lost/best-effort publication.
    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 30_000)
    const visible = () => {
      void refresh()
    }
    window.addEventListener('focus', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      disposed = true
      connection?.off('StockIssueChanged', changed)
      window.clearInterval(timer)
      window.removeEventListener('focus', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [client, connection, enabled, id, session, warehouseId])
}

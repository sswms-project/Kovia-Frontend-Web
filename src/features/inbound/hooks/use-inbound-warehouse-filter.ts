'use client'

import { useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { Route } from 'next'
import type { UseQueryResult } from '@tanstack/react-query'
import type { UserProfileResponse } from '@/features/auth/types/auth.types'
import type { ApiErrorResponse } from '@/types/api'
import { resolveInboundWarehouseFilter } from '../utils/inbound-warehouse-filter'

export function useInboundWarehouseFilter(
  profile: UseQueryResult<UserProfileResponse, ApiErrorResponse>
) {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedId = searchParams.get('warehouseId') ?? ''
  const scope = resolveInboundWarehouseFilter(profile.data, requestedId)
  const { refetch } = profile

  useEffect(() => {
    // Revalidate assignments here without changing the shared profile hook's cache policy.
    const refresh = () => {
      void refetch()
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refetch])

  const isLoading = profile.isPending || profile.isFetching
  const isError = profile.isError || (!isLoading && !scope.hasScope)
  const ready = !isLoading && !isError && !scope.invalid && !scope.empty

  function onChange(warehouseId: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (warehouseId) params.set('warehouseId', warehouseId)
    else params.delete('warehouseId')
    const query = params.toString()
    router.push(`${pathname}${query ? `?${query}` : ''}` as Route, { scroll: false })
  }

  return {
    ...scope,
    ready,
    isLoading,
    isError,
    error: profile.error,
    onChange,
    onRetry: () => {
      void refetch()
    },
  }
}

export type InboundWarehouseFilterState = ReturnType<typeof useInboundWarehouseFilter>

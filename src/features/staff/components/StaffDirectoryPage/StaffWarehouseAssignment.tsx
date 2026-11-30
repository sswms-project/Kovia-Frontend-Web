'use client'

import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { USER_ROLES } from '@/config/roles'
import { getApiErrorMessage } from '@/lib/api-error'
import type {
  useStaffWarehouseAssignmentsQuery,
  useUpdateStaffWarehousesMutation,
} from '../../hooks/use-manager-assignment'
import {
  createStaffWarehouseFormSchema,
  type UpdateStaffWarehousesRequest,
} from '../../schemas/update-staff-warehouses.schema'
import type { StaffWarehouseAssignments } from '../../types/manager-assignment.types'
import type { StaffResponse } from '../../types/staff.types'
import { StaffWarehouseAssignmentDialog } from './StaffWarehouseAssignmentDialog'

interface StaffWarehouseAssignmentProps {
  readonly person: StaffResponse
  readonly onClose: () => void
  readonly query: ReturnType<typeof useStaffWarehouseAssignmentsQuery>
  readonly mutation: ReturnType<typeof useUpdateStaffWarehousesMutation>
}

function assignmentVersion(data: StaffWarehouseAssignments) {
  return JSON.stringify({
    assigned: [...data.assignedWarehouseIds].sort(),
    warehouses: data.warehouses
      .map(({ id, status, managerId, managerAssignments, hasManagerConflict }) => ({
        id,
        status,
        managerId,
        hasManagerConflict,
        managerAssignments: [...(managerAssignments ?? [])].sort((a, b) =>
          a.userId.localeCompare(b.userId)
        ),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  })
}

export function StaffWarehouseAssignment({
  person,
  onClose,
  query,
  mutation,
}: StaffWarehouseAssignmentProps) {
  const [snapshot, setSnapshot] = useState<StaffWarehouseAssignments | null>(null)
  const [role, setRole] = useState(
    person.role === USER_ROLES.WarehouseManager
      ? USER_ROLES.WarehouseManager
      : USER_ROLES.WarehouseStaff
  )
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [refreshing, setRefreshing] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const warehouses = snapshot?.warehouses ?? query.data?.warehouses ?? []
  const isManager = role === USER_ROLES.WarehouseManager
  const form = useForm<UpdateStaffWarehousesRequest>({
    resolver: zodResolver(
      createStaffWarehouseFormSchema(
        isManager,
        warehouses
          .filter((warehouse) => warehouse.status === 'Active')
          .map((warehouse) => warehouse.id)
      )
    ),
    mode: 'onChange',
    defaultValues: { role, warehouseIds: [], expectedWarehouseIds: [], replacements: [] },
  })
  const values = useWatch({ control: form.control })
  const selectedIds = snapshot
    ? (values.warehouseIds ?? [])
    : (query.data?.assignedWarehouseIds ?? [])
  const initialIds = snapshot?.assignedWarehouseIds ?? query.data?.assignedWarehouseIds ?? []
  const replacements = isManager
    ? warehouses.filter(
        (warehouse) =>
          selectedIds.includes(warehouse.id) &&
          (role !== person.role || !initialIds.includes(warehouse.id)) &&
          warehouse.managerId &&
          warehouse.managerId !== person.id
      )
    : []
  const confirmed =
    replacements.length > 0 &&
    replacements.every((warehouse) =>
      values.replacements?.some(
        (item) => item.warehouseId === warehouse.id && item.managerId === warehouse.managerId
      )
    )
  const stale = Boolean(
    snapshot && query.data && assignmentVersion(snapshot) !== assignmentVersion(query.data)
  )
  const changed =
    selectedIds.length !== initialIds.length || selectedIds.some((id) => !initialIds.includes(id))
  const roleChanged = role !== person.role
  const visible = warehouses.filter((warehouse) =>
    (warehouse.warehouseName + ' ' + warehouse.warehouseCode)
      .toLocaleLowerCase('vi')
      .includes(search.trim().toLocaleLowerCase('vi'))
  )
  const canSave =
    Boolean(snapshot) &&
    !stale &&
    !refreshing &&
    !query.isError &&
    !query.isFetching &&
    (changed || roleChanged) &&
    (!isManager ||
      !warehouses.some(
        (w) =>
          w.hasManagerConflict &&
          selectedIds.includes(w.id) &&
          (roleChanged || !initialIds.includes(w.id))
      )) &&
    form.formState.isValid &&
    (replacements.length === 0 || confirmed) &&
    mutation.error?.statusCode !== 409

  async function save(request: UpdateStaffWarehousesRequest) {
    if (!canSave || mutation.isPending) return
    try {
      await mutation.mutateAsync({ ...request, role })
      toast.success('Đã cập nhật vai trò và phân công kho.')
      onClose()
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Không thể cập nhật phân công.'))
    }
  }

  async function refresh() {
    setRefreshing(true)
    try {
      const result = await query.refetch()
      if (result.isError || !result.data) return
      mutation.reset()
      setSnapshot(null)
      form.reset({ role, warehouseIds: [], expectedWarehouseIds: [], replacements: [] })
      setPage(1)
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <>
      <StaffWarehouseAssignmentDialog
        form={form}
        person={person}
        role={role}
        onRoleChange={(nextRole) => {
          setRole(nextRole)
          form.setValue('role', nextRole, { shouldDirty: true, shouldValidate: true })
          if (!snapshot && query.data) {
            setSnapshot(structuredClone(query.data))
            form.setValue('warehouseIds', [...query.data.assignedWarehouseIds], {
              shouldValidate: true,
            })
            form.setValue('expectedWarehouseIds', [...query.data.assignedWarehouseIds])
          }
        }}
        warehouses={visible.slice((page - 1) * 20, page * 20)}
        selectedIds={selectedIds}
        initialIds={initialIds}
        replacements={replacements}
        confirmed={confirmed && !stale}
        search={search}
        page={page}
        totalCount={visible.length}
        isLoading={query.isFetching || refreshing}
        isError={query.isError}
        isStale={stale}
        isPending={mutation.isPending}
        canSave={canSave}
        errorMessage={
          stale
            ? 'Phân công kho đã thay đổi. Tải lại dữ liệu và xác nhận lại trước khi lưu.'
            : mutation.error
              ? getApiErrorMessage(mutation.error)
              : query.error
                ? getApiErrorMessage(query.error)
                : undefined
        }
        onSearch={(value) => {
          setSearch(value)
          setPage(1)
        }}
        onPage={setPage}
        onConfirm={(checked) => {
          if (stale || mutation.isPending || refreshing) return
          form.setValue(
            'replacements',
            checked
              ? replacements.flatMap((warehouse) =>
                  warehouse.managerId
                    ? [{ warehouseId: warehouse.id, managerId: warehouse.managerId }]
                    : []
                )
              : [],
            { shouldValidate: true }
          )
        }}
        onToggle={(id) => {
          if (stale || mutation.isPending || query.isFetching || refreshing || !query.data) return
          if (!snapshot) {
            setSnapshot(structuredClone(query.data))
            form.setValue('expectedWarehouseIds', [...query.data.assignedWarehouseIds])
          }
          form.setValue('replacements', [])
          form.setValue(
            'warehouseIds',
            selectedIds.includes(id)
              ? selectedIds.filter((value) => value !== id)
              : [...selectedIds, id],
            { shouldValidate: true, shouldDirty: true }
          )
        }}
        onRefresh={() => void refresh()}
        onClose={onClose}
        onSave={() => {
          if (initialIds.some((id) => !selectedIds.includes(id))) setConfirmRemoval(true)
          else void form.handleSubmit(save)()
        }}
      />
      <AlertDialog open={confirmRemoval} onOpenChange={setConfirmRemoval}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận thu hồi phân công kho?</AlertDialogTitle>
            <AlertDialogDescription>
              Gỡ {person.fullName} khỏi các kho:{' '}
              {warehouses
                .filter((w) => initialIds.includes(w.id) && !selectedIds.includes(w.id))
                .map((w) => w.warehouseName)
                .join(', ')}
              . Người này sẽ không còn quyền làm việc tại các kho bị gỡ. Các kho khác được giữ
              nguyên.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Quay lại</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmRemoval(false)
                void form.handleSubmit(save)()
              }}
            >
              Xác nhận lưu
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

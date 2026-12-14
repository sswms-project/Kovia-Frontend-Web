import { P } from './permissionCodes'
import { USER_ROLES } from './roles'

export function canUseInventoryQuickSearch(
  user:
    | {
        readonly role: string | null
        readonly tenantId: string | null
        readonly permissions: readonly string[]
      }
    | null
    | undefined
): boolean {
  return Boolean(
    user &&
    user.role &&
    user.role !== USER_ROLES.SystemAdmin &&
    user.tenantId &&
    user.permissions.includes(P.INVENTORY_VIEW)
  )
}

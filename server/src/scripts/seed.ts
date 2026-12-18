import { db, pool } from '../db.ts'
import { CASHIER_PERMISSIONS, PERMISSIONS } from '../permissions.ts'
import { permissions, priceTiers, rolePermissions, roles } from '../schema.ts'

try {
  // Safe to run more than once: existing rows are skipped
  await db.insert(roles).values([{ name: 'owner' }, { name: 'cashier' }]).onConflictDoNothing()
  await db.insert(permissions).values(PERMISSIONS.map((code) => ({ code }))).onConflictDoNothing()

  const allRoles = await db.select().from(roles)
  const allPermissions = await db.select().from(permissions)

  const links = allRoles.flatMap((role) =>
    allPermissions
      .filter(
        (permission) =>
          role.name === 'owner' ||
          (role.name === 'cashier' && CASHIER_PERMISSIONS.some((code) => code === permission.code)),
      )
      .map((permission) => ({ roleId: role.id, permissionId: permission.id })),
  )

  await db.insert(rolePermissions).values(links).onConflictDoNothing()
  await db
  .insert(priceTiers)
  .values([{ name: 'Eceran', isDefault: true }, { name: 'Grosir' }])
  .onConflictDoNothing()
  console.log('Roles, permissions, and price tiers are ready')
} finally {
  await pool.end()
}
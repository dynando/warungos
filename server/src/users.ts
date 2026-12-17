import { asc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { roles, users } from './schema.ts'

export async function userRoutes(app: FastifyInstance) {
  app.get('/api/users', { preHandler: requirePermission('users.manage') }, async () => {
    // Never select password_hash here
    return db
      .select({ username: users.username, role: roles.name, isActive: users.isActive })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .orderBy(asc(users.username))
  })
}
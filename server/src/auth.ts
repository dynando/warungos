import { and, eq, gt } from 'drizzle-orm'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Permission } from './permissions.ts'
import { createHash, randomBytes } from 'node:crypto'
import { db } from './db.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { permissions, rolePermissions, roles, sessions, users } from './schema.ts'
import { clearAttempts, registerAttempt } from './loginLimit.ts'
import { writeAudit } from './audit.ts'

declare module 'fastify' {
  interface FastifyRequest {
    userId: string
  }
}

const COOKIE = 'warungos_session'
const SESSION_SECONDS = 12 * 60 * 60

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

// Used when the username does not exist, so both failures take equally long
const dummyHash = await hashPassword('dummy-password')

const loginSchema = {
  body: {
    type: 'object',
    required: ['username', 'password'],
    properties: {
      username: { type: 'string', maxLength: 50 },
      password: { type: 'string', maxLength: 200 },
    },
  },
}

export async function authRoutes(app: FastifyInstance) {
  app.post<{ Body: { username: string; password: string } }>(
    '/api/auth/login',
    { schema: loginSchema },
    async (request, reply) => {
      const username = request.body.username.trim().toLowerCase()
      if (!registerAttempt(username)) {
        return reply.code(429).send({ message: 'Terlalu banyak percobaan' })
      }
      const [user] = await db.select().from(users).where(eq(users.username, username))
      const valid = await verifyPassword(request.body.password, user?.passwordHash ?? dummyHash)


      if (!user || !user.isActive || !valid) {
        await writeAudit({ action: 'login.failed', entity: 'user', entityId: user?.id, after: { username } })
        return reply.code(401).send({ message: 'Username atau password salah' })
      }

      clearAttempts(username)
      const token = randomBytes(32).toString('base64url')
      await db.insert(sessions).values({
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
      })

      await writeAudit({ userId: user.id, action: 'login.success', entity: 'user', entityId: user.id })
      reply.setCookie(COOKIE, token, {
        path: '/',
        httpOnly: true, // JavaScript in the browser cannot read it
        sameSite: 'strict',
        maxAge: SESSION_SECONDS,
      })
      return { username: user.username }
    },
  )

  app.get('/api/auth/me', async (request, reply) => {
    const user = await findUser(request)
    return user ?? reply.code(401).send({ message: 'Belum login' })
  })

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[COOKIE]
    if (token) {
      const [ended] = await db
        .delete(sessions)
        .where(eq(sessions.tokenHash, hashToken(token)))
        .returning({ userId: sessions.userId })
      if (ended) {
        await writeAudit({ userId: ended.userId, action: 'logout', entity: 'user', entityId: ended.userId })
      }
    }
    reply.clearCookie(COOKIE, { path: '/' })
    return { status: 'ok' }
  })
}

// Returns the logged-in user with their permissions, or null
async function findUser(request: FastifyRequest) {
    const token = request.cookies[COOKIE]
    if (!token) return null
  
    const [user] = await db
      .select({ username: users.username, role: roles.name, roleId: roles.id, id: users.id })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          gt(sessions.expiresAt, new Date()),
          eq(users.isActive, true),
        ),
      )
    if (!user) return null
  
    const granted = await db
      .select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, user.roleId))
  
    return { username: user.username, role: user.role, permissions: granted.map((p) => p.code), id: user.id }
  }
  
  export function requirePermission(code: Permission) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const user = await findUser(request)
      if (!user) return reply.code(401).send({ message: 'Belum login' })
      if (!user.permissions.includes(code)) {
        return reply.code(403).send({ message: 'Tidak punya izin' })
      }
      request.userId = user.id
    }
  }
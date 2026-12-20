import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { cashShifts, users } from './schema.ts'

class ShiftError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const moneySchema = { type: 'number', minimum: 0, maximum: 10000000000 }

const openSchema = {
  body: {
    type: 'object',
    required: ['openingCash'],
    additionalProperties: false,
    properties: { openingCash: moneySchema },
  },
}

const closeSchema = {
  body: {
    type: 'object',
    required: ['countedCash'],
    additionalProperties: false,
    properties: { countedCash: moneySchema, note: { type: 'string', maxLength: 200 } },
  },
}

// Money may have at most 2 decimals
function toMoney(value: number): string {
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    throw new ShiftError(400, 'Jumlah uang maksimal 2 angka di belakang koma')
  }
  return value.toFixed(2)
}

export default async function shiftRoutes(app: FastifyInstance) {
  // The open shift of the logged-in user, or null
  app.get('/api/shifts/current', { preHandler: requirePermission('pos.use') }, async (request) => {
    const [shift] = await db
      .select()
      .from(cashShifts)
      .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
    return shift ?? null
  })

  app.post(
    '/api/shifts/open',
    { preHandler: requirePermission('pos.use'), schema: openSchema },
    async (request, reply) => {
      const body = request.body as { openingCash: number }
      try {
        const openingCash = toMoney(body.openingCash)
        const [shift] = await db
          .insert(cashShifts)
          .values({ userId: request.userId, openingCash })
          .returning()
        await writeAudit({
          userId: request.userId,
          action: 'shift.open',
          entity: 'cash_shift',
          entityId: shift.id,
          before: null,
          after: { openingCash },
        })
        return reply.code(201).send(shift)
      } catch (error) {
        if (error instanceof ShiftError) return reply.code(error.status).send({ error: error.message })
        const cause = (error as { cause?: { code?: string } }).cause
        if (cause?.code === '23505') {
          return reply.code(409).send({ error: 'Anda masih punya shift yang terbuka' })
        }
        throw error
      }
    },
  )

  app.post(
    '/api/shifts/close',
    { preHandler: requirePermission('pos.use'), schema: closeSchema },
    async (request, reply) => {
      const body = request.body as { countedCash: number; note?: string }
      try {
        const countedCash = toMoney(body.countedCash)
        const result = await db.transaction(async (tx) => {
          const [open] = await tx
            .select()
            .from(cashShifts)
            .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
            .for('update')
          if (!open) throw new ShiftError(404, 'Tidak ada shift yang terbuka')
          // Cash payments of the shift are added here once sales exist (Task 5.4)
          const expectedCash = open.openingCash
          const [closed] = await tx
            .update(cashShifts)
            .set({
              closedAt: sql`now()`,
              expectedCash,
              countedCash,
              note: body.note?.trim() || null,
            })
            .where(eq(cashShifts.id, open.id))
            .returning({
              id: cashShifts.id,
              openedAt: cashShifts.openedAt,
              closedAt: cashShifts.closedAt,
              openingCash: cashShifts.openingCash,
              expectedCash: cashShifts.expectedCash,
              countedCash: cashShifts.countedCash,
              difference: sql<string>`${cashShifts.countedCash} - ${cashShifts.expectedCash}`,
            })
          await writeAudit(
            {
              userId: request.userId,
              action: 'shift.close',
              entity: 'cash_shift',
              entityId: open.id,
              before: { openingCash: open.openingCash },
              after: { expectedCash, countedCash, difference: closed.difference },
            },
            tx,
          )
          return closed
        })
        return result
      } catch (error) {
        if (error instanceof ShiftError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )

  // Owner: history of shifts
  app.get('/api/shifts', { preHandler: requirePermission('products.manage') }, async () => {
    return db
      .select({
        id: cashShifts.id,
        username: users.username,
        openedAt: cashShifts.openedAt,
        closedAt: cashShifts.closedAt,
        openingCash: cashShifts.openingCash,
        expectedCash: cashShifts.expectedCash,
        countedCash: cashShifts.countedCash,
        difference: sql<string | null>`${cashShifts.countedCash} - ${cashShifts.expectedCash}`,
        note: cashShifts.note,
      })
      .from(cashShifts)
      .innerJoin(users, eq(cashShifts.userId, users.id))
      .orderBy(desc(cashShifts.openedAt))
      .limit(100)
  })
}

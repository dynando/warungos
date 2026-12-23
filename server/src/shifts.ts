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
          // Expected cash = starting cash + cash received in this shift (cash paid for the sales of this shift,
          // even if cancelled later, plus cash kasbon repayments) - cash refunds paid out of this shift
          // - cash expenses paid out of this shift + cash that cancelled expenses put back into this shift
          const cashResult = await tx.execute(sql`select (
            coalesce((select sum(sp.amount) from sale_payments sp
                      join sales s on s.id = sp.sale_id
                      where s.shift_id = ${open.id} and sp.method = 'cash'), 0)
            + coalesce((select sum(rp.amount) from receivable_payments rp
                        where rp.shift_id = ${open.id} and rp.method = 'cash'), 0)
            - coalesce((select sum(rf.amount) from sale_refunds rf
                        where rf.shift_id = ${open.id} and rf.method = 'cash'), 0)
            - coalesce((select sum(ex.amount) from expenses ex
                        where ex.shift_id = ${open.id} and ex.method = 'cash'), 0)
            + coalesce((select sum(ex.amount) from expense_voids ev
                        join expenses ex on ex.id = ev.expense_id
                        where ev.shift_id = ${open.id}), 0)
          )::text as cash_in`)
          const cashIn = (cashResult.rows[0] as { cash_in: string }).cash_in
          const [{ expected }] = (
            await tx.execute(sql`select (${open.openingCash}::numeric + ${cashIn}::numeric)::text as expected`)
          ).rows as { expected: string }[]
          const expectedCash = expected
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
              after: { cashIn, expectedCash, countedCash, difference: closed.difference },
            },
            tx,
          )
          return { ...closed, cashIn }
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

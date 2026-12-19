import { and, asc, eq, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { payablePayments, purchases, supplierPayables, suppliers, users } from './schema.ts'

class PayableError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
}

const listSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: { status: { type: 'string', enum: ['open', 'all'] } },
  },
}

const paymentSchema = {
  params: idParams,
  body: {
    type: 'object',
    required: ['amount', 'method'],
    additionalProperties: false,
    properties: {
      amount: { type: 'number', exclusiveMinimum: 0, maximum: 10000000000 },
      method: { type: 'string', enum: ['cash', 'transfer'] },
      paidDate: { type: 'string', format: 'date' },
      note: { type: 'string', maxLength: 200 },
    },
  },
}

const dueDateSchema = {
  params: idParams,
  body: {
    type: 'object',
    required: ['dueDate'],
    additionalProperties: false,
    properties: { dueDate: { anyOf: [{ type: 'string', format: 'date' }, { type: 'null' }] } },
  },
}

type PaymentBody = { amount: number; method: 'cash' | 'transfer'; paidDate?: string; note?: string }

// Turns a number into whole cents, or null if it has more than 2 decimals
function scaledCents(value: number): bigint | null {
  const rounded = Math.round(value * 100)
  if (Math.abs(value * 100 - rounded) > 1e-6) return null
  return BigInt(rounded)
}

// Reads a numeric text such as "850000.00" or "0" as whole cents
function toCents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
}

function money(cents: bigint) {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`
}

function todayInJakarta() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

const paidSql = sql<string>`coalesce(sum(${payablePayments.amount}), 0)::numeric(14,2)`
const outstandingSql = sql<string>`(${supplierPayables.amount} - coalesce(sum(${payablePayments.amount}), 0))::numeric(14,2)`

// Paid amount and status are always calculated from the payments
async function payableRows(filter: { id?: string; openOnly?: boolean }) {
  const rows = await db
    .select({
      id: supplierPayables.id,
      purchaseId: purchases.id,
      purchaseNumber: purchases.number,
      purchaseDate: purchases.purchaseDate,
      supplierId: suppliers.id,
      supplierName: suppliers.name,
      amount: supplierPayables.amount,
      dueDate: supplierPayables.dueDate,
      paid: paidSql,
      outstanding: outstandingSql,
    })
    .from(supplierPayables)
    .innerJoin(purchases, eq(purchases.id, supplierPayables.purchaseId))
    .innerJoin(suppliers, eq(suppliers.id, supplierPayables.supplierId))
    .leftJoin(payablePayments, eq(payablePayments.payableId, supplierPayables.id))
    .where(filter.id ? eq(supplierPayables.id, filter.id) : undefined)
    .groupBy(supplierPayables.id, purchases.id, suppliers.id)
    .having(
      filter.openOnly ? sql`${supplierPayables.amount} - coalesce(sum(${payablePayments.amount}), 0) > 0` : undefined,
    )
    .orderBy(sql`${supplierPayables.dueDate} asc nulls last`, asc(supplierPayables.createdAt))

  const today = todayInJakarta()
  return rows.map((row) => {
    const outstanding = Number(row.outstanding)
    const paid = Number(row.paid)
    const status = outstanding === 0 ? 'paid' : paid === 0 ? 'unpaid' : 'partial'
    return { ...row, status, overdue: outstanding > 0 && row.dueDate !== null && row.dueDate < today }
  })
}

export async function payableRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { status?: 'open' | 'all' } }>(
    '/api/payables',
    { schema: listSchema, preHandler: requirePermission('products.manage') },
    async (request) => payableRows({ openOnly: (request.query.status ?? 'open') === 'open' }),
  )

  app.get<{ Params: { id: string } }>(
    '/api/payables/:id',
    { schema: { params: idParams }, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const [payable] = await payableRows({ id })
      if (!payable) return reply.code(404).send({ message: 'Hutang tidak ditemukan' })

      const payments = await db
        .select({
          id: payablePayments.id,
          amount: payablePayments.amount,
          method: payablePayments.method,
          paidDate: payablePayments.paidDate,
          note: payablePayments.note,
          username: users.username,
          createdAt: payablePayments.createdAt,
        })
        .from(payablePayments)
        .innerJoin(users, eq(users.id, payablePayments.userId))
        .where(eq(payablePayments.payableId, id))
        .orderBy(asc(payablePayments.createdAt))

      return { ...payable, payments }
    },
  )

  app.post<{ Params: { id: string }; Body: PaymentBody }>(
    '/api/payables/:id/payments',
    { schema: paymentSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const body = request.body
      const note = body.note?.trim() || null
      const paidDate = body.paidDate ?? todayInJakarta()

      try {
        const amountCents = scaledCents(body.amount)
        if (amountCents === null) throw new PayableError(400, 'Jumlah maksimal 2 angka desimal')
        if (amountCents <= 0n) throw new PayableError(400, 'Jumlah pembayaran harus lebih dari 0')
        if (paidDate > todayInJakarta()) throw new PayableError(400, 'Tanggal pembayaran tidak boleh di masa depan')

        const result = await db.transaction(async (tx) => {
          // Lock the payable so two payments cannot both use the same outstanding amount
          const [payable] = await tx.select().from(supplierPayables).where(eq(supplierPayables.id, id)).for('update')
          if (!payable) throw new PayableError(404, 'Hutang tidak ditemukan')

          const [sum] = await tx
            .select({ paid: sql<string>`coalesce(sum(${payablePayments.amount}), 0)::text` })
            .from(payablePayments)
            .where(eq(payablePayments.payableId, id))
          const outstanding = toCents(payable.amount) - toCents(sum.paid)

          if (outstanding <= 0n) throw new PayableError(400, 'Hutang sudah lunas')
          if (amountCents > outstanding) {
            throw new PayableError(400, `Pembayaran melebihi sisa hutang (sisa ${money(outstanding)})`)
          }

          const [payment] = await tx
            .insert(payablePayments)
            .values({
              payableId: id,
              amount: money(amountCents),
              method: body.method,
              paidDate,
              note,
              userId: request.userId,
            })
            .returning({ id: payablePayments.id })

          const left = outstanding - amountCents
          await writeAudit(
            {
              userId: request.userId,
              action: 'payable.pay',
              entity: 'payable',
              entityId: id,
              after: { paymentId: payment.id, amount: money(amountCents), method: body.method, outstanding: money(left) },
            },
            tx,
          )

          return {
            id: payment.id,
            outstanding: money(left),
            status: left === 0n ? 'paid' : 'partial',
          }
        })

        return reply.code(201).send(result)
      } catch (error) {
        if (error instanceof PayableError) return reply.code(error.status).send({ message: error.message })
        throw error
      }
    },
  )

  // Only the due date can change
  app.patch<{ Params: { id: string }; Body: { dueDate: string | null } }>(
    '/api/payables/:id',
    { schema: dueDateSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const { dueDate } = request.body

      try {
        const result = await db.transaction(async (tx) => {
          const [before] = await tx.select().from(supplierPayables).where(eq(supplierPayables.id, id)).for('update')
          if (!before) throw new PayableError(404, 'Hutang tidak ditemukan')

          if (dueDate) {
            const [purchase] = await tx
              .select({ purchaseDate: purchases.purchaseDate })
              .from(purchases)
              .where(and(eq(purchases.id, before.purchaseId)))
            if (purchase && dueDate < purchase.purchaseDate) {
              throw new PayableError(400, 'Jatuh tempo tidak boleh sebelum tanggal pembelian')
            }
          }

          const [after] = await tx
            .update(supplierPayables)
            .set({ dueDate })
            .where(eq(supplierPayables.id, id))
            .returning({ id: supplierPayables.id, dueDate: supplierPayables.dueDate })

          await writeAudit(
            {
              userId: request.userId,
              action: 'payable.update',
              entity: 'payable',
              entityId: id,
              before: { dueDate: before.dueDate },
              after: { dueDate: after.dueDate },
            },
            tx,
          )
          return after
        })
        return result
      } catch (error) {
        if (error instanceof PayableError) return reply.code(error.status).send({ message: error.message })
        throw error
      }
    },
  )
}

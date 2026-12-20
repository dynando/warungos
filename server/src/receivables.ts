import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { cashShifts, customerReceivables, customers, receivablePayments, sales, users } from './schema.ts'

class ReceivableError extends Error {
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

const paySchema = {
  params: idParams,
  body: {
    type: 'object',
    required: ['amount', 'method'],
    additionalProperties: false,
    properties: {
      amount: { type: 'number', exclusiveMinimum: 0, maximum: 10000000000 },
      method: { type: 'string', enum: ['cash', 'qris', 'transfer'] },
      paidDate: { type: 'string', format: 'date' },
      note: { type: 'string', maxLength: 200 },
    },
  },
}

const dueSchema = {
  params: idParams,
  body: {
    type: 'object',
    required: ['dueDate'],
    additionalProperties: false,
    properties: { dueDate: { type: ['string', 'null'], format: 'date' } },
  },
}

// Number to whole cents, or null if it has more than 2 decimals
function toCents(value: number): bigint | null {
  const rounded = Math.round(value * 100)
  if (Math.abs(value * 100 - rounded) > 1e-6) return null
  return BigInt(rounded)
}

function parseCents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole + fraction.padEnd(2, '0').slice(0, 2))
}

function fixed(cents: bigint) {
  const negative = cents < 0n
  const abs = negative ? -cents : cents
  return `${negative ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`
}

function todayInJakarta() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

// Paid, outstanding and status are always worked out from the payments, never stored
function describe(row: { amount: string; paid: string; dueDate: string | null }) {
  const amount = parseCents(row.amount)
  const paid = parseCents(row.paid)
  const outstanding = amount - paid
  const status = outstanding <= 0n ? 'paid' : paid > 0n ? 'partial' : 'unpaid'
  const overdue = outstanding > 0n && row.dueDate !== null && row.dueDate < todayInJakarta()
  return { paid: fixed(paid), outstanding: fixed(outstanding), status, overdue, outstandingCents: outstanding }
}

const paidSql = sql<string>`coalesce((select sum(p.amount) from receivable_payments p where p.receivable_id = ${customerReceivables.id}), 0)::text`

export default async function receivableRoutes(app: FastifyInstance) {
  // Customer debts. A debt whose sale was cancelled does not count.
  app.get<{ Querystring: { status?: 'open' | 'all' } }>(
    '/api/receivables',
    { schema: listSchema, preHandler: requirePermission('pos.use') },
    async (request) => {
      const rows = await db
        .select({
          id: customerReceivables.id,
          customerId: customers.id,
          customer: customers.name,
          saleNumber: sales.number,
          saleDate: sales.businessDate,
          amount: customerReceivables.amount,
          dueDate: customerReceivables.dueDate,
          paid: paidSql,
        })
        .from(customerReceivables)
        .innerJoin(sales, eq(sales.id, customerReceivables.saleId))
        .innerJoin(customers, eq(customers.id, customerReceivables.customerId))
        .where(eq(sales.status, 'completed'))
        .orderBy(asc(customers.name), asc(sales.number))

      const all = rows.map((r) => {
        const d = describe(r)
        return { ...r, paid: d.paid, outstanding: d.outstanding, status: d.status, overdue: d.overdue, cents: d.outstandingCents }
      })
      const shown = request.query.status === 'all' ? all : all.filter((r) => r.cents > 0n)
      const totalCents = all.reduce((sum, r) => sum + (r.cents > 0n ? r.cents : 0n), 0n)
      return {
        totalOutstanding: fixed(totalCents),
        overdueCount: all.filter((r) => r.overdue).length,
        rows: shown.map(({ cents: _cents, ...rest }) => rest),
      }
    },
  )

  app.get<{ Params: { id: string } }>(
    '/api/receivables/:id',
    { schema: { params: idParams }, preHandler: requirePermission('pos.use') },
    async (request, reply) => {
      const [row] = await db
        .select({
          id: customerReceivables.id,
          customerId: customers.id,
          customer: customers.name,
          saleId: sales.id,
          saleNumber: sales.number,
          saleStatus: sales.status,
          amount: customerReceivables.amount,
          dueDate: customerReceivables.dueDate,
          paid: paidSql,
        })
        .from(customerReceivables)
        .innerJoin(sales, eq(sales.id, customerReceivables.saleId))
        .innerJoin(customers, eq(customers.id, customerReceivables.customerId))
        .where(eq(customerReceivables.id, request.params.id))
      if (!row) return reply.code(404).send({ error: 'Piutang tidak ditemukan' })
      const payments = await db
        .select({
          id: receivablePayments.id,
          amount: receivablePayments.amount,
          method: receivablePayments.method,
          paidDate: receivablePayments.paidDate,
          note: receivablePayments.note,
          createdAt: receivablePayments.createdAt,
          user: users.username,
        })
        .from(receivablePayments)
        .innerJoin(users, eq(users.id, receivablePayments.userId))
        .where(eq(receivablePayments.receivableId, row.id))
        .orderBy(desc(receivablePayments.createdAt))
      const d = describe(row)
      return { ...row, paid: d.paid, outstanding: d.outstanding, status: d.status, overdue: d.overdue, payments }
    },
  )

  app.post<{ Params: { id: string }; Body: { amount: number; method: 'cash' | 'qris' | 'transfer'; paidDate?: string; note?: string } }>(
    '/api/receivables/:id/payments',
    { schema: paySchema, preHandler: requirePermission('pos.use') },
    async (request, reply) => {
      const { id } = request.params
      const body = request.body
      try {
        const cents = toCents(body.amount)
        if (cents === null || cents <= 0n) throw new ReceivableError(400, 'Jumlah maksimal 2 angka di belakang koma')
        const paidDate = body.paidDate ?? todayInJakarta()
        if (paidDate > todayInJakarta()) throw new ReceivableError(400, 'Tanggal bayar tidak boleh di masa depan')

        const result = await db.transaction(async (tx) => {
          // Lock the receivable so two payments cannot both use the same outstanding amount
          const [receivable] = await tx.select().from(customerReceivables).where(eq(customerReceivables.id, id)).for('update')
          if (!receivable) throw new ReceivableError(404, 'Piutang tidak ditemukan')

          const [sale] = await tx.select({ status: sales.status }).from(sales).where(eq(sales.id, receivable.saleId))
          if (!sale || sale.status !== 'completed') throw new ReceivableError(409, 'Penjualan ini sudah dibatalkan')

          const [{ paid }] = await tx
            .select({
              paid: sql<string>`coalesce(sum(${receivablePayments.amount}), 0)::text`,
            })
            .from(receivablePayments)
            .where(eq(receivablePayments.receivableId, id))
          const outstanding = parseCents(receivable.amount) - parseCents(paid)
          if (outstanding <= 0n) throw new ReceivableError(409, 'Piutang ini sudah lunas')
          if (cents > outstanding) {
            throw new ReceivableError(400, `Jumlah melebihi sisa piutang (${fixed(outstanding)})`)
          }

          // Cash goes into the drawer, so it needs an open shift
          let shiftId: string | null = null
          if (body.method === 'cash') {
            const [shift] = await tx
              .select({ id: cashShifts.id })
              .from(cashShifts)
              .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
              .for('update')
            if (!shift) throw new ReceivableError(409, 'Buka shift dulu untuk menerima uang tunai')
            shiftId = shift.id
          }

          const [payment] = await tx
            .insert(receivablePayments)
            .values({
              receivableId: id,
              amount: fixed(cents),
              method: body.method,
              paidDate,
              userId: request.userId,
              shiftId,
              note: body.note?.trim() || null,
            })
            .returning({ id: receivablePayments.id })

          await writeAudit(
            {
              userId: request.userId,
              action: 'receivable.pay',
              entity: 'customer_receivable',
              entityId: id,
              after: { paymentId: payment.id, amount: fixed(cents), method: body.method, paidDate },
            },
            tx,
          )
          return { paymentId: payment.id, paid: fixed(parseCents(paid) + cents), outstanding: fixed(outstanding - cents), settled: outstanding - cents === 0n }
        })
        return reply.code(201).send(result)
      } catch (error) {
        if (error instanceof ReceivableError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )

  // Owner: change or clear the due date
  app.patch<{ Params: { id: string }; Body: { dueDate: string | null } }>(
    '/api/receivables/:id',
    { schema: dueSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const { dueDate } = request.body
      try {
        const result = await db.transaction(async (tx) => {
          const [before] = await tx.select().from(customerReceivables).where(eq(customerReceivables.id, id)).for('update')
          if (!before) throw new ReceivableError(404, 'Piutang tidak ditemukan')
          const [sale] = await tx
            .select({ businessDate: sales.businessDate })
            .from(sales)
            .where(eq(sales.id, before.saleId))
          if (dueDate && sale && dueDate < sale.businessDate) {
            throw new ReceivableError(400, 'Jatuh tempo tidak boleh sebelum tanggal penjualan')
          }
          const [after] = await tx
            .update(customerReceivables)
            .set({ dueDate })
            .where(eq(customerReceivables.id, id))
            .returning({ id: customerReceivables.id, dueDate: customerReceivables.dueDate })
          await writeAudit(
            {
              userId: request.userId,
              action: 'receivable.update',
              entity: 'customer_receivable',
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
        if (error instanceof ReceivableError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )
}

import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { cashShifts, expenseCategories, expenses, expenseVoids, users } from './schema.ts'

class ExpenseError extends Error {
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

const categoryListSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: { all: { type: 'boolean' } },
  },
}

const categoryCreateSchema = {
  body: {
    type: 'object',
    required: ['name'],
    additionalProperties: false,
    properties: { name: { type: 'string', minLength: 1, maxLength: 60 } },
  },
}

const categoryUpdateSchema = {
  params: idParams,
  body: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 60 },
      isActive: { type: 'boolean' },
    },
  },
}

const createSchema = {
  body: {
    type: 'object',
    required: ['categoryId', 'amount', 'method', 'description'],
    additionalProperties: false,
    properties: {
      categoryId: { type: 'string', format: 'uuid' },
      amount: { type: 'number', exclusiveMinimum: 0, maximum: 10000000000 },
      method: { type: 'string', enum: ['cash', 'transfer', 'qris'] },
      description: { type: 'string', minLength: 1, maxLength: 200 },
      expenseDate: { type: 'string', format: 'date' },
    },
  },
}

const listSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: { date: { type: 'string', format: 'date' } },
  },
}

const voidSchema = {
  params: idParams,
  body: {
    type: 'object',
    required: ['reason'],
    additionalProperties: false,
    properties: { reason: { type: 'string', minLength: 1, maxLength: 200 } },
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

// Does this user's role have this permission? Used to tell the owner from a cashier
async function hasPermission(userId: string, code: string) {
  const result = await db.execute(sql`select 1 as ok
    from users u
    join role_permissions rp on rp.role_id = u.role_id
    join permissions p on p.id = rp.permission_id
    where u.id = ${userId} and p.code = ${code}
    limit 1`)
  return result.rows.length > 0
}

function isUniqueViolation(error: unknown) {
  const cause = (error as { cause?: { code?: string } }).cause
  return cause?.code === '23505'
}

export default async function expenseRoutes(app: FastifyInstance) {
  // Categories. A cashier sees only the active ones; the owner can ask for all of them
  app.get<{ Querystring: { all?: boolean } }>(
    '/api/expense-categories',
    { schema: categoryListSchema, preHandler: requirePermission('pos.use') },
    async (request) => {
      const wantAll = request.query.all === true && (await hasPermission(request.userId, 'expenses.manage'))
      return db
        .select({ id: expenseCategories.id, name: expenseCategories.name, isActive: expenseCategories.isActive })
        .from(expenseCategories)
        .where(wantAll ? undefined : eq(expenseCategories.isActive, true))
        .orderBy(asc(expenseCategories.name))
    },
  )

  app.post<{ Body: { name: string } }>(
    '/api/expense-categories',
    { schema: categoryCreateSchema, preHandler: requirePermission('expenses.manage') },
    async (request, reply) => {
      const name = request.body.name.trim()
      if (name.length === 0) return reply.code(400).send({ error: 'Nama kategori wajib diisi' })
      try {
        const category = await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(expenseCategories)
            .values({ name })
            .returning({ id: expenseCategories.id, name: expenseCategories.name, isActive: expenseCategories.isActive })
          await writeAudit(
            {
              userId: request.userId,
              action: 'expense_category.create',
              entity: 'expense_category',
              entityId: created.id,
              after: { name },
            },
            tx,
          )
          return created
        })
        return reply.code(201).send(category)
      } catch (error) {
        if (isUniqueViolation(error)) return reply.code(409).send({ error: 'Kategori dengan nama ini sudah ada' })
        throw error
      }
    },
  )

  app.patch<{ Params: { id: string }; Body: { name?: string; isActive?: boolean } }>(
    '/api/expense-categories/:id',
    { schema: categoryUpdateSchema, preHandler: requirePermission('expenses.manage') },
    async (request, reply) => {
      const changes: { name?: string; isActive?: boolean } = {}
      if (request.body.name !== undefined) {
        const name = request.body.name.trim()
        if (name.length === 0) return reply.code(400).send({ error: 'Nama kategori wajib diisi' })
        changes.name = name
      }
      if (request.body.isActive !== undefined) changes.isActive = request.body.isActive
      try {
        const result = await db.transaction(async (tx) => {
          const [before] = await tx
            .select({ name: expenseCategories.name, isActive: expenseCategories.isActive })
            .from(expenseCategories)
            .where(eq(expenseCategories.id, request.params.id))
            .for('update')
          if (!before) throw new ExpenseError(404, 'Kategori tidak ditemukan')
          const [after] = await tx
            .update(expenseCategories)
            .set(changes)
            .where(eq(expenseCategories.id, request.params.id))
            .returning({ id: expenseCategories.id, name: expenseCategories.name, isActive: expenseCategories.isActive })
          await writeAudit(
            {
              userId: request.userId,
              action: 'expense_category.update',
              entity: 'expense_category',
              entityId: after.id,
              before,
              after: { name: after.name, isActive: after.isActive },
            },
            tx,
          )
          return after
        })
        return result
      } catch (error) {
        if (error instanceof ExpenseError) return reply.code(error.status).send({ error: error.message })
        if (isUniqueViolation(error)) return reply.code(409).send({ error: 'Kategori dengan nama ini sudah ada' })
        throw error
      }
    },
  )

  // Record an expense. The owner can use any method. A cashier can only record cash taken from their own open shift
  app.post<{
    Body: {
      categoryId: string
      amount: number
      method: 'cash' | 'transfer' | 'qris'
      description: string
      expenseDate?: string
    }
  }>(
    '/api/expenses',
    { schema: createSchema, preHandler: requirePermission('pos.use') },
    async (request, reply) => {
      const body = request.body
      try {
        const cents = toCents(body.amount)
        if (cents === null || cents <= 0n) throw new ExpenseError(400, 'Jumlah maksimal 2 angka di belakang koma')
        const description = body.description.trim()
        if (description.length === 0) throw new ExpenseError(400, 'Keterangan wajib diisi')

        const isOwner = await hasPermission(request.userId, 'expenses.manage')
        if (body.method !== 'cash' && !isOwner) {
          throw new ExpenseError(403, 'Hanya owner yang boleh mencatat pengeluaran non-tunai')
        }

        const today = todayInJakarta()
        const expenseDate = body.expenseDate ?? today
        if (body.method === 'cash' && expenseDate !== today) {
          throw new ExpenseError(400, 'Pengeluaran tunai selalu memakai tanggal hari ini')
        }
        if (expenseDate > today) throw new ExpenseError(400, 'Tanggal pengeluaran tidak boleh di masa depan')

        const result = await db.transaction(async (tx) => {
          const [category] = await tx
            .select({ id: expenseCategories.id })
            .from(expenseCategories)
            .where(and(eq(expenseCategories.id, body.categoryId), eq(expenseCategories.isActive, true)))
          if (!category) throw new ExpenseError(400, 'Kategori tidak ditemukan atau tidak aktif')

          // Cash leaves the drawer, so it is recorded against the open shift of the person recording it
          let shiftId: string | null = null
          if (body.method === 'cash') {
            const [shift] = await tx
              .select({ id: cashShifts.id })
              .from(cashShifts)
              .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
              .for('update')
            if (!shift) throw new ExpenseError(409, 'Buka shift dulu untuk mengeluarkan uang tunai')
            shiftId = shift.id
          }

          const [created] = await tx
            .insert(expenses)
            .values({
              expenseDate,
              categoryId: body.categoryId,
              amount: fixed(cents),
              method: body.method,
              shiftId,
              userId: request.userId,
              description,
            })
            .returning({ id: expenses.id })

          await writeAudit(
            {
              userId: request.userId,
              action: 'expense.create',
              entity: 'expense',
              entityId: created.id,
              after: {
                categoryId: body.categoryId,
                amount: fixed(cents),
                method: body.method,
                expenseDate,
                description,
              },
            },
            tx,
          )
          return { id: created.id }
        })
        return reply.code(201).send(result)
      } catch (error) {
        if (error instanceof ExpenseError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )

  // Expenses of one day. A cashier sees only their own, the owner sees all
  app.get<{ Querystring: { date?: string } }>(
    '/api/expenses',
    { schema: listSchema, preHandler: requirePermission('pos.use') },
    async (request) => {
      const date = request.query.date ?? todayInJakarta()
      const seeAll = await hasPermission(request.userId, 'expenses.manage')
      const rows = await db
        .select({
          id: expenses.id,
          expenseDate: expenses.expenseDate,
          category: expenseCategories.name,
          amount: expenses.amount,
          method: expenses.method,
          description: expenses.description,
          user: users.username,
          createdAt: expenses.createdAt,
          voidReason: expenseVoids.reason,
          voidedAt: expenseVoids.createdAt,
        })
        .from(expenses)
        .innerJoin(expenseCategories, eq(expenseCategories.id, expenses.categoryId))
        .innerJoin(users, eq(users.id, expenses.userId))
        .leftJoin(expenseVoids, eq(expenseVoids.expenseId, expenses.id))
        .where(
          seeAll
            ? eq(expenses.expenseDate, date)
            : and(eq(expenses.expenseDate, date), eq(expenses.userId, request.userId)),
        )
        .orderBy(desc(expenses.createdAt))

      const shown = rows.map((row) => ({
        ...row,
        status: row.voidedAt ? 'cancelled' : 'completed',
      }))
      const completed = shown.filter((row) => row.status === 'completed')
      const totalCents = completed.reduce((sum, row) => sum + parseCents(row.amount), 0n)
      return { date, count: completed.length, total: fixed(totalCents), rows: shown }
    },
  )

  // Owner: cancel an expense. Nothing is deleted; a void record is added
  app.post<{ Params: { id: string }; Body: { reason: string } }>(
    '/api/expenses/:id/void',
    { schema: voidSchema, preHandler: requirePermission('expenses.manage') },
    async (request, reply) => {
      const { id } = request.params
      const reason = request.body.reason.trim()
      try {
        if (reason.length < 3) throw new ExpenseError(400, 'Alasan minimal 3 huruf')

        const result = await db.transaction(async (tx) => {
          const [expense] = await tx.select().from(expenses).where(eq(expenses.id, id)).for('update')
          if (!expense) throw new ExpenseError(404, 'Pengeluaran tidak ditemukan')

          const [already] = await tx
            .select({ id: expenseVoids.id })
            .from(expenseVoids)
            .where(eq(expenseVoids.expenseId, id))
          if (already) throw new ExpenseError(409, 'Pengeluaran ini sudah dibatalkan')

          // Cash comes back into the drawer: the expense's own shift if it is still open,
          // otherwise the open shift of the person cancelling (a closed shift never changes)
          let shiftId: string | null = null
          if (expense.method === 'cash') {
            if (expense.shiftId) {
              const [own] = await tx
                .select({ id: cashShifts.id })
                .from(cashShifts)
                .where(and(eq(cashShifts.id, expense.shiftId), isNull(cashShifts.closedAt)))
                .for('update')
              if (own) shiftId = own.id
            }
            if (!shiftId) {
              const [mine] = await tx
                .select({ id: cashShifts.id })
                .from(cashShifts)
                .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
                .for('update')
              if (!mine) throw new ExpenseError(409, 'Buka shift dulu untuk menerima kembali uang tunai pengeluaran ini')
              shiftId = mine.id
            }
          }

          const [voided] = await tx
            .insert(expenseVoids)
            .values({ expenseId: id, reason, shiftId, userId: request.userId })
            .returning({ id: expenseVoids.id })

          await writeAudit(
            {
              userId: request.userId,
              action: 'expense.void',
              entity: 'expense',
              entityId: id,
              before: { amount: expense.amount, method: expense.method, description: expense.description },
              after: { reason, shiftId },
            },
            tx,
          )
          return { id: voided.id, cashReturned: expense.method === 'cash' }
        })
        return reply.code(201).send(result)
      } catch (error) {
        if (error instanceof ExpenseError) return reply.code(error.status).send({ error: error.message })
        if (isUniqueViolation(error)) return reply.code(409).send({ error: 'Pengeluaran ini sudah dibatalkan' })
        throw error
      }
    },
  )
}

import { asc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { customers, priceTiers } from './schema.ts'

class CustomerError extends Error {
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

const text = (max: number) => ({ type: 'string', maxLength: max })

const createSchema = {
  body: {
    type: 'object',
    required: ['name'],
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 100 },
      phone: text(30),
      address: text(200),
      note: text(200),
      priceTierId: { type: 'string', format: 'uuid' },
    },
  },
}

const updateSchema = {
  params: idParams,
  body: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 100 },
      phone: text(30),
      address: text(200),
      note: text(200),
      priceTierId: { type: 'string', format: 'uuid' },
      isActive: { type: 'boolean' },
    },
  },
}

// Empty text becomes null so the database stays clean
const clean = (value: string | undefined) => {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

const columns = {
  id: customers.id,
  name: customers.name,
  phone: customers.phone,
  address: customers.address,
  note: customers.note,
  priceTierId: customers.priceTierId,
  tier: priceTiers.name,
  isActive: customers.isActive,
}

type Body = {
  name?: string
  phone?: string
  address?: string
  note?: string
  priceTierId?: string
  isActive?: boolean
}

export default async function customerRoutes(app: FastifyInstance) {
  // Cashiers need the list to pick a customer at the till
  app.get('/api/customers', { preHandler: requirePermission('pos.use') }, async () => {
    return db
      .select(columns)
      .from(customers)
      .innerJoin(priceTiers, eq(customers.priceTierId, priceTiers.id))
      .orderBy(asc(customers.name))
  })

  app.get('/api/price-tiers', { preHandler: requirePermission('pos.use') }, async () => {
    return db.select().from(priceTiers).orderBy(asc(priceTiers.name))
  })

  app.post<{ Body: Body }>(
    '/api/customers',
    { schema: createSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      try {
        const body = request.body
        const name = body.name!.trim()
        if (!name) throw new CustomerError(400, 'Nama tidak boleh kosong')

        let tierId = body.priceTierId
        if (tierId) {
          const [tier] = await db.select({ id: priceTiers.id }).from(priceTiers).where(eq(priceTiers.id, tierId))
          if (!tier) throw new CustomerError(400, 'Tingkat harga tidak ditemukan')
        } else {
          const [def] = await db.select({ id: priceTiers.id }).from(priceTiers).where(eq(priceTiers.isDefault, true))
          if (!def) throw new CustomerError(500, 'Tingkat harga bawaan belum ada')
          tierId = def.id
        }

        const [created] = await db
          .insert(customers)
          .values({
            name,
            phone: clean(body.phone) ?? null,
            address: clean(body.address) ?? null,
            note: clean(body.note) ?? null,
            priceTierId: tierId,
          })
          .returning()
        await writeAudit({
          userId: request.userId,
          action: 'customer.create',
          entity: 'customer',
          entityId: created.id,
          before: null,
          after: { name: created.name, priceTierId: created.priceTierId },
        })
        return reply.code(201).send(created)
      } catch (error) {
        if (error instanceof CustomerError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )

  app.patch<{ Params: { id: string }; Body: Body }>(
    '/api/customers/:id',
    { schema: updateSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const body = request.body
      try {
        const result = await db.transaction(async (tx) => {
          const [before] = await tx.select().from(customers).where(eq(customers.id, id)).for('update')
          if (!before) throw new CustomerError(404, 'Pelanggan tidak ditemukan')

          if (body.priceTierId) {
            const [tier] = await tx
              .select({ id: priceTiers.id })
              .from(priceTiers)
              .where(eq(priceTiers.id, body.priceTierId))
            if (!tier) throw new CustomerError(400, 'Tingkat harga tidak ditemukan')
          }
          const name = body.name === undefined ? undefined : body.name.trim()
          if (name === '') throw new CustomerError(400, 'Nama tidak boleh kosong')

          const [after] = await tx
            .update(customers)
            .set({
              name,
              phone: clean(body.phone),
              address: clean(body.address),
              note: clean(body.note),
              priceTierId: body.priceTierId,
              isActive: body.isActive,
            })
            .where(eq(customers.id, id))
            .returning()
          await writeAudit(
            {
              userId: request.userId,
              action: 'customer.update',
              entity: 'customer',
              entityId: id,
              before: {
                name: before.name,
                phone: before.phone,
                address: before.address,
                note: before.note,
                priceTierId: before.priceTierId,
                isActive: before.isActive,
              },
              after: {
                name: after.name,
                phone: after.phone,
                address: after.address,
                note: after.note,
                priceTierId: after.priceTierId,
                isActive: after.isActive,
              },
            },
            tx,
          )
          return after
        })
        return result
      } catch (error) {
        if (error instanceof CustomerError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )
}

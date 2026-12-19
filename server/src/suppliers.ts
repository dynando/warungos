import { asc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { suppliers } from './schema.ts'

const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
}

const fieldProperties = {
  name: { type: 'string', maxLength: 100 },
  phone: { type: 'string', maxLength: 30 },
  note: { type: 'string', maxLength: 200 },
}

const createSchema = {
  body: {
    type: 'object',
    required: ['name'],
    additionalProperties: false,
    properties: fieldProperties,
  },
}

const updateSchema = {
  params: idParams,
  body: {
    type: 'object',
    minProperties: 1,
    additionalProperties: false,
    properties: { ...fieldProperties, isActive: { type: 'boolean' } },
  },
}

type SupplierBody = { name?: string; phone?: string; note?: string; isActive?: boolean }

// PostgreSQL error code 23505 means a unique value already exists
function isDuplicate(error: unknown) {
  return (error as { cause?: { code?: string } }).cause?.code === '23505'
}

// Empty text clears the field
function clean(value: string) {
  return value.trim() || null
}

export async function supplierRoutes(app: FastifyInstance) {
  app.get('/api/suppliers', { preHandler: requirePermission('products.manage') }, async () => {
    return db.select().from(suppliers).orderBy(asc(suppliers.name))
  })

  app.post<{ Body: SupplierBody }>(
    '/api/suppliers',
    { schema: createSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const name = (request.body.name ?? '').trim()
      if (!name) return reply.code(400).send({ message: 'Nama pemasok wajib diisi' })

      try {
        const supplier = await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(suppliers)
            .values({
              name,
              phone: request.body.phone === undefined ? null : clean(request.body.phone),
              note: request.body.note === undefined ? null : clean(request.body.note),
            })
            .returning()
          await writeAudit(
            { userId: request.userId, action: 'supplier.create', entity: 'supplier', entityId: created.id, after: created },
            tx,
          )
          return created
        })
        return reply.code(201).send(supplier)
      } catch (error) {
        if (isDuplicate(error)) return reply.code(409).send({ message: 'Nama pemasok sudah dipakai' })
        throw error
      }
    },
  )

  app.patch<{ Params: { id: string }; Body: SupplierBody }>(
    '/api/suppliers/:id',
    { schema: updateSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const body = request.body

      const changes: Partial<typeof suppliers.$inferInsert> = {}
      if (body.name !== undefined) {
        const name = body.name.trim()
        if (!name) return reply.code(400).send({ message: 'Nama pemasok wajib diisi' })
        changes.name = name
      }
      if (body.phone !== undefined) changes.phone = clean(body.phone)
      if (body.note !== undefined) changes.note = clean(body.note)
      if (body.isActive !== undefined) changes.isActive = body.isActive

      try {
        const supplier = await db.transaction(async (tx) => {
          const [before] = await tx.select().from(suppliers).where(eq(suppliers.id, id)).for('update')
          if (!before) return null

          const [after] = await tx.update(suppliers).set(changes).where(eq(suppliers.id, id)).returning()
          await writeAudit(
            { userId: request.userId, action: 'supplier.update', entity: 'supplier', entityId: id, before, after },
            tx,
          )
          return after
        })

        if (!supplier) return reply.code(404).send({ message: 'Pemasok tidak ditemukan' })
        return supplier
      } catch (error) {
        if (isDuplicate(error)) return reply.code(409).send({ message: 'Nama pemasok sudah dipakai' })
        throw error
      }
    },
  )
}
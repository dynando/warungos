import { asc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { categories } from './schema.ts'

const createSchema = {
  body: {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string', maxLength: 50 } },
  },
}

const updateSchema = {
    params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
    body: {
      type: 'object',
      minProperties: 1,
      additionalProperties: false,
      properties: { name: { type: 'string', maxLength: 50 }, isActive: { type: 'boolean' } },
    },
  }
  
  // PostgreSQL error code 23505 means a unique value already exists
  function isDuplicate(error: unknown) {
    return (error as { cause?: { code?: string } }).cause?.code === '23505'
  }

export async function categoryRoutes(app: FastifyInstance) {
  app.get('/api/categories', { preHandler: requirePermission('products.view') }, async () => {
    return db.select().from(categories).orderBy(asc(categories.name))
  })

  app.post<{ Body: { name: string } }>(
    '/api/categories',
    { schema: createSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const name = request.body.name.trim()
      if (!name) return reply.code(400).send({ message: 'Nama kategori wajib diisi' })

      const category = await db.transaction(async (tx) => {
        const [created] = await tx.insert(categories).values({ name }).onConflictDoNothing().returning()
        if (created) {
          await writeAudit(
            { userId: request.userId, action: 'category.create', entity: 'category', entityId: created.id, after: created },
            tx,
          )
        }
        return created
      })

      if (!category) return reply.code(409).send({ message: 'Nama kategori sudah dipakai' })
      return reply.code(201).send(category)
    },
  )

  app.patch<{ Params: { id: string }; Body: { name?: string; isActive?: boolean } }>(
    '/api/categories/:id',
    { schema: updateSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const name = request.body.name?.trim()
      if (name === '') return reply.code(400).send({ message: 'Nama kategori wajib diisi' })

      try {
        const category = await db.transaction(async (tx) => {
          const [before] = await tx.select().from(categories).where(eq(categories.id, id)).for('update')
          if (!before) return null

          const [after] = await tx
            .update(categories)
            .set({ name, isActive: request.body.isActive })
            .where(eq(categories.id, id))
            .returning()
          await writeAudit(
            { userId: request.userId, action: 'category.update', entity: 'category', entityId: id, before, after },
            tx,
          )
          return after
        })

        if (!category) return reply.code(404).send({ message: 'Kategori tidak ditemukan' })
        return category
      } catch (error) {
        if (isDuplicate(error)) return reply.code(409).send({ message: 'Nama kategori sudah dipakai' })
        throw error
      }
    },
  )
}
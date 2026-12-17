import { asc } from 'drizzle-orm'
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
}
import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { productUnits, products } from './schema.ts'

const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
}

const renameBody = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 30 },
  },
}

function dbError(error: unknown) {
  return (error as { cause?: { code?: string; constraint?: string } }).cause ?? {}
}

export async function unitRoutes(app: FastifyInstance) {
  app.patch<{ Params: { id: string }; Body: { name: string } }>(
    '/api/product-units/:id',
    { schema: { params: idParams, body: renameBody }, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const name = request.body.name.trim()
      if (!name) return reply.code(400).send({ message: 'Nama satuan wajib diisi' })

      try {
        const result = await db.transaction(async (tx) => {
          const [unit] = await tx.select().from(productUnits).where(eq(productUnits.id, id)).for('update')
          if (!unit) return null

          // Same name: nothing to do
          if (unit.name === name) return { id, name, changed: false }

          await tx.update(productUnits).set({ name }).where(eq(productUnits.id, id))
          // The base unit name is also kept on the product
          if (unit.isBase) {
            await tx.update(products).set({ baseUnit: name }).where(eq(products.id, unit.productId))
          }

          await writeAudit(
            {
              userId: request.userId,
              action: 'unit.rename',
              entity: 'product',
              entityId: unit.productId,
              before: { unitId: id, name: unit.name },
              after: { unitId: id, name },
            },
            tx,
          )
          return { id, name, changed: true }
        })

        if (!result) return reply.code(404).send({ message: 'Satuan tidak ditemukan' })
        return result
      } catch (error) {
        if (dbError(error).code === '23505') {
          return reply.code(409).send({ message: 'Nama satuan sudah dipakai' })
        }
        throw error
      }
    },
  )
}
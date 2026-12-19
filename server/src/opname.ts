import { eq, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import { inventoryMovements, productUnits, products } from './schema.ts'

class OpnameError extends Error {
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

const countBody = {
  type: 'object',
  required: ['lines'],
  additionalProperties: false,
  properties: {
    lines: {
      type: 'array',
      minItems: 1,
      maxItems: 5,
      items: {
        type: 'object',
        required: ['unitId', 'qty'],
        additionalProperties: false,
        properties: {
          unitId: { type: 'string', format: 'uuid' },
          qty: { type: 'number', minimum: 0, maximum: 1000000 },
        },
      },
    },
    note: { type: 'string', maxLength: 200 },
  },
}

type CountBody = { lines: { unitId: string; qty: number }[]; note?: string }

function hasMaxDecimals(value: number, decimals: number) {
  const m = 10 ** decimals
  return Math.abs(value * m - Math.round(value * m)) < 1e-6
}

export async function opnameRoutes(app: FastifyInstance) {
  app.post<{ Params: { id: string }; Body: CountBody }>(
    '/api/products/:id/stock-count',
    { schema: { params: idParams, body: countBody }, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const note = request.body.note?.trim() || null

      try {
        const result = await db.transaction(async (tx) => {
          const [product] = await tx.select().from(products).where(eq(products.id, id)).for('update')
          if (!product) throw new OpnameError(404, 'Produk tidak ditemukan')

          const units = await tx.select().from(productUnits).where(eq(productUnits.productId, id))

          // Work in thousandths so the sum has no rounding noise
          let countedMilli = 0
          for (const line of request.body.lines) {
            const unit = units.find((u) => u.id === line.unitId)
            if (!unit) throw new OpnameError(400, 'Satuan tidak cocok dengan produk ini')
            if (!hasMaxDecimals(line.qty, 3)) throw new OpnameError(400, 'Maksimal 3 angka desimal')
            if (!product.allowDecimalQty && !Number.isInteger(line.qty)) {
              throw new OpnameError(400, 'Produk ini hanya boleh jumlah bulat')
            }
            countedMilli += Math.round(line.qty * Number(unit.factor) * 1000)
          }
          if (countedMilli > 99_999_999_999_000) throw new OpnameError(400, 'Jumlah terlalu besar')

          const currentMilli = Math.round(Number(product.stockQty) * 1000)
          const diffMilli = countedMilli - currentMilli

          if (diffMilli === 0) {
            return { changed: false, stockQty: product.stockQty, difference: '0.000' }
          }

          const difference = (diffMilli / 1000).toFixed(3)

          const [movement] = await tx
            .insert(inventoryMovements)
            .values({
              productId: id,
              type: 'opname',
              qty: difference,
              unitCost: product.avgCost,
              refType: null,
              note,
              userId: request.userId,
            })
            .returning({ id: inventoryMovements.id })

          const [updated] = await tx
            .update(products)
            .set({ stockQty: sql`${products.stockQty} + ${difference}::numeric` })
            .where(eq(products.id, id))
            .returning({ stockQty: products.stockQty })

          await writeAudit(
            {
              userId: request.userId,
              action: 'stock.opname',
              entity: 'product',
              entityId: id,
              before: { stockQty: product.stockQty },
              after: { stockQty: updated.stockQty, difference, note },
            },
            tx,
          )

          return { changed: true, stockQty: updated.stockQty, difference, movementId: movement.id }
        })

        return reply.code(result.changed ? 201 : 200).send(result)
      } catch (error) {
        if (error instanceof OpnameError) return reply.code(error.status).send({ message: error.message })
        throw error
      }
    },
  )
}
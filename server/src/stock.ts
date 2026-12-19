import type { FastifyInstance } from 'fastify'
import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from './db.ts'
import { requirePermission } from './auth.ts'
import { writeAudit } from './audit.ts'
import { inventoryMovements, productUnits, products, users } from './schema.ts'

class StockError extends Error {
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

const stockBody = {
  type: 'object',
  required: ['type', 'unitId', 'qty'],
  additionalProperties: false,
  properties: {
    type: { type: 'string', enum: ['opening', 'adjustment', 'damaged', 'expired'] },
    unitId: { type: 'string', format: 'uuid' },
    qty: { type: 'number' },
    unitCost: { type: 'number', minimum: 0 },
    note: { type: 'string', maxLength: 200 },
  },
}

type StockBody = {
  type: 'opening' | 'adjustment' | 'damaged' | 'expired'
  unitId: string
  qty: number
  unitCost?: number
  note?: string
}

function hasMaxDecimals(value: number, decimals: number) {
  const m = 10 ** decimals
  return Math.abs(value * m - Math.round(value * m)) < 1e-6
}

export async function stockRoutes(app: FastifyInstance) {
  app.post(
    '/api/products/:id/stock',
    { preHandler: requirePermission('products.manage'), schema: { params: idParams, body: stockBody } },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const body = request.body as StockBody
      const note = body.note?.trim() || null

      try {
        const result = await db.transaction(async (tx) => {
          // Lock the product row so two requests cannot change stock at the same time
          const [product] = await tx.select().from(products).where(eq(products.id, id)).for('update')
          if (!product) throw new StockError(404, 'Produk tidak ditemukan')

          const [unit] = await tx
            .select()
            .from(productUnits)
            .where(and(eq(productUnits.id, body.unitId), eq(productUnits.productId, id)))
          if (!unit) throw new StockError(400, 'Satuan tidak cocok dengan produk ini')

          // Quantity rules
          if (body.qty === 0) throw new StockError(400, 'Jumlah tidak boleh 0')
          if (body.type !== 'adjustment' && body.qty < 0) {
            throw new StockError(400, 'Jumlah harus lebih dari 0')
          }
          if (!hasMaxDecimals(body.qty, 3)) throw new StockError(400, 'Maksimal 3 angka desimal')
          if (!product.allowDecimalQty && !Number.isInteger(body.qty)) {
            throw new StockError(400, 'Produk ini hanya boleh jumlah bulat')
          }
          if (body.type === 'adjustment' && !note) {
            throw new StockError(400, 'Penyesuaian wajib diberi catatan')
          }

          const factor = Number(unit.factor)
          const baseQty = Math.round(Math.abs(body.qty) * factor * 1000) / 1000
          if (baseQty <= 0) throw new StockError(400, 'Jumlah terlalu kecil')

          const isAdd = body.type === 'opening' || (body.type === 'adjustment' && body.qty > 0)
          const signedQty = isAdd ? baseQty : -baseQty

          const current = Number(product.stockQty)
          if (signedQty < 0 && current + signedQty < -1e-9) {
            throw new StockError(400, 'Stok tidak cukup')
          }

          // Cost per base unit
          let movementCost = product.avgCost
          let costPerBase = 0
          if (body.type === 'opening') {
            if (body.unitCost === undefined) throw new StockError(400, 'Harga beli wajib diisi untuk stok awal')
            costPerBase = Math.round((body.unitCost / factor) * 10000) / 10000
            movementCost = costPerBase.toFixed(4)
          }

          const [movement] = await tx
            .insert(inventoryMovements)
            .values({
              productId: id,
              type: body.type,
              qty: signedQty.toFixed(3),
              unitCost: movementCost,
              refType: null,
              note,
              userId: request.userId,
            })
            .returning({ id: inventoryMovements.id })

          const qtyStr = baseQty.toFixed(3)
          const costStr = costPerBase.toFixed(4)

          const [updated] =
            body.type === 'opening'
              ? await tx
                  .update(products)
                  .set({
                    stockQty: sql`${products.stockQty} + ${qtyStr}::numeric`,
                    avgCost: sql`case
                      when ${products.stockQty} <= 0 then round(${costStr}::numeric, 4)
                      else round((${products.stockQty} * ${products.avgCost} + ${qtyStr}::numeric * ${costStr}::numeric)
                                 / (${products.stockQty} + ${qtyStr}::numeric), 4)
                    end`,
                  })
                  .where(eq(products.id, id))
                  .returning({ stockQty: products.stockQty })
              : await tx
                  .update(products)
                  .set({ stockQty: sql`${products.stockQty} + ${signedQty.toFixed(3)}::numeric` })
                  .where(eq(products.id, id))
                  .returning({ stockQty: products.stockQty })

          await writeAudit(
            {
              userId: request.userId,
              action: `stock.${body.type}`,
              entity: 'product',
              entityId: id,
              before: { stockQty: product.stockQty },
              after: { stockQty: updated.stockQty, qtyBase: signedQty, note },
            },
            tx,
          )

          return { stockQty: updated.stockQty, movementId: movement.id }
        })

        return reply.code(201).send(result)
      } catch (error) {
        if (error instanceof StockError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )

  // Latest 100 movements of one product (owner only)
  app.get(
    '/api/products/:id/movements',
    { preHandler: requirePermission('products.manage'), schema: { params: idParams } },
    async (request) => {
      const { id } = request.params as { id: string }
      return db
        .select({
          id: inventoryMovements.id,
          type: inventoryMovements.type,
          qty: inventoryMovements.qty,
          unitCost: inventoryMovements.unitCost,
          note: inventoryMovements.note,
          username: users.username,
          createdAt: inventoryMovements.createdAt,
        })
        .from(inventoryMovements)
        .innerJoin(users, eq(users.id, inventoryMovements.userId))
        .where(eq(inventoryMovements.productId, id))
        .orderBy(desc(inventoryMovements.createdAt))
        .limit(100)
    },
  )
}
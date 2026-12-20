import { and, asc, eq, ilike, inArray, or, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import {
  customers,
  priceTiers,
  productBarcodes,
  productUnitPrices,
  productUnits,
  products,
} from './schema.ts'

const searchSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      q: { type: 'string', maxLength: 100 },
      customerId: { type: 'string', format: 'uuid' },
    },
  },
}

export default async function posProductRoutes(app: FastifyInstance) {
  // Product search for the cashier: by name, SKU or exact barcode.
  // Prices follow the customer's price tier and fall back to the default tier (Eceran).
  // The purchase cost is never returned.
  app.get<{ Querystring: { q?: string; customerId?: string } }>(
    '/api/pos/products',
    { schema: searchSchema, preHandler: requirePermission('pos.use') },
    async (request, reply) => {
      const q = (request.query.q ?? '').trim()

      const [defaultTier] = await db.select().from(priceTiers).where(eq(priceTiers.isDefault, true))
      if (!defaultTier) return reply.code(500).send({ error: 'Tingkat harga bawaan belum ada' })

      let tier = defaultTier
      if (request.query.customerId) {
        const [customer] = await db
          .select({ isActive: customers.isActive, tierId: customers.priceTierId })
          .from(customers)
          .where(eq(customers.id, request.query.customerId))
        if (!customer) return reply.code(404).send({ error: 'Pelanggan tidak ditemukan' })
        if (!customer.isActive) return reply.code(400).send({ error: 'Pelanggan tidak aktif' })
        const [found] = await db.select().from(priceTiers).where(eq(priceTiers.id, customer.tierId))
        if (found) tier = found
      }

      // Escape the characters that mean something in LIKE
      const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
      const found = await db
        .select({
          id: products.id,
          sku: products.sku,
          name: products.name,
          baseUnit: products.baseUnit,
          allowDecimalQty: products.allowDecimalQty,
          stockQty: products.stockQty,
        })
        .from(products)
        .where(
          and(
            eq(products.isActive, true),
            q === ''
              ? undefined
              : or(
                  ilike(products.name, pattern),
                  ilike(products.sku, pattern),
                  sql`exists (
                    select 1 from product_barcodes b
                    join product_units u on u.id = b.product_unit_id
                    where u.product_id = ${products.id} and b.barcode = ${q}
                  )`,
                ),
          ),
        )
        .orderBy(asc(products.name))
        .limit(30)

      if (found.length === 0) return { tier: { id: tier.id, name: tier.name }, products: [] }

      const ids = found.map((p) => p.id)
      const units = await db
        .select()
        .from(productUnits)
        .where(and(inArray(productUnits.productId, ids), eq(productUnits.isActive, true)))
        .orderBy(asc(productUnits.factor))
      const unitIds = units.map((u) => u.id)

      const prices = unitIds.length
        ? await db
            .select()
            .from(productUnitPrices)
            .where(
              and(
                inArray(productUnitPrices.productUnitId, unitIds),
                inArray(productUnitPrices.priceTierId, [tier.id, defaultTier.id]),
              ),
            )
        : []
      const barcodes = unitIds.length
        ? await db.select().from(productBarcodes).where(inArray(productBarcodes.productUnitId, unitIds))
        : []

      const priceOf = (unitId: string, tierId: string) =>
        prices.find((p) => p.productUnitId === unitId && p.priceTierId === tierId)?.price ?? null

      const result = found.map((product) => {
        const productUnitsList = units
          .filter((u) => u.productId === product.id)
          .map((u) => {
            const tierPrice = priceOf(u.id, tier.id)
            const fallback = tierPrice === null ? priceOf(u.id, defaultTier.id) : null
            return {
              id: u.id,
              name: u.name,
              factor: u.factor,
              isBase: u.isBase,
              price: tierPrice ?? fallback,
              // Which tier the price came from, empty when the unit has no price
              priceTier: tierPrice !== null ? tier.name : fallback !== null ? defaultTier.name : null,
              barcodes: barcodes.filter((b) => b.productUnitId === u.id).map((b) => b.barcode),
            }
          })
        const matched = q === '' ? undefined : productUnitsList.find((u) => u.barcodes.includes(q))
        return { ...product, matchedUnitId: matched?.id ?? null, units: productUnitsList }
      })

      return { tier: { id: tier.id, name: tier.name }, products: result }
    },
  )
}

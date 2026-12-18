import { asc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import {
  priceHistory,
  priceTiers,
  productBarcodes,
  productUnitPrices,
  productUnits,
  products,
} from './schema.ts'

type UnitInput = {
  name: string
  factor: number
  retailPrice: number
  wholesalePrice?: number
  barcodes?: string[]
}

type ProductInput = {
  sku: string
  name: string
  categoryId?: string
  allowDecimalQty?: boolean
  minStock?: number
  units: UnitInput[]
}

const unitSchema = {
  type: 'object',
  required: ['name', 'factor', 'retailPrice'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 30 },
    factor: { type: 'number', exclusiveMinimum: 0, maximum: 1000000 },
    retailPrice: { type: 'number', minimum: 0, maximum: 9999999999 },
    wholesalePrice: { type: 'number', minimum: 0, maximum: 9999999999 },
    barcodes: { type: 'array', maxItems: 5, items: { type: 'string', minLength: 1, maxLength: 50 } },
  },
}

const createSchema = {
  body: {
    type: 'object',
    required: ['sku', 'name', 'units'],
    additionalProperties: false,
    properties: {
      sku: { type: 'string', minLength: 1, maxLength: 40 },
      name: { type: 'string', minLength: 1, maxLength: 100 },
      categoryId: { type: 'string', format: 'uuid' },
      allowDecimalQty: { type: 'boolean' },
      minStock: { type: 'number', minimum: 0, maximum: 1000000000 },
      units: { type: 'array', minItems: 1, maxItems: 10, items: unitSchema },
    },
  },
}

function hasMaxDecimals(value: number, decimals: number) {
  const scaled = value * 10 ** decimals
  return Math.abs(scaled - Math.round(scaled)) < 1e-6
}

// Returns an error message, or null when the input is valid
function validate(input: ProductInput): string | null {
  if (!input.sku.trim()) return 'SKU wajib diisi'
  if (!input.name.trim()) return 'Nama produk wajib diisi'

  const names = input.units.map((unit) => unit.name.trim().toLowerCase())
  if (names.some((name) => !name)) return 'Nama satuan wajib diisi'
  if (new Set(names).size !== names.length) return 'Nama satuan tidak boleh kembar'
  if (input.units.filter((unit) => unit.factor === 1).length !== 1) {
    return 'Harus ada tepat satu satuan dasar (faktor 1)'
  }

  for (const unit of input.units) {
    if (!hasMaxDecimals(unit.factor, 3)) return 'Faktor maksimal 3 angka desimal'
    if (!input.allowDecimalQty && !Number.isInteger(unit.factor)) {
      return 'Barang ini tidak boleh desimal, jadi faktor satuan harus bilangan bulat'
    }
    if (!hasMaxDecimals(unit.retailPrice, 2)) return 'Harga maksimal 2 angka desimal'
    if (unit.wholesalePrice !== undefined && !hasMaxDecimals(unit.wholesalePrice, 2)) {
      return 'Harga maksimal 2 angka desimal'
    }
  }

  const barcodes = input.units.flatMap((unit) => (unit.barcodes ?? []).map((code) => code.trim()))
  if (barcodes.some((code) => !code)) return 'Barcode tidak boleh kosong'
  if (new Set(barcodes).size !== barcodes.length) return 'Ada barcode yang kembar di permintaan ini'
  return null
}

function dbError(error: unknown) {
  return (error as { cause?: { code?: string; constraint?: string } }).cause ?? {}
}

export async function productRoutes(app: FastifyInstance) {
  app.get('/api/products', { preHandler: requirePermission('products.view') }, async () => {
    // avg_cost is deliberately not selected: costs need the costs.view permission
    const productRows = await db
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        categoryId: products.categoryId,
        baseUnit: products.baseUnit,
        allowDecimalQty: products.allowDecimalQty,
        stockQty: products.stockQty,
        minStock: products.minStock,
        isActive: products.isActive,
      })
      .from(products)
      .orderBy(asc(products.name))

    const unitRows = await db.select().from(productUnits).orderBy(asc(productUnits.factor))
    const priceRows = await db
      .select({
        productUnitId: productUnitPrices.productUnitId,
        tier: priceTiers.name,
        price: productUnitPrices.price,
      })
      .from(productUnitPrices)
      .innerJoin(priceTiers, eq(productUnitPrices.priceTierId, priceTiers.id))
    const barcodeRows = await db.select().from(productBarcodes)

    return productRows.map((product) => ({
      ...product,
      units: unitRows
        .filter((unit) => unit.productId === product.id)
        .map((unit) => ({
          id: unit.id,
          name: unit.name,
          factor: unit.factor,
          isBase: unit.isBase,
          isActive: unit.isActive,
          prices: Object.fromEntries(
            priceRows.filter((row) => row.productUnitId === unit.id).map((row) => [row.tier, row.price]),
          ),
          barcodes: barcodeRows.filter((row) => row.productUnitId === unit.id).map((row) => row.barcode),
        })),
    }))
  })

  app.post<{ Body: ProductInput }>(
    '/api/products',
    { schema: createSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const input = request.body
      const problem = validate(input)
      if (problem) return reply.code(400).send({ message: problem })

      const tiers = await db.select().from(priceTiers)
      const retailTier = tiers.find((tier) => tier.isDefault)
      const wholesaleTier = tiers.find((tier) => tier.name.toLowerCase() === 'grosir')
      if (!retailTier || !wholesaleTier) {
        return reply.code(500).send({ message: 'Tingkat harga belum ada. Jalankan "npm run seed".' })
      }

      try {
        const product = await db.transaction(async (tx) => {
          const base = input.units.find((unit) => unit.factor === 1)!

          const [created] = await tx
            .insert(products)
            .values({
              sku: input.sku.trim(),
              name: input.name.trim(),
              categoryId: input.categoryId,
              baseUnit: base.name.trim(),
              allowDecimalQty: input.allowDecimalQty ?? false,
              minStock: String(input.minStock ?? 0),
            })
            .returning({ id: products.id, sku: products.sku, name: products.name, baseUnit: products.baseUnit })

          const createdUnits: { id: string; name: string; factor: number }[] = []

          for (const unit of input.units) {
            const [savedUnit] = await tx
              .insert(productUnits)
              .values({
                productId: created.id,
                name: unit.name.trim(),
                factor: String(unit.factor),
                isBase: unit.factor === 1,
              })
              .returning({ id: productUnits.id, name: productUnits.name })

            const prices = [{ tierId: retailTier.id, price: unit.retailPrice }]
            if (unit.wholesalePrice !== undefined) {
              prices.push({ tierId: wholesaleTier.id, price: unit.wholesalePrice })
            }
            await tx.insert(productUnitPrices).values(
              prices.map((row) => ({
                productUnitId: savedUnit.id,
                priceTierId: row.tierId,
                price: String(row.price),
              })),
            )
            await tx.insert(priceHistory).values(
              prices.map((row) => ({
                productUnitId: savedUnit.id,
                priceTierId: row.tierId,
                newPrice: String(row.price),
                userId: request.userId,
              })),
            )

            const codes = (unit.barcodes ?? []).map((code) => code.trim())
            if (codes.length > 0) {
              await tx
                .insert(productBarcodes)
                .values(codes.map((barcode) => ({ barcode, productUnitId: savedUnit.id })))
            }
            createdUnits.push({ ...savedUnit, factor: unit.factor })
          }

          await writeAudit(
            {
              userId: request.userId,
              action: 'product.create',
              entity: 'product',
              entityId: created.id,
              after: { product: created, units: createdUnits },
            },
            tx,
          )
          return created
        })

        return reply.code(201).send(product)
      } catch (error) {
        const cause = dbError(error)
        if (cause.code === '23505') {
          const constraint = cause.constraint ?? ''
          if (constraint.includes('sku')) return reply.code(409).send({ message: 'SKU sudah dipakai' })
          if (constraint.includes('barcode')) return reply.code(409).send({ message: 'Barcode sudah dipakai' })
          return reply.code(409).send({ message: 'Data sudah ada' })
        }
        if (cause.code === '23503') return reply.code(400).send({ message: 'Kategori tidak ditemukan' })
        throw error
      }
    },
  )
}
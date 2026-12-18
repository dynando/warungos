import { and, asc, eq } from 'drizzle-orm'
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

type ProductUpdate = {
    sku?: string
    name?: string
    categoryId?: string | null
    minStock?: number
    isActive?: boolean
  }
  
  // avg_cost is deliberately left out
  const productColumns = {
    id: products.id,
    sku: products.sku,
    name: products.name,
    categoryId: products.categoryId,
    baseUnit: products.baseUnit,
    allowDecimalQty: products.allowDecimalQty,
    minStock: products.minStock,
    isActive: products.isActive,
  }
  
  const idParams = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } }
  
  const updateSchema = {
    params: idParams,
    body: {
      type: 'object',
      minProperties: 1,
      additionalProperties: false,
      properties: {
        sku: { type: 'string', minLength: 1, maxLength: 40 },
        name: { type: 'string', minLength: 1, maxLength: 100 },
        categoryId: { type: ['string', 'null'], format: 'uuid' },
        minStock: { type: 'number', minimum: 0, maximum: 1000000000 },
        isActive: { type: 'boolean' },
      },
    },
  }
  
  const priceSchema = {
    params: idParams,
    body: {
      type: 'object',
      minProperties: 1,
      additionalProperties: false,
      properties: {
        retailPrice: { type: 'number', minimum: 0, maximum: 9999999999 },
        wholesalePrice: { type: 'number', minimum: 0, maximum: 9999999999 },
      },
    },
  }

  const barcodeAddSchema = {
    params: idParams,
    body: {
      type: 'object',
      required: ['barcode'],
      additionalProperties: false,
      properties: { barcode: { type: 'string', minLength: 1, maxLength: 50 } },
    },
  }
  
  const barcodeRemoveSchema = {
    params: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        barcode: { type: 'string', minLength: 1, maxLength: 50 },
      },
    },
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

  app.patch<{ Params: { id: string }; Body: ProductUpdate }>(
    '/api/products/:id',
    { schema: updateSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const body = request.body
      const sku = body.sku?.trim()
      const name = body.name?.trim()
      if (sku === '' || name === '') return reply.code(400).send({ message: 'SKU dan nama tidak boleh kosong' })

      try {
        const product = await db.transaction(async (tx) => {
          const [before] = await tx.select(productColumns).from(products).where(eq(products.id, id)).for('update')
          if (!before) return null

          const [after] = await tx
            .update(products)
            .set({
              sku,
              name,
              categoryId: body.categoryId,
              minStock: body.minStock === undefined ? undefined : String(body.minStock),
              isActive: body.isActive,
            })
            .where(eq(products.id, id))
            .returning(productColumns)

          await writeAudit(
            { userId: request.userId, action: 'product.update', entity: 'product', entityId: id, before, after },
            tx,
          )
          return after
        })

        if (!product) return reply.code(404).send({ message: 'Produk tidak ditemukan' })
        return product
      } catch (error) {
        const cause = dbError(error)
        if (cause.code === '23505') return reply.code(409).send({ message: 'SKU sudah dipakai' })
        if (cause.code === '23503') return reply.code(400).send({ message: 'Kategori tidak ditemukan' })
        throw error
      }
    },
  )

  app.put<{ Params: { id: string }; Body: { retailPrice?: number; wholesalePrice?: number } }>(
    '/api/product-units/:id/prices',
    { schema: priceSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const { retailPrice, wholesalePrice } = request.body
      if (
        (retailPrice !== undefined && !hasMaxDecimals(retailPrice, 2)) ||
        (wholesalePrice !== undefined && !hasMaxDecimals(wholesalePrice, 2))
      ) {
        return reply.code(400).send({ message: 'Harga maksimal 2 angka desimal' })
      }

      const tiers = await db.select().from(priceTiers)
      const retailTier = tiers.find((tier) => tier.isDefault)
      const wholesaleTier = tiers.find((tier) => tier.name.toLowerCase() === 'grosir')
      if (!retailTier || !wholesaleTier) {
        return reply.code(500).send({ message: 'Tingkat harga belum ada. Jalankan "npm run seed".' })
      }

      const wanted: { tierId: string; tier: string; price: number }[] = []
      if (retailPrice !== undefined) wanted.push({ tierId: retailTier.id, tier: retailTier.name, price: retailPrice })
      if (wholesalePrice !== undefined) {
        wanted.push({ tierId: wholesaleTier.id, tier: wholesaleTier.name, price: wholesalePrice })
      }

      const changed = await db.transaction(async (tx) => {
        const [unit] = await tx
          .select({ id: productUnits.id })
          .from(productUnits)
          .where(eq(productUnits.id, id))
          .for('update')
        if (!unit) return null

        const results: { tier: string; oldPrice: string | null; newPrice: string }[] = []

        for (const item of wanted) {
          const match = and(eq(productUnitPrices.productUnitId, id), eq(productUnitPrices.priceTierId, item.tierId))
          const [existing] = await tx.select().from(productUnitPrices).where(match).for('update')
          // Nothing to do when the price is the same
          if (existing && Number(existing.price) === item.price) continue

          const newPrice = item.price.toFixed(2)
          if (existing) {
            await tx.update(productUnitPrices).set({ price: newPrice }).where(match)
          } else {
            await tx
              .insert(productUnitPrices)
              .values({ productUnitId: id, priceTierId: item.tierId, price: newPrice })
          }
          await tx.insert(priceHistory).values({
            productUnitId: id,
            priceTierId: item.tierId,
            oldPrice: existing?.price ?? null,
            newPrice,
            userId: request.userId,
          })
          results.push({ tier: item.tier, oldPrice: existing?.price ?? null, newPrice })
        }

        if (results.length > 0) {
          await writeAudit(
            {
              userId: request.userId,
              action: 'price.update',
              entity: 'product_unit',
              entityId: id,
              after: { changes: results },
            },
            tx,
          )
        }
        return results
      })

      if (!changed) return reply.code(404).send({ message: 'Satuan tidak ditemukan' })
      return { changed }
    },
  )

  app.post<{ Params: { id: string }; Body: { barcode: string } }>(
    '/api/product-units/:id/barcodes',
    { schema: barcodeAddSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const barcode = request.body.barcode.trim()
      if (!barcode) return reply.code(400).send({ message: 'Barcode tidak boleh kosong' })

      try {
        const created = await db.transaction(async (tx) => {
          const [unit] = await tx.select({ id: productUnits.id }).from(productUnits).where(eq(productUnits.id, id))
          if (!unit) return null

          const [saved] = await tx
            .insert(productBarcodes)
            .values({ barcode, productUnitId: id })
            .returning({ barcode: productBarcodes.barcode })
          await writeAudit(
            { userId: request.userId, action: 'barcode.add', entity: 'product_unit', entityId: id, after: saved },
            tx,
          )
          return saved
        })

        if (!created) return reply.code(404).send({ message: 'Satuan tidak ditemukan' })
        return reply.code(201).send(created)
      } catch (error) {
        if (dbError(error).code === '23505') return reply.code(409).send({ message: 'Barcode sudah dipakai' })
        throw error
      }
    },
  )

  app.delete<{ Params: { id: string; barcode: string } }>(
    '/api/product-units/:id/barcodes/:barcode',
    { schema: barcodeRemoveSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id, barcode } = request.params

      const removed = await db.transaction(async (tx) => {
        const [row] = await tx
          .delete(productBarcodes)
          .where(and(eq(productBarcodes.productUnitId, id), eq(productBarcodes.barcode, barcode)))
          .returning({ barcode: productBarcodes.barcode })
        if (row) {
          await writeAudit(
            { userId: request.userId, action: 'barcode.remove', entity: 'product_unit', entityId: id, before: row },
            tx,
          )
        }
        return row
      })

      if (!removed) return reply.code(404).send({ message: 'Barcode tidak ditemukan' })
      return { status: 'ok' }
    },
  )

  app.post<{ Params: { id: string }; Body: UnitInput }>(
    '/api/products/:id/units',
    { schema: { params: idParams, body: unitSchema }, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const input = request.body
      const unitName = input.name.trim()
      const codes = (input.barcodes ?? []).map((code) => code.trim())

      if (!unitName) return reply.code(400).send({ message: 'Nama satuan wajib diisi' })
      if (input.factor === 1) return reply.code(400).send({ message: 'Faktor 1 sudah dipakai satuan dasar' })
      if (!hasMaxDecimals(input.factor, 3)) return reply.code(400).send({ message: 'Faktor maksimal 3 angka desimal' })
      if (
        !hasMaxDecimals(input.retailPrice, 2) ||
        (input.wholesalePrice !== undefined && !hasMaxDecimals(input.wholesalePrice, 2))
      ) {
        return reply.code(400).send({ message: 'Harga maksimal 2 angka desimal' })
      }
      if (codes.some((code) => !code)) return reply.code(400).send({ message: 'Barcode tidak boleh kosong' })
      if (new Set(codes).size !== codes.length) {
        return reply.code(400).send({ message: 'Ada barcode yang kembar di permintaan ini' })
      }

      const [product] = await db
        .select({ id: products.id, allowDecimalQty: products.allowDecimalQty })
        .from(products)
        .where(eq(products.id, id))
      if (!product) return reply.code(404).send({ message: 'Produk tidak ditemukan' })
      if (!product.allowDecimalQty && !Number.isInteger(input.factor)) {
        return reply.code(400).send({ message: 'Barang ini tidak boleh desimal, jadi faktor satuan harus bilangan bulat' })
      }

      const tiers = await db.select().from(priceTiers)
      const retailTier = tiers.find((tier) => tier.isDefault)
      const wholesaleTier = tiers.find((tier) => tier.name.toLowerCase() === 'grosir')
      if (!retailTier || !wholesaleTier) {
        return reply.code(500).send({ message: 'Tingkat harga belum ada. Jalankan "npm run seed".' })
      }

      try {
        const unit = await db.transaction(async (tx) => {
          const [saved] = await tx
            .insert(productUnits)
            .values({ productId: id, name: unitName, factor: String(input.factor), isBase: false })
            .returning({ id: productUnits.id, name: productUnits.name })

          const prices = [{ tierId: retailTier.id, price: input.retailPrice }]
          if (input.wholesalePrice !== undefined) {
            prices.push({ tierId: wholesaleTier.id, price: input.wholesalePrice })
          }
          await tx.insert(productUnitPrices).values(
            prices.map((row) => ({ productUnitId: saved.id, priceTierId: row.tierId, price: String(row.price) })),
          )
          await tx.insert(priceHistory).values(
            prices.map((row) => ({
              productUnitId: saved.id,
              priceTierId: row.tierId,
              newPrice: String(row.price),
              userId: request.userId,
            })),
          )
          if (codes.length > 0) {
            await tx.insert(productBarcodes).values(codes.map((barcode) => ({ barcode, productUnitId: saved.id })))
          }

          await writeAudit(
            {
              userId: request.userId,
              action: 'unit.add',
              entity: 'product',
              entityId: id,
              after: { unit: saved, factor: input.factor, barcodes: codes },
            },
            tx,
          )
          return saved
        })

        return reply.code(201).send(unit)
      } catch (error) {
        const cause = dbError(error)
        if (cause.code === '23505') {
          const constraint = cause.constraint ?? ''
          if (constraint.includes('barcode')) return reply.code(409).send({ message: 'Barcode sudah dipakai' })
          if (constraint.includes('name')) return reply.code(409).send({ message: 'Nama satuan sudah dipakai' })
          return reply.code(409).send({ message: 'Data sudah ada' })
        }
        throw error
      }
    },
  )
}
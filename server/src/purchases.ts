import { asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import {
  inventoryMovements,
  productUnits,
  products,
  purchaseItems,
  purchases,
  supplierPayables,
  suppliers,
  users,
} from './schema.ts'

class PurchaseError extends Error {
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

const itemSchema = {
  type: 'object',
  required: ['unitId', 'qty', 'unitCost'],
  additionalProperties: false,
  properties: {
    unitId: { type: 'string', format: 'uuid' },
    qty: { type: 'number', exclusiveMinimum: 0, maximum: 100000 },
    // Base units in one purchase unit, only for this purchase (for example a 25 kg sack)
    factor: { type: 'number', exclusiveMinimum: 0, maximum: 1000000 },
    // Price per purchase unit (for example per karung)
    unitCost: { type: 'number', minimum: 0, maximum: 1000000000 },
  },
}

const createSchema = {
  body: {
    type: 'object',
    required: ['supplierId', 'paymentType', 'items'],
    additionalProperties: false,
    properties: {
      supplierId: { type: 'string', format: 'uuid' },
      purchaseDate: { type: 'string', format: 'date' },
      supplierInvoice: { type: 'string', maxLength: 50 },
      paymentType: { type: 'string', enum: ['cash', 'credit'] },
      // Only for credit purchases
      dueDate: { type: 'string', format: 'date' },
      note: { type: 'string', maxLength: 200 },
      items: { type: 'array', minItems: 1, maxItems: 50, items: itemSchema },
    },
  },
}

type CreateBody = {
  supplierId: string
  purchaseDate?: string
  supplierInvoice?: string
  paymentType: 'cash' | 'credit'
  dueDate?: string
  note?: string
  items: { unitId: string; qty: number; factor?: number; unitCost: number }[]
}

// Turns a number into whole units of 10^-decimals, or null if it has more decimals than allowed
function scaled(value: number, decimals: number): bigint | null {
  const m = 10 ** decimals
  const rounded = Math.round(value * m)
  if (Math.abs(value * m - rounded) > 1e-6) return null
  return BigInt(rounded)
}

function fixed(value: bigint, decimals: number) {
  const m = 10n ** BigInt(decimals)
  return `${value / m}.${(value % m).toString().padStart(decimals, '0')}`
}

function todayInJakarta() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

type Line = {
  productId: string
  productName: string
  unitId: string
  qtyStr: string
  factorStr: string
  unitCostStr: string
  lineTotalStr: string
  costPerBaseStr: string
  baseQtyStr: string
  lineCents: bigint
}

export async function purchaseRoutes(app: FastifyInstance) {
  app.post<{ Body: CreateBody }>(
    '/api/purchases',
    { schema: createSchema, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const body = request.body
      const note = body.note?.trim() || null
      const invoice = body.supplierInvoice?.trim() || null
      const purchaseDate = body.purchaseDate ?? todayInJakarta()

      try {
        if (body.paymentType === 'cash' && body.dueDate) {
          throw new PurchaseError(400, 'Jatuh tempo hanya untuk pembelian tempo')
        }
        if (body.dueDate && body.dueDate < purchaseDate) {
          throw new PurchaseError(400, 'Jatuh tempo tidak boleh sebelum tanggal pembelian')
        }
        if (purchaseDate > todayInJakarta()) throw new PurchaseError(400, 'Tanggal pembelian tidak boleh di masa depan')

        const result = await db.transaction(async (tx) => {
          const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, body.supplierId))
          if (!supplier) throw new PurchaseError(400, 'Pemasok tidak ditemukan')
          if (!supplier.isActive) throw new PurchaseError(400, 'Pemasok sudah diarsipkan')

          // Load every unit with its product
          const unitIds = [...new Set(body.items.map((item) => item.unitId))]
          const rows = await tx
            .select({ unit: productUnits, product: products })
            .from(productUnits)
            .innerJoin(products, eq(products.id, productUnits.productId))
            .where(inArray(productUnits.id, unitIds))

          // Validate and calculate every line before touching any stock
          const lines: Line[] = []
          let totalCents = 0n
          for (const item of body.items) {
            const row = rows.find((r) => r.unit.id === item.unitId)
            if (!row) throw new PurchaseError(400, 'Satuan tidak ditemukan')
            const { unit, product } = row
            if (!product.isActive) throw new PurchaseError(400, `Produk ${product.name} sudah diarsipkan`)

            const qtyMilli = scaled(item.qty, 3)
            if (qtyMilli === null || qtyMilli <= 0n) throw new PurchaseError(400, 'Jumlah maksimal 3 angka desimal')
            const costCents = scaled(item.unitCost, 2)
            if (costCents === null) throw new PurchaseError(400, 'Harga maksimal 2 angka desimal')
            const factorMilli = scaled(item.factor ?? Number(unit.factor), 3)
            if (factorMilli === null || factorMilli <= 0n) throw new PurchaseError(400, 'Isi satuan maksimal 3 angka desimal')
            if (unit.isBase && factorMilli !== 1000n) {
              throw new PurchaseError(400, `Satuan dasar ${unit.name} selalu berisi 1`)
            }

            // Quantity in the base unit, rounded to 3 decimals
            const baseMilli = (qtyMilli * factorMilli + 500n) / 1000n
            if (baseMilli <= 0n) throw new PurchaseError(400, 'Jumlah terlalu kecil')
            if (!product.allowDecimalQty && (qtyMilli % 1000n !== 0n || baseMilli % 1000n !== 0n)) {
              throw new PurchaseError(400, `Produk ${product.name} hanya boleh jumlah bulat`)
            }

            const lineCents = (qtyMilli * costCents + 500n) / 1000n
            // Cost per base unit with 4 decimals, rounded half up
            const costPerBase = (costCents * 200000n + factorMilli) / (2n * factorMilli)

            totalCents += lineCents
            lines.push({
              productId: product.id,
              productName: product.name,
              unitId: unit.id,
              qtyStr: fixed(qtyMilli, 3),
              factorStr: fixed(factorMilli, 3),
              unitCostStr: fixed(costCents, 2),
              lineTotalStr: fixed(lineCents, 2),
              costPerBaseStr: fixed(costPerBase, 4),
              baseQtyStr: fixed(baseMilli, 3),
              lineCents,
            })
          }
          if (totalCents > 99999999999999n) throw new PurchaseError(400, 'Total pembelian terlalu besar')
          if (body.paymentType === 'credit' && totalCents <= 0n) {
            throw new PurchaseError(400, 'Total pembelian tempo harus lebih dari 0')
          }

          // Lock all products in a fixed order so two purchases cannot block each other
          const productIds = [...new Set(lines.map((line) => line.productId))]
          await tx
            .select({ id: products.id })
            .from(products)
            .where(inArray(products.id, productIds))
            .orderBy(asc(products.id))
            .for('update')

          const sequence = await tx.execute(sql`select nextval('purchase_number_seq')::text as n`)
          const number = `PB-${String((sequence.rows[0] as { n: string }).n).padStart(6, '0')}`

          const [purchase] = await tx
            .insert(purchases)
            .values({
              number,
              supplierId: body.supplierId,
              purchaseDate,
              supplierInvoice: invoice,
              paymentType: body.paymentType,
              total: fixed(totalCents, 2),
              note,
              userId: request.userId,
            })
            .returning({ id: purchases.id, number: purchases.number, total: purchases.total })

          // A credit purchase creates the amount owed to the supplier
          if (body.paymentType === 'credit') {
            await tx.insert(supplierPayables).values({
              purchaseId: purchase.id,
              supplierId: body.supplierId,
              amount: purchase.total,
              dueDate: body.dueDate ?? null,
            })
          }

          // Lines run one after another so the average cost builds up correctly
          for (const line of lines) {
            await tx.insert(purchaseItems).values({
              purchaseId: purchase.id,
              productId: line.productId,
              productUnitId: line.unitId,
              qty: line.qtyStr,
              factor: line.factorStr,
              unitCost: line.unitCostStr,
              lineTotal: line.lineTotalStr,
              costPerBase: line.costPerBaseStr,
            })

            await tx.insert(inventoryMovements).values({
              productId: line.productId,
              type: 'purchase',
              qty: line.baseQtyStr,
              unitCost: line.costPerBaseStr,
              refType: 'purchase',
              refId: purchase.id,
              userId: request.userId,
            })

            await tx
              .update(products)
              .set({
                stockQty: sql`${products.stockQty} + ${line.baseQtyStr}::numeric`,
                avgCost: sql`case
                  when ${products.stockQty} <= 0 then round(${line.costPerBaseStr}::numeric, 4)
                  else round((${products.stockQty} * ${products.avgCost} + ${line.baseQtyStr}::numeric * ${line.costPerBaseStr}::numeric)
                             / (${products.stockQty} + ${line.baseQtyStr}::numeric), 4)
                end`,
              })
              .where(eq(products.id, line.productId))
          }

          await writeAudit(
            {
              userId: request.userId,
              action: 'purchase.create',
              entity: 'purchase',
              entityId: purchase.id,
              after: {
                number,
                supplierId: body.supplierId,
                paymentType: body.paymentType,
                total: purchase.total,
                lines: lines.length,
              },
            },
            tx,
          )

          return {
            id: purchase.id,
            number: purchase.number,
            total: purchase.total,
            paymentType: body.paymentType,
            lines: lines.length,
          }
        })

        return reply.code(201).send(result)
      } catch (error) {
        if (error instanceof PurchaseError) return reply.code(error.status).send({ message: error.message })
        throw error
      }
    },
  )

  app.get('/api/purchases', { preHandler: requirePermission('products.manage') }, async () => {
    return db
      .select({
        id: purchases.id,
        number: purchases.number,
        purchaseDate: purchases.purchaseDate,
        supplierName: suppliers.name,
        supplierInvoice: purchases.supplierInvoice,
        paymentType: purchases.paymentType,
        total: purchases.total,
        status: purchases.status,
        createdAt: purchases.createdAt,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .orderBy(desc(purchases.createdAt))
      .limit(100)
  })

  app.get<{ Params: { id: string } }>(
    '/api/purchases/:id',
    { schema: { params: idParams }, preHandler: requirePermission('products.manage') },
    async (request, reply) => {
      const { id } = request.params
      const [header] = await db
        .select({
          id: purchases.id,
          number: purchases.number,
          purchaseDate: purchases.purchaseDate,
          supplierName: suppliers.name,
          supplierInvoice: purchases.supplierInvoice,
          paymentType: purchases.paymentType,
          total: purchases.total,
          status: purchases.status,
          note: purchases.note,
          username: users.username,
          createdAt: purchases.createdAt,
        })
        .from(purchases)
        .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
        .innerJoin(users, eq(users.id, purchases.userId))
        .where(eq(purchases.id, id))
      if (!header) return reply.code(404).send({ message: 'Pembelian tidak ditemukan' })

      const items = await db
        .select({
          id: purchaseItems.id,
          productName: products.name,
          unitName: productUnits.name,
          baseUnit: products.baseUnit,
          qty: purchaseItems.qty,
          factor: purchaseItems.factor,
          unitCost: purchaseItems.unitCost,
          lineTotal: purchaseItems.lineTotal,
          costPerBase: purchaseItems.costPerBase,
        })
        .from(purchaseItems)
        .innerJoin(products, eq(products.id, purchaseItems.productId))
        .innerJoin(productUnits, eq(productUnits.id, purchaseItems.productUnitId))
        .where(eq(purchaseItems.purchaseId, id))

      return { ...header, items }
    },
  )
}

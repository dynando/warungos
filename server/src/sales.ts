import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from './audit.ts'
import { requirePermission } from './auth.ts'
import { db } from './db.ts'
import {
  cashShifts,
  customerReceivables,
  customers,
  inventoryMovements,
  priceTiers,
  productUnitPrices,
  productUnits,
  products,
  saleItems,
  receivablePayments,
  saleRefunds,
  salePayments,
  sales,
  users,
} from './schema.ts'

class SaleError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const itemSchema = {
  type: 'object',
  required: ['unitId', 'qty'],
  additionalProperties: false,
  properties: {
    unitId: { type: 'string', format: 'uuid' },
    qty: { type: 'number', exclusiveMinimum: 0, maximum: 100000 },
    // Selling by amount (for example Rp5.000 of sugar): the exact amount paid for this line
    amount: { type: 'number', exclusiveMinimum: 0, maximum: 1000000000 },
  },
}

const paymentSchema = {
  type: 'object',
  required: ['method', 'amount'],
  additionalProperties: false,
  properties: {
    method: { type: 'string', enum: ['cash', 'qris'] },
    // The part of the sale paid this way
    amount: { type: 'number', exclusiveMinimum: 0, maximum: 100000000000 },
    // Cash handed over by the customer (cash only), the change is tendered - amount
    tendered: { type: 'number', exclusiveMinimum: 0, maximum: 100000000000 },
  },
}

const createSchema = {
  body: {
    type: 'object',
    required: ['requestId', 'items', 'payments'],
    additionalProperties: false,
    properties: {
      requestId: { type: 'string', format: 'uuid' },
      customerId: { type: 'string', format: 'uuid' },
      items: { type: 'array', minItems: 1, maxItems: 50, items: itemSchema },
      // Can be empty when the whole sale goes on kasbon
      payments: { type: 'array', minItems: 0, maxItems: 2, items: paymentSchema },
      // The part the customer will pay later; needs a customer
      kasbon: {
        type: 'object',
        required: ['amount'],
        additionalProperties: false,
        properties: {
          amount: { type: 'number', exclusiveMinimum: 0, maximum: 100000000000 },
          dueDate: { type: 'string', format: 'date' },
        },
      },
    },
  },
}

const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
}

type CreateBody = {
  requestId: string
  customerId?: string
  items: { unitId: string; qty: number; amount?: number }[]
  payments: { method: 'cash' | 'qris'; amount: number; tendered?: number }[]
  kasbon?: { amount: number; dueDate?: string }
}

// Number to whole units of 10^-decimals, or null if it has more decimals than allowed
function scaled(value: number, decimals: number): bigint | null {
  const m = 10 ** decimals
  const rounded = Math.round(value * m)
  if (Math.abs(value * m - rounded) > 1e-6) return null
  return BigInt(rounded)
}

// "430.000" to 430000n (decimals = 3); also handles a leading minus
function parseFixed(value: string, decimals: number): bigint {
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = value.replace('-', '').split('.')
  const result = BigInt(whole + fraction.padEnd(decimals, '0').slice(0, decimals))
  return negative ? -result : result
}

function fixed(value: bigint, decimals: number) {
  const negative = value < 0n
  const abs = negative ? -value : value
  const m = 10n ** BigInt(decimals)
  return `${negative ? '-' : ''}${abs / m}.${(abs % m).toString().padStart(decimals, '0')}`
}

function todayInJakarta() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

// The owner (products.manage) may see every sale; a cashier only their own
async function canSeeAll(userId: string) {
  const [me] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        sql`exists (
          select 1 from role_permissions rp join permissions p on p.id = rp.permission_id
          where rp.role_id = ${users.roleId} and p.code = 'products.manage')`,
      ),
    )
  return !!me
}

const listSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: { date: { type: 'string', format: 'date' } },
  },
}

type Warning = { productId: string; name: string; stockBefore: string; sold: string; stockAfter: string }

// Everything the receipt needs
async function loadSale(id: string) {
  const [sale] = await db
    .select({
      id: sales.id,
      number: sales.number,
      businessDate: sales.businessDate,
      createdAt: sales.createdAt,
      total: sales.total,
      status: sales.status,
      cancelReason: sales.cancelReason,
      userId: sales.userId,
      cashier: users.username,
      customerId: sales.customerId,
      customer: customers.name,
      tier: priceTiers.name,
    })
    .from(sales)
    .innerJoin(users, eq(users.id, sales.userId))
    .innerJoin(priceTiers, eq(priceTiers.id, sales.priceTierId))
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .where(eq(sales.id, id))
  if (!sale) return null

  const items = await db
    .select({
      id: saleItems.id,
      productId: saleItems.productId,
      name: saleItems.nameSnapshot,
      unit: saleItems.unitSnapshot,
      qty: saleItems.qty,
      price: saleItems.price,
      lineTotal: saleItems.lineTotal,
    })
    .from(saleItems)
    .where(eq(saleItems.saleId, id))
    .orderBy(asc(saleItems.id))
  const payments = await db
    .select({ method: salePayments.method, amount: salePayments.amount, tendered: salePayments.tendered })
    .from(salePayments)
    .where(eq(salePayments.saleId, id))
    .orderBy(asc(salePayments.createdAt))

  const [receivable] = await db
    .select({ amount: customerReceivables.amount, dueDate: customerReceivables.dueDate })
    .from(customerReceivables)
    .where(eq(customerReceivables.saleId, id))

  let changeCents = 0n
  for (const p of payments) {
    if (p.method === 'cash' && p.tendered !== null) {
      changeCents += parseFixed(p.tendered, 2) - parseFixed(p.amount, 2)
    }
  }
  return { ...sale, items, payments, receivable: receivable ?? null, change: fixed(changeCents, 2) }
}

export default async function saleRoutes(app: FastifyInstance) {
  app.post<{ Body: CreateBody }>(
    '/api/sales',
    { schema: createSchema, preHandler: requirePermission('pos.use') },
    async (request, reply) => {
      const body = request.body

      // The same request sent twice returns the sale that already exists
      const replay = async () => {
        const [existing] = await db.select({ id: sales.id, userId: sales.userId }).from(sales).where(eq(sales.requestId, body.requestId))
        if (!existing) return null
        if (existing.userId !== request.userId) throw new SaleError(409, 'Kode permintaan sudah dipakai')
        return { ...(await loadSale(existing.id)), duplicate: true, warnings: [] as Warning[] }
      }

      try {
        const already = await replay()
        if (already) return reply.code(200).send(already)

        const result = await db.transaction(async (tx) => {
          // A shift must be open to sell
          const [shift] = await tx
            .select({ id: cashShifts.id })
            .from(cashShifts)
            .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
          if (!shift) throw new SaleError(409, 'Buka shift dulu sebelum berjualan')

          // Price tier: the customer's tier, otherwise the default one
          const [defaultTier] = await tx.select().from(priceTiers).where(eq(priceTiers.isDefault, true))
          if (!defaultTier) throw new SaleError(500, 'Tingkat harga bawaan belum ada')
          let tier = defaultTier
          if (body.customerId) {
            const [customer] = await tx.select().from(customers).where(eq(customers.id, body.customerId))
            if (!customer) throw new SaleError(400, 'Pelanggan tidak ditemukan')
            if (!customer.isActive) throw new SaleError(400, 'Pelanggan tidak aktif')
            const [found] = await tx.select().from(priceTiers).where(eq(priceTiers.id, customer.priceTierId))
            if (found) tier = found
          }

          // Units and products
          const unitIds = [...new Set(body.items.map((i) => i.unitId))]
          const unitRows = await tx
            .select({ unit: productUnits, product: products })
            .from(productUnits)
            .innerJoin(products, eq(products.id, productUnits.productId))
            .where(inArray(productUnits.id, unitIds))
          const priceRows = await tx
            .select()
            .from(productUnitPrices)
            .where(
              and(
                inArray(productUnitPrices.productUnitId, unitIds),
                inArray(productUnitPrices.priceTierId, [tier.id, defaultTier.id]),
              ),
            )

          // Lock the products in a fixed order so two sales cannot block each other
          const productIds = [...new Set(unitRows.map((r) => r.product.id))]
          const locked = await tx
            .select({ id: products.id, stockQty: products.stockQty, avgCost: products.avgCost })
            .from(products)
            .where(inArray(products.id, productIds))
            .orderBy(asc(products.id))
            .for('update')
          const running = new Map(locked.map((p) => [p.id, { stock: parseFixed(p.stockQty, 3), avgCost: p.avgCost }]))
          const stockStart = new Map([...running].map(([id, v]) => [id, v.stock]))

          // Validate and calculate every line before touching any stock
          let totalCents = 0n
          const lines = []
          for (const item of body.items) {
            const row = unitRows.find((r) => r.unit.id === item.unitId)
            if (!row) throw new SaleError(400, 'Satuan produk tidak ditemukan')
            const { unit, product } = row
            if (!product.isActive || !unit.isActive) throw new SaleError(400, `${product.name} (${unit.name}) tidak aktif`)

            const qtyMilli = scaled(item.qty, 3)
            if (qtyMilli === null || qtyMilli <= 0n) throw new SaleError(400, 'Jumlah maksimal 3 angka di belakang koma')
            const factorMilli = parseFixed(unit.factor, 3)
            const baseMilli = (qtyMilli * factorMilli + 500n) / 1000n
            if (baseMilli <= 0n) throw new SaleError(400, 'Jumlah terlalu kecil')
            if (!product.allowDecimalQty && (qtyMilli % 1000n !== 0n || baseMilli % 1000n !== 0n)) {
              throw new SaleError(400, `Produk ${product.name} hanya boleh jumlah bulat`)
            }

            const tierPrice = priceRows.find((p) => p.productUnitId === unit.id && p.priceTierId === tier.id)
            const fallback = priceRows.find((p) => p.productUnitId === unit.id && p.priceTierId === defaultTier.id)
            const priceStr = (tierPrice ?? fallback)?.price
            if (priceStr === undefined) throw new SaleError(400, `${product.name} (${unit.name}) belum punya harga`)
            const priceCents = parseFixed(priceStr, 2)

            let lineCents = (qtyMilli * priceCents + 500n) / 1000n
            if (item.amount !== undefined) {
              const amountCents = scaled(item.amount, 2)
              if (amountCents === null || amountCents <= 0n) throw new SaleError(400, 'Jumlah uang maksimal 2 angka di belakang koma')
              const diff = amountCents > lineCents ? amountCents - lineCents : lineCents - amountCents
              // The quantity is rounded to 3 decimals, so allow that much difference
              if (diff > 1n && (diff - 1n) * 2000n > priceCents) {
                throw new SaleError(400, `Jumlah uang tidak cocok dengan jumlah barang pada ${product.name}`)
              }
              lineCents = amountCents
            }

            const state = running.get(product.id)!
            state.stock -= baseMilli
            totalCents += lineCents
            lines.push({
              productId: product.id,
              unitId: unit.id,
              name: product.name,
              unitName: unit.name,
              factorStr: fixed(factorMilli, 3),
              qtyStr: fixed(qtyMilli, 3),
              baseQtyStr: fixed(baseMilli, 3),
              priceStr: fixed(priceCents, 2),
              lineTotalStr: fixed(lineCents, 2),
              costStr: state.avgCost,
            })
          }
          if (totalCents <= 0n) throw new SaleError(400, 'Total penjualan harus lebih dari 0')
          if (totalCents > 99999999999999n) throw new SaleError(400, 'Total penjualan terlalu besar')

          // Kasbon: the part paid later by a customer
          let kasbonCents = 0n
          if (body.kasbon) {
            if (!body.customerId) throw new SaleError(400, 'Kasbon harus memilih pelanggan')
            const cents = scaled(body.kasbon.amount, 2)
            if (cents === null || cents <= 0n) throw new SaleError(400, 'Jumlah kasbon maksimal 2 angka di belakang koma')
            kasbonCents = cents
            if (body.kasbon.dueDate && body.kasbon.dueDate < todayInJakarta()) {
              throw new SaleError(400, 'Jatuh tempo tidak boleh di masa lalu')
            }
          }

          // Payments plus kasbon must add up to the total exactly
          const methods = new Set<string>()
          let paidCents = 0n
          const paymentRows = []
          for (const payment of body.payments) {
            if (methods.has(payment.method)) throw new SaleError(400, 'Satu metode pembayaran hanya boleh sekali')
            methods.add(payment.method)
            const amountCents = scaled(payment.amount, 2)
            if (amountCents === null || amountCents <= 0n) throw new SaleError(400, 'Jumlah bayar maksimal 2 angka di belakang koma')
            let tenderedCents: bigint | null = null
            if (payment.method === 'cash') {
              tenderedCents = payment.tendered === undefined ? amountCents : scaled(payment.tendered, 2)
              if (tenderedCents === null) throw new SaleError(400, 'Uang diterima maksimal 2 angka di belakang koma')
              if (tenderedCents < amountCents) throw new SaleError(400, 'Uang diterima kurang dari jumlah bayar tunai')
            } else if (payment.tendered !== undefined) {
              throw new SaleError(400, 'Uang diterima hanya untuk pembayaran tunai')
            }
            paidCents += amountCents
            paymentRows.push({
              method: payment.method,
              amount: fixed(amountCents, 2),
              tendered: tenderedCents === null ? null : fixed(tenderedCents, 2),
            })
          }
          if (paidCents + kasbonCents !== totalCents) {
            throw new SaleError(400, `Pembayaran ditambah kasbon harus sama dengan total (${fixed(totalCents, 2)})`)
          }

          const sequence = await tx.execute(sql`select nextval('sale_number_seq')::text as n`)
          const number = `TR-${String((sequence.rows[0] as { n: string }).n).padStart(6, '0')}`

          const [sale] = await tx
            .insert(sales)
            .values({
              number,
              requestId: body.requestId,
              businessDate: todayInJakarta(),
              userId: request.userId,
              shiftId: shift.id,
              customerId: body.customerId ?? null,
              priceTierId: tier.id,
              total: fixed(totalCents, 2),
            })
            .returning({ id: sales.id })

          for (const line of lines) {
            await tx.insert(saleItems).values({
              saleId: sale.id,
              productId: line.productId,
              productUnitId: line.unitId,
              nameSnapshot: line.name,
              unitSnapshot: line.unitName,
              factor: line.factorStr,
              qty: line.qtyStr,
              baseQty: line.baseQtyStr,
              price: line.priceStr,
              lineTotal: line.lineTotalStr,
              costSnapshot: line.costStr,
            })
            await tx.insert(inventoryMovements).values({
              productId: line.productId,
              type: 'sale',
              qty: `-${line.baseQtyStr}`,
              unitCost: line.costStr,
              refType: 'sale',
              refId: sale.id,
              userId: request.userId,
            })
            await tx
              .update(products)
              .set({ stockQty: sql`${products.stockQty} - ${line.baseQtyStr}::numeric` })
              .where(eq(products.id, line.productId))
          }
          for (const payment of paymentRows) {
            await tx.insert(salePayments).values({ saleId: sale.id, ...payment })
          }
          if (kasbonCents > 0n) {
            await tx.insert(customerReceivables).values({
              saleId: sale.id,
              customerId: body.customerId!,
              amount: fixed(kasbonCents, 2),
              dueDate: body.kasbon?.dueDate ?? null,
            })
          }

          await writeAudit(
            {
              userId: request.userId,
              action: 'sale.create',
              entity: 'sale',
              entityId: sale.id,
              after: {
                number,
                total: fixed(totalCents, 2),
                lines: lines.length,
                customerId: body.customerId ?? null,
                payments: paymentRows.map((p) => ({ method: p.method, amount: p.amount })),
                kasbon: kasbonCents > 0n ? fixed(kasbonCents, 2) : null,
              },
            },
            tx,
          )

          // Selling past the recorded stock is allowed, but the cashier is warned
          const warnings: Warning[] = []
          for (const [productId, state] of running) {
            if (state.stock < 0n) {
              const line = lines.find((l) => l.productId === productId)!
              const before = stockStart.get(productId)!
              warnings.push({
                productId,
                name: line.name,
                stockBefore: fixed(before, 3),
                sold: fixed(before - state.stock, 3),
                stockAfter: fixed(state.stock, 3),
              })
            }
          }
          return { saleId: sale.id, warnings }
        })

        const sale = await loadSale(result.saleId)
        return reply.code(201).send({ ...sale, duplicate: false, warnings: result.warnings })
      } catch (error) {
        if (error instanceof SaleError) return reply.code(error.status).send({ error: error.message })
        // Two identical requests at the same moment: the second one gets the first sale
        const cause = (error as { cause?: { code?: string; constraint?: string } }).cause
        if (cause?.code === '23505' && cause.constraint === 'sales_request_id_unique') {
          try {
            const again = await replay()
            if (again) return reply.code(200).send(again)
          } catch (inner) {
            if (inner instanceof SaleError) return reply.code(inner.status).send({ error: inner.message })
            throw inner
          }
        }
        // Shift closed between the check and the insert, or similar
        throw error
      }
    },
  )

  // Sales of one day (today by default). A cashier sees only their own sales.
  app.get<{ Querystring: { date?: string } }>(
    '/api/sales',
    { schema: listSchema, preHandler: requirePermission('pos.use') },
    async (request) => {
      const date = request.query.date ?? todayInJakarta()
      const all = await canSeeAll(request.userId)
      const rows = await db
        .select({
          id: sales.id,
          number: sales.number,
          createdAt: sales.createdAt,
          total: sales.total,
          status: sales.status,
          cashier: users.username,
          customer: customers.name,
          methods: sql<string | null>`(select string_agg(distinct sp.method, ',' order by sp.method)
            from sale_payments sp where sp.sale_id = ${sales.id})`,
          kasbon: sql<string | null>`(select r.amount from customer_receivables r where r.sale_id = ${sales.id})`,
        })
        .from(sales)
        .innerJoin(users, eq(users.id, sales.userId))
        .leftJoin(customers, eq(customers.id, sales.customerId))
        .where(and(eq(sales.businessDate, date), all ? undefined : eq(sales.userId, request.userId)))
        .orderBy(desc(sales.createdAt))
        .limit(200)
      // Cancelled sales are listed but not counted in the total
      const completed = rows.filter((r) => r.status === 'completed')
      const totalCents = completed.reduce((sum, r) => sum + parseFixed(r.total, 2), 0n)
      return { date, count: completed.length, total: fixed(totalCents, 2), rows }
    },
  )

  // Cancel a sale (owner only). Nothing is deleted: the sale is marked cancelled, the stock
  // returns through reversal movements and the money paid is refunded with refund records.
  app.post<{ Params: { id: string }; Body: { reason: string } }>(
    '/api/sales/:id/cancel',
    {
      schema: {
        params: idParams,
        body: {
          type: 'object',
          required: ['reason'],
          additionalProperties: false,
          properties: { reason: { type: 'string', minLength: 1, maxLength: 200 } },
        },
      },
      preHandler: requirePermission('sales.cancel'),
    },
    async (request, reply) => {
      const { id } = request.params
      const reason = request.body.reason.trim()
      if (reason.length < 3) return reply.code(400).send({ error: 'Alasan pembatalan minimal 3 huruf' })

      try {
        const refunds = await db.transaction(async (tx) => {
          const [sale] = await tx.select().from(sales).where(eq(sales.id, id)).for('update')
          if (!sale) throw new SaleError(404, 'Penjualan tidak ditemukan')
          if (sale.status === 'cancelled') throw new SaleError(409, 'Penjualan ini sudah dibatalkan')

          // A kasbon that has been repaid in part cannot be cancelled yet
          const [receivable] = await tx
            .select({ id: customerReceivables.id })
            .from(customerReceivables)
            .where(eq(customerReceivables.saleId, id))
          if (receivable) {
            const [paid] = await tx
              .select({ id: receivablePayments.id })
              .from(receivablePayments)
              .where(eq(receivablePayments.receivableId, receivable.id))
              .limit(1)
            if (paid) throw new SaleError(409, 'Kasbon penjualan ini sudah dicicil, jadi penjualan belum bisa dibatalkan')
          }

          const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, id)).orderBy(asc(saleItems.id))
          const payments = await tx.select().from(salePayments).where(eq(salePayments.saleId, id))

          // Cash goes back from the sale's own shift if it is still open, otherwise from the cancelling user's shift
          const cashCents = payments
            .filter((p) => p.method === 'cash')
            .reduce((sum, p) => sum + parseFixed(p.amount, 2), 0n)
          let refundShiftId: string | null = null
          if (cashCents > 0n) {
            const [own] = await tx.select().from(cashShifts).where(eq(cashShifts.id, sale.shiftId)).for('update')
            if (own && own.closedAt === null) {
              refundShiftId = own.id
            } else {
              const [mine] = await tx
                .select()
                .from(cashShifts)
                .where(and(eq(cashShifts.userId, request.userId), isNull(cashShifts.closedAt)))
                .for('update')
              if (!mine) throw new SaleError(409, 'Buka shift dulu untuk mengembalikan uang tunai')
              refundShiftId = mine.id
            }
          }

          // Lock the products in a fixed order, like a sale does
          const productIds = [...new Set(items.map((i) => i.productId))]
          await tx
            .select({ id: products.id })
            .from(products)
            .where(inArray(products.id, productIds))
            .orderBy(asc(products.id))
            .for('update')

          await tx
            .update(sales)
            .set({ status: 'cancelled', cancelReason: reason, cancelledBy: request.userId, cancelledAt: sql`now()` })
            .where(eq(sales.id, id))

          for (const item of items) {
            await tx.insert(inventoryMovements).values({
              productId: item.productId,
              type: 'reversal',
              qty: item.baseQty,
              unitCost: item.costSnapshot,
              refType: 'sale',
              refId: id,
              note: `Pembatalan ${sale.number}`,
              userId: request.userId,
            })
            await tx
              .update(products)
              .set({ stockQty: sql`${products.stockQty} + ${item.baseQty}::numeric` })
              .where(eq(products.id, item.productId))
          }

          const refundRows = payments.map((p) => ({
            saleId: id,
            method: p.method,
            amount: p.amount,
            shiftId: p.method === 'cash' ? refundShiftId : null,
            userId: request.userId,
          }))
          if (refundRows.length > 0) await tx.insert(saleRefunds).values(refundRows)

          await writeAudit(
            {
              userId: request.userId,
              action: 'sale.cancel',
              entity: 'sale',
              entityId: id,
              before: { status: 'completed', total: sale.total },
              after: {
                status: 'cancelled',
                number: sale.number,
                reason,
                refunds: refundRows.map((r) => ({ method: r.method, amount: r.amount })),
              },
            },
            tx,
          )
          return refundRows.map((r) => ({ method: r.method, amount: r.amount }))
        })

        return { ...(await loadSale(id)), refunds }
      } catch (error) {
        if (error instanceof SaleError) return reply.code(error.status).send({ error: error.message })
        throw error
      }
    },
  )

  // One sale with everything for the receipt. A cashier sees only their own sales.
  app.get<{ Params: { id: string } }>(
    '/api/sales/:id',
    { schema: { params: idParams }, preHandler: requirePermission('pos.use') },
    async (request, reply) => {
      const sale = await loadSale(request.params.id)
      if (!sale) return reply.code(404).send({ error: 'Penjualan tidak ditemukan' })
      if (sale.userId !== request.userId && !(await canSeeAll(request.userId))) {
        return reply.code(403).send({ message: 'Tidak punya izin' })
      }
      return sale
    },
  )
}

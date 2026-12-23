import cookie from '@fastify/cookie'
import Fastify from 'fastify'
import { authRoutes } from './auth.ts'
import { pool } from './db.ts'
import { userRoutes } from './users.ts'
import { categoryRoutes } from './categories.ts'
import { productRoutes } from './products.ts'
import { stockRoutes } from './stock.ts' 
import { unitRoutes } from './units.ts'
import { opnameRoutes } from './opname.ts'
import { supplierRoutes } from './suppliers.ts'
import { purchaseRoutes } from './purchases.ts'
import { payableRoutes } from './payables.ts'
import shiftRoutes from './shifts.ts'
import customerRoutes from './customers.ts'
import posProductRoutes from './posProducts.ts'
import saleRoutes from './sales.ts'
import receivableRoutes from './receivables.ts'
import expenseRoutes from './expenses.ts'

const app = Fastify({ logger: true })

await app.register(cookie)
await app.register(authRoutes)
await app.register(userRoutes)
await app.register(categoryRoutes)
await app.register(productRoutes)
await app.register(stockRoutes)
await app.register(unitRoutes) 
await app.register(opnameRoutes)
await app.register(supplierRoutes)
await app.register(purchaseRoutes)
await app.register(payableRoutes)
await app.register(shiftRoutes)
await app.register(customerRoutes)
await app.register(posProductRoutes)
await app.register(saleRoutes)
await app.register(receivableRoutes)
await app.register(expenseRoutes)

app.get('/api/health', async () => {
  return { status: 'ok', service: 'warungos-api' }
})

app.get('/api/health/db', async (request, reply) => {
  try {
    const result = await pool.query(
      'select current_database() as database, current_user as "user"',
    )
    return { status: 'ok', ...result.rows[0] }
  } catch (error) {
    request.log.error(error)
    return reply.code(503).send({ status: 'error' })
  }
})

try {
  // 127.0.0.1 = only this laptop can access the server
  await app.listen({ host: '127.0.0.1', port: 3000 })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
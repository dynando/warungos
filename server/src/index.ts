import Fastify from 'fastify'

const app = Fastify({ logger: true })

app.get('/api/health', async () => {
  return { status: 'ok', service: 'warungos-api' }
})

try {
  // 127.0.0.1 = only this laptop can access the server
  await app.listen({ host: '127.0.0.1', port: 3000 })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'

// Connection settings are read from the PG* variables in .env
export const pool = new pg.Pool({ connectionTimeoutMillis: 5000 })

// Keep the server running if PostgreSQL restarts
pool.on('error', (error) => {
  console.error('Database connection error:', error.message)
})

export const db = drizzle(pool)
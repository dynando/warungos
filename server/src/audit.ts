import { db } from './db.ts'
import { auditLogs } from './schema.ts'

export async function writeAudit(entry: typeof auditLogs.$inferInsert) {
  await db.insert(auditLogs).values(entry)
}
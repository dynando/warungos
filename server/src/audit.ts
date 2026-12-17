import { db } from './db.ts'
import { auditLogs } from './schema.ts'

// Pass a transaction so the change and its audit row are saved together
export async function writeAudit(
  entry: typeof auditLogs.$inferInsert,
  executor: Pick<typeof db, 'insert'> = db,
) {
  await executor.insert(auditLogs).values(entry)
}
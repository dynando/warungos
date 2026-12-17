import { eq } from 'drizzle-orm'
import { Writable } from 'node:stream'
import { createInterface } from 'node:readline/promises'
import { db, pool } from '../db.ts'
import { hashPassword } from '../password.ts'
import { roles, users } from '../schema.ts'

// Lets us hide the password while it is typed
let hidden = false
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!hidden) process.stdout.write(chunk, encoding)
    callback()
  },
})
const terminal = createInterface({ input: process.stdin, output, terminal: true })

async function askHidden(label: string) {
  process.stdout.write(label)
  hidden = true
  const answer = await terminal.question('')
  hidden = false
  process.stdout.write('\n')
  return answer
}

try {
  const username = (await terminal.question('Username: ')).trim().toLowerCase()
  const password = await askHidden('Password (min. 8 characters): ')
  const repeated = await askHidden('Repeat password: ')

  if (!username) throw new Error('Username is required')
  if (password.length < 8) throw new Error('Password is too short')
  if (password !== repeated) throw new Error('Passwords do not match')

    const roleName = process.argv[2] === 'cashier' ? 'cashier' : 'owner'
  const [role] = await db.select().from(roles).where(eq(roles.name, roleName))
  if (!role) throw new Error('Run "npm run seed" first')

  const created = await db
    .insert(users)
    .values({ username, passwordHash: await hashPassword(password), roleId: role.id })
    .onConflictDoNothing()
    .returning()

  if (created.length === 0) throw new Error('Username already exists')
  console.log(`Account created: ${username} (${roleName})`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  terminal.close()
  await pool.end()
}
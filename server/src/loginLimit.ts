const MAX_ATTEMPTS = 5
const LOCK_MS = 5 * 60 * 1000

// Kept in memory: restarting the server clears all locks
const attempts = new Map<string, { count: number; lockedUntil: number }>()

// Counts one login attempt. Returns false while the username is locked.
export function registerAttempt(username: string, now = Date.now()) {
  let entry = attempts.get(username)
  if (entry && entry.lockedUntil > now) return false

  // Start again if there is no entry, or an old lock has expired
  if (!entry || entry.lockedUntil > 0) entry = { count: 0, lockedUntil: 0 }

  entry.count += 1
  if (entry.count >= MAX_ATTEMPTS) entry.lockedUntil = now + LOCK_MS
  attempts.set(username, entry)
  return true
}

export function clearAttempts(username: string) {
  attempts.delete(username)
}
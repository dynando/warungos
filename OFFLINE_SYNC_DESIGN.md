# WarungOS: Offline and Sync Design

## Principle
The store never waits for the cloud. Data flows one way: local to cloud.

## Outbox table
| Column | Meaning |
|---|---|
| id | Increasing number, also used as the data version |
| entity_type, entity_id | What changed (sale, product stock, daily summary date, ...) |
| status | pending, synced, failed |
| attempts, next_attempt_at, last_error | Retry information |
| created_at, synced_at | Tracking |

The outbox row is inserted in the same transaction as the business change.

## Flow
1. The sync worker (part of the local server) picks pending rows in small batches.
2. It reads the current data for each entity.
3. It sends the batch over HTTPS to a Supabase Edge Function with the upload token.
4. The function checks the token and inserts or updates by ID. Older versions never overwrite newer ones.
5. After confirmation, only the rows that were sent are marked synced.

## Retry
Wait longer after each failure (for example 30 s, 2 min, 10 min, then every 30 min). Rows are never discarded. Data rejected as invalid is marked failed and shown on the Sync Status page.

## Restart
The queue is in PostgreSQL, so it survives restarts. Sending a batch again is safe.

## Restoring a backup
An old backup has older version numbers and may lack records already in the cloud. After a restore, run **Full resync**: start a new sync epoch, upload everything, then remove cloud records that are not in the new epoch. Versions are compared as (epoch, version).

## Data freshness
- The worker sends a heartbeat every few minutes when online, with the pending count.
- The owner dashboard shows "Data as of <time>".
- If the last contact is older than 15 minutes, show a warning that data may be outdated.
- While the store is offline or the laptop is off, the cloud cannot know the current pending count. Show the last reported one, labeled with its time.
- Nothing is labeled "real-time".

## Backup (separate from sync)
| What | How |
|---|---|
| Local database | Automatic daily `pg_dump`, plus one on shift close; keep several versions |
| Second copy | External drive; encrypted off-site copy to be decided |
| Cloud data | Rebuildable from local data with Full resync; paid plan backups for production |
| Sync logs and settings | Included in the database dump; keep secrets stored separately and safely |
| Verification | Restore into a test database regularly and compare totals |

## Tests (Phases 8 and 11)
Disconnect internet during upload; restart during upload; send the same batch twice; restore a backup and resync; compare local and cloud daily totals.

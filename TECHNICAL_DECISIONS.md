# WarungOS: Technical Decisions

All entries approved 2026-12-17 unless marked otherwise.

| # | Decision | Reason |
|---|---|---|
| 1 | Local PostgreSQL is the source of truth | Store works without internet |
| 2 | Browser talks only to the local API | Permissions are enforced on the server |
| 3 | No IndexedDB, service worker, or browser offline queue | The server is on the same laptop (or store network) |
| 4 | Fastify for the API, Drizzle for database access | Lightweight and typed |
| 5 | One-way sync, local to cloud, using an outbox table | No conflicts between two sources |
| 6 | Cloud stores daily summaries and sale headers, not sale items | Smaller and simpler; details can be added later |
| 7 | Laptop holds only a revocable upload token | A stolen laptop does not expose the whole cloud database |
| 8 | Money NUMERIC(14,2), unit cost NUMERIC(14,4), quantity NUMERIC(14,3) | Exact math; weighed goods need fractions |
| 9 | Moving weighted average cost; if stock is 0 or less, the new purchase cost becomes the average | The formula breaks with negative stock |
| 10 | Selling beyond recorded stock is allowed with a warning and logged | Recorded stock can be wrong |
| 11 | Reversal records instead of deleting | Full history |
| 12 | QRIS is confirmed manually by the cashier | Works without a payment provider |
| 13 | Times stored as timestamptz; business date uses Asia/Jakarta | Correct daily reports |

## Pending
- Owner dashboard hosting. Vercel's free plan is non-commercial only; Cloudflare Pages is a candidate whose business-use terms are not yet checked.
- Paid Supabase plan before relying on it for a real store.

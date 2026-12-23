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
| 14 | The API uses its own database user (`warungos_app`), not the `postgres` superuser; settings live in `server/.env`, which is not committed | Limits damage and keeps passwords out of Git |
| 15 | 5 failed logins lock a username for 5 minutes; kept in server memory | Simple and enough for one local server; a restart clears locks |
| 16 | Each product has one base unit (smallest, for example bungkus, botol, kg, liter); stock is always stored in it. Other units (dus, karung) convert by a factor | One stock number per product, no mismatch between units |
| 17 | Prices live in `product_unit_prices` per unit and per price tier. Two tiers at the start: Eceran (default) and Grosir; "langganan" uses Grosir. Missing Grosir price falls back to Eceran; more tiers can be added later | Retail and wholesale prices without empty prices at the cashier |
| 18 | Sack or carton size can be changed on each purchase line, and the factor used is saved on that line | Suppliers use different sizes (for example 50 kg or 25 kg) without changing the product |
| 19 | Decimal quantities only for products flagged `allow_decimal_qty`; sales by amount (Rp5.000) store the exact amount paid | Weighed goods work, and totals are not off by rounding |
| 20 | Stock changes only through `inventory_movements` (signed quantity in the base unit, cost snapshot, append-only by database trigger). `products.stock_qty` is updated in the same transaction with the product row locked | A full, tamper-resistant stock history and no lost updates |
| 21 | Opening stock is entered with a cost and updates the average cost. Adjustments, damaged and expired goods use the current average cost. For now stock actions need the `products.manage` permission (owner); a separate permission can be split out later | Simple first version, correct costs |
| 22 | A purchase is saved and received in one step, with no draft state | Matches how a small store receives goods, and keeps stock and cost correct in one transaction |
| 23 | Purchase numbers come from a database sequence; purchases and their items are protected by triggers (no delete, items cannot change) | Gap-free numbering is not needed, but unique numbers without races are; purchase history stays trustworthy |
| 24 | A payable's paid amount and status are derived from its payments, not stored. Payments are append-only | The status can never disagree with the payments, and payment history cannot be edited |
| 25 | No discounts in the first store trial. A discount column can be added later with a default of 0 | A simpler checkout and simpler profit figures while the basics are proven |
| 26 | Receipts are shown on screen and printed with the browser's print function; no printer-specific code yet | Works with any printer, and the printer can be chosen later |
| 27 | A shift must be open before selling. Closing records counted and expected cash | Cash differences are visible per cashier and per shift |
| 28 | Only the owner can cancel a completed sale (new permission `sales.cancel`), with a reason; cancellation creates reversal records and never deletes | Cashiers cannot hide a sale, and the history stays trustworthy |
| 29 | Cash refunds for a cancelled sale are recorded in `sale_refunds` against the sale's own shift if it is still open, otherwise against the cancelling user's open shift | A closed shift never changes, and the drawer the money really left is the one that shows the difference |
| 30 | A sale whose kasbon already has repayments cannot be cancelled; the stock returns at the cost snapshot without changing the product's average cost | Avoids refunding repayments before repayment reversal exists, and keeps the average cost simple |
| 31 | Backups use `pg_dump` custom format into a folder outside the project and Git, verified right after with `pg_restore --list`, the newest 14 kept. The password is stored once in the Windows user's `pgpass.conf`, never in a script or in chat. A backup only counts as good after a restore test into a temporary database | A backup that was never restored is not proven. The pgpass file lives in the user's own profile and is not committed |
| 32 | The test data cleanup runs as the `postgres` admin in one transaction using `SET LOCAL session_replication_role = replica` (so the protective triggers do not fire and nothing stays disabled), empties tables with one `TRUNCATE` without `CASCADE`, resets the number sequences, sets `products.stock_qty` and `avg_cost` to 0 (stock is stored on the product, so it must follow the emptied stock movements), and checks counts and triggers before `COMMIT`. A backup and a restore test must pass first | One failing check rolls everything back. A surprise foreign key makes `TRUNCATE` fail instead of deleting more than planned |
| 33 | Expenses are append-only; cancelling adds an `expense_voids` row instead of a status column. New permission `expenses.manage` (owner). A cashier can record cash expenses from their own open shift with `pos.use` | The status cannot disagree with the rows, a closed shift never changes, and small drawer expenses (plastic bags, transport) do not need the owner on the spot |
| 34 | Partial returns are recorded in `sale_returns` and `sale_return_items`, and the money given back goes into the existing `sale_refunds` table with a new `return_id` column. Only the owner can return goods (permission `sales.cancel`) | The shift expected cash formula already counts `sale_refunds`, so it needs no change, and a cashier cannot give money back alone |
| 35 | A sale with a kasbon cannot be returned, and a sale with returns cannot be cancelled | Returns on kasbon would need receivable adjustments (later), and cancelling after a return would refund and restock the same goods twice |

## Pending
- Owner dashboard hosting. Vercel's free plan is non-commercial only; Cloudflare Pages is a candidate whose business-use terms are not yet checked.
- Paid Supabase plan before relying on it for a real store.

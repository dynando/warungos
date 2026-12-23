# WarungOS: Changelog

## 2026-12-23: Return tables
- Added sale_returns and sale_return_items (both append-only, protected by triggers) and a return_id column on sale_refunds, ready for partial returns of a sale.

## 2026-12-23: Pengeluaran menu item
- Added Pengeluaran to the side menu (for everyone who can use the cashier).

## 2026-12-23: Expenses page
- Added the Pengeluaran page (/pengeluaran): record an expense, list per day with totals, owner cancels with a reason, owner manages categories. A cashier only sees and records cash expenses of their own.

## 2026-12-23: Shift expected cash with expenses
- Closing a shift now also subtracts the cash expenses recorded in that shift and adds the cash returned by expenses cancelled in that shift.

## 2026-12-23: Expenses API
- Added expense categories (list, create, rename or deactivate) and expenses (record, list per day, cancel with a reason). The owner can use any payment method; a cashier can only record cash from their own open shift. Cancelling returns cash to the expense's own shift if still open, otherwise to the cancelling owner's open shift. Every change is written to the audit log.

## 2026-12-21: Expense tables
- Added expense_categories (with 6 starting categories), expenses and expense_voids (both append-only, protected by triggers) and the permission expenses.manage (owner only).

## 2026-12-21: Test data cleanup script
- Added scripts/cleanup-test-data.ps1 and .sql: backup and restore test first, then (as the postgres admin, in one transaction with checks) empties all sales, shift, kasbon, purchase, payable, stock movement, audit and session data plus test customers and suppliers, resets the number sequences, and sets product stock and average cost to 0. Users, roles, categories, price tiers, products, units, prices and barcodes are kept.

## 2026-12-21: Store name and store trial checklist
- Receipts now print the store name Warung Uye. Added STORE_TRIAL_CHECKLIST.md (before the first real day, cleanup plan, first day, rules during the trial, known gaps).

## 2026-12-21: Local backup, restore test and daily schedule
- Added scripts/backup-setup.ps1 (stores the database password in the Windows user's pgpass.conf, once), scripts/backup.ps1 (pg_dump custom format into D:\warungos-backups, verified with pg_restore --list, keeps the newest 14), scripts/restore-test.ps1 (restores the newest backup into a temporary database and compares row counts, money totals, sequences and triggers with the real database) and scripts/schedule-backup.ps1 (daily Windows Task Scheduler task at 22:00).

## 2026-12-21: Kasbon screen
- Added the Kasbon page (/piutang): total outstanding, overdue flag, list per customer and sale, pay an instalment (cash, QRIS or transfer), repayment history, and due date change (owner only).

## 2026-12-20: Kasbon repayment API
- Added /api/receivables (list, detail, repayments in cash, QRIS or transfer, due date). Paid and status are worked out from the payments; cash repayments need an open shift and count in its expected cash; cancelled sales are left out.

## 2026-12-20: Cancel button in the history screen
- The Riwayat page now has a Batalkan button (owner only) with a required reason and a note telling the owner how much money to give back.

## 2026-12-20: Cancel sale API
- Added POST /api/sales/:id/cancel (owner only, reason required): stock returns through reversal movements, paid money is refunded with refund records, a repaid kasbon blocks the cancellation. Shift expected cash now counts refunds.

## 2026-12-20: Refund table and cancel permission
- Added sale_refunds (append-only) and the permission sales.cancel (owner only); documented the cancellation and shift cash rules.

## 2026-12-20: Receipt and history screens
- Added the Riwayat page (sales per day with totals) and the on-screen receipt with a browser print button, also reachable from the cashier screen after a sale.

## 2026-12-20: Sales history API
- Added GET /api/sales (sales of one day with cashier, customer, payment methods and kasbon; a cashier sees only their own sales, the owner sees all).

## 2026-12-20: Payment and checkout in the cashier screen
- The Kasir page can now save a sale: cash (with change), QRIS, mixed payment and kasbon, with a request id so a double click or retry cannot create two sales.

## 2026-12-20: Customer choice in the cashier screen
- The Kasir page can pick a customer; search results and cart prices follow the customer's price tier.

## 2026-12-20: Cashier screen (search and cart)
- Added the Kasir page: product search (name, SKU, typed or scanned barcode with Enter), cart with quantity, sale by amount, stock warning and a running total. Payment comes next.

## 2026-12-20: Shift expected cash
- Closing a shift now counts cash paid for completed sales and cash kasbon repayments, so the difference shown is real.

## 2026-12-20: Kasbon in checkout
- POST /api/sales accepts `kasbon` (amount and optional due date, needs a customer) and creates the customer receivable; payments can be empty for a full kasbon sale.

## 2026-12-20: Checkout API
- Added POST /api/sales (cash and QRIS, sale by amount, price by customer tier, stock and sale movements, oversell warning, shift required, request_id replay) and GET /api/sales/:id.

## 2026-12-20: Cashier product search API
- Added GET /api/pos/products (name, SKU or exact barcode; price by the customer's tier with Eceran fallback; no purchase cost).

## 2026-12-20: Receivable tables
- Added customer_receivables and receivable_payments (kasbon) with triggers (amount fixed, payments append-only, no deletes, cash payments need a shift).

## 2026-12-20: Sales tables
- Added sales, sale_items and sale_payments, the sale number sequence, and triggers (a sale can only be cancelled with a reason; items and payments are append-only; no deletes).

## 2026-12-20: Customers page
- Added the Pelanggan page (owner only): list, add, edit with price tier, deactivate and activate.

## 2026-12-20: Customers API
- Added GET /api/customers and GET /api/price-tiers (cashier and owner), POST and PATCH /api/customers (owner only) with audit log.

## 2026-12-20: Customers table
- Added the customers table (name, contact, price tier, active flag; a blank name is refused).

## 2026-12-20: Shift screen
- Added the Shift page: open a shift with starting cash, close it with counted cash and see the difference; the owner sees the shift history.

## 2026-12-20: Shifts API
- Added /api/shifts (current, open, close, history). One open shift per user; closing stores expected and counted cash with an audit log.

## 2026-12-19: Cash shifts table
- Added cash_shifts with one open shift per user and triggers (closed shifts cannot change, no delete or truncate).

## 2026-12-19: Phase 5 POS design
- Recorded the POS decisions in DATABASE_DESIGN.md (rules 18 to 22) and TECHNICAL_DECISIONS.md (25 to 28).

## 2026-12-19: Payables screen
- Added the Hutang page (open payables, pay in parts, change due date, payment history, overdue flag) and the Tunai/Tempo choice in the purchase form.

## 2026-12-19: Payables API and credit purchases
- Credit purchases now save and create a supplier payable. Added /api/payables (list, detail, payments, due date) with row locking, overpayment refusal and audit log.

## 2026-12-19: Payables tables
- Added supplier_payables and payable_payments with triggers (payments append-only, payables not deletable, amount fixed).

## 2026-12-19: Purchase screen
- Added the Pembelian page: new cash purchase with several lines, editable sack size per line, previews, and the purchase history with details.

## 2026-12-19: Purchase API
- Added POST /api/purchases (one transaction: stock, moving average cost, purchase movements, audit log), GET /api/purchases and GET /api/purchases/:id. Credit purchases are refused until supplier payables exist.

## 2026-12-19: Purchases tables
- Added purchases and purchase_items tables, the purchase number sequence, and triggers that refuse deleting purchases and changing or deleting purchase items.

## 2026-12-19: Suppliers page
- Added the Pemasok page (list, add, edit, archive).

## 2026-12-19: Suppliers API
- Added GET, POST and PATCH /api/suppliers with audit log (owner only).

## 2026-12-19: Suppliers table
- Added the suppliers table (unique name in any letter case, blank names refused).

## 2026-12-19: Stock count screen
- Added the Hitung fisik (stok opname) form to the Stok page, with a difference preview and confirmation.

## 2026-12-19: Stock count API
- Added POST /api/products/:id/stock-count (several units per count, one opname movement for the difference, audit log).

## 2026-12-19: Rename unit screen
- Added the Ubah nama button and form for units on the Products page.

## 2026-12-19: Rename unit API
- Added PATCH /api/product-units/:id (name only; base unit name kept in sync; audit log).

## 2026-12-19: Low-stock page
- Added the Stok menipis page (active products below their minimum, largest shortage first).

## 2026-12-19: Stock page
- Added the Stok page for the owner: opening stock, adjustments, damaged, expired, and the last 100 movements.

## 2026-12-19: Stock API
- Added POST /api/products/:id/stock (opening stock, adjustment, damaged, expired) and GET /api/products/:id/movements.
- Stock and average cost change in one transaction with the product row locked; audit log written.

## 2026-12-18: Inventory movements table
- Added the append-only inventory_movements table (database trigger refuses update, delete and truncate).

## 2026-12-18: Add-unit screen
- Added the Tambah satuan screen to the Products page.

## 2026-12-18: Add units API
- Added API to add units (for example karung or jeriken) to existing products.

## 2026-12-18: Barcode screen
- Added the barcode screen (add by typing or scanning, remove) to the Products page.

## 2026-12-18: Barcode API
- Added API to add and remove barcodes on a product unit, with audit log.

## 2026-12-18: Product screens
- Added edit, price change and archive screens to the Products page.

## 2026-12-18: Product edit and prices
- Added product edit, archive, and price change API with price history and audit log.

## 2026-12-18: Products page
- Added the Products page (list, add form with units, prices and barcodes) and menu entry.

## 2026-12-18: Products API
- Added GET and POST /api/products (one transaction, audit log, price history, cost hidden).

## 2026-12-18: Product tables
- Documented product, unit, price tier and barcode design; added the tables, constraints and price tier seed.

## 2026-12-17: Categories
- Added categories: table, API, page, rename and archive.

## 2026-12-17: Phase 2 complete
- Added Tailwind, WarungOS colors and bundled font, styled login, role-based menu, user list.

## 2026-12-17: Login, permissions, audit
- Added first migrations, owner and cashier accounts, sessions, login page.
- Added server-side permissions, a failed-login limit, and an append-only audit log.

## 2026-12-17: Phase 1 complete
- Added Git repository, React web app (`web/`), Fastify API (`server/`).
- Connected the API to local PostgreSQL 18 and the web app to the API.

## 2026-12-17: Scope revision
- Changed to an offline-first internal system with a read-only owner dashboard.
- Removed the public website, e-commerce, online orders, customer accounts, online store settings, and stock reservations.
- Moved the source of truth from Supabase to local PostgreSQL.
- Removed browser offline tools (PWA, IndexedDB, service workers).
- Added unit conversion, sync outbox, and earlier backups.
- Created the seven project documents.

## 2026-12-17: Initial planning
- Analyzed the original specification. No code was written.

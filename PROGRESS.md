# WarungOS: Progress

**Last updated:** 2026-12-21

| Item | Status |
|---|---|
| Current phase | Phase 5 finished (waiting for real data entry); Phase 6: Financial management is next |
| Current task | 6.2a Return tables (waiting for the migrations and the tests) |
| Last completed | 6.1 Expenses (tables, API, shift cash, page and menu) |
| Status | In progress |
| Next task | 6.2b Returns API (and the cancel API refuses a sale that has returns); 6.2c Returns screen in Riwayat. Enter real stock with a stock count in the meantime. When the cleanup script is run again, add the three expense tables and sale_returns and sale_return_items to its TRUNCATE list |

## Files created
PROJECT_OVERVIEW.md, ROADMAP.md, PROGRESS.md, TECHNICAL_DECISIONS.md, CHANGELOG.md, DATABASE_DESIGN.md, OFFLINE_SYNC_DESIGN.md, STORE_TRIAL_CHECKLIST.md
App folders: `web/` (React), `server/` (Fastify).

## Features implemented
Accounts, permissions, audit log, app layout, user list, categories, products (units, price tiers, barcodes), append-only stock movements, stock API, stock page with movement history (owner), low-stock page, rename a unit, stock count (opname), suppliers (table, API, page), purchases and receiving (cash purchases, per-line sack size, moving average cost), credit purchases and supplier payables, cashier shifts (open and close with counted cash), customers (table, API, page), sales and receivable tables, cashier product search, checkout, receipts, sales history, cancel a sale (owner), kasbon repayment API, kasbon screen (Kasbon page). Local backups: setup, backup, restore test and daily schedule (scripts/ folder).

## Tests completed
- `node -v` and `npm -v` run successfully.
- `git status` clean; `origin/main` matches the local commit.
- `select version();` returns PostgreSQL 18.7.
- `npm run dev` in `web/` shows the starter page; changes committed and pushed.
- `GET /api/health` returns status ok.
- `GET /api/health/db` returns ok as `warungos_app`; `server/.env` is not in Git.
- The web page shows the database status, and "Tidak terhubung" when the API is off.
- First migration applied; `roles` and `users` exist.
- `create-owner` creates the account and rejects a duplicate username.
- Login, `me`, and logout work; `me` returns 401 after logout.
- Web login: wrong password message, login, stays logged in after reload, logout.
- `npm run seed` gives owner 6 permissions and cashier 2.
- `GET /api/users` is refused for a cashier and lists accounts for the owner.
- After 5 wrong passwords the username is locked for 5 minutes; other users can still log in.
- Audit log records failed login, login, logout; deleting audit rows is refused.
- Styled login page and role-based menu; the Users page is owner only.
- Categories API saves a category and refuses a duplicate name in any letter case.
- Categories page lists and adds categories; the add form is hidden from cashiers.
- Rename, duplicate refusal, archive and restore work for categories.
- Design decided: base unit plus conversion units, Eceran and Grosir price tiers, per-purchase sack size, decimal quantities (see DATABASE_DESIGN.md and TECHNICAL_DECISIONS.md 16 to 19).
- Product tables migrated; price tiers Eceran (default) and Grosir seeded; a base unit with factor 0 is refused and the whole failed statement is rolled back.
- Products API: saves product with units, prices and barcodes in one transaction; list shows Gula pasir (kg, karung, Grosir price) and Indomie Goreng (bungkus, dus). Duplicate SKU, duplicate barcode and decimal factor on a whole-number product are refused without leaving partial data.
- Products page builds without errors.
- Products can be added from the page (Aqua 600 ml with botol and dus exists, its prices are in price history).
- PATCH /api/products/:id edits name, SKU, category, minimum stock and archives; a duplicate SKU is refused. PUT /api/product-units/:id/prices changes prices; repeating the same price changes nothing; each change is in price_history (karung Eceran 875000 to 900000, Grosir empty to 880000).
- Product edit, price change and archive work from the Products page (owner only; the cashier sees no buttons).
- Barcode API: add works, a barcode used by another unit is refused, remove works, removing a missing barcode gives 404.
- Add-unit API: karung for Beras and jeriken for Minyak saved; duplicate name in any letter case, factor 1, and a fractional factor on a whole-number product are refused.
- Inventory movements table: quantity 0 is refused, update is refused (append-only), nothing is left behind.
- Stock API on Gula: opening 2 karung at 850000 gives 100 kg (average 17000); opening 10 kg at 18000 gives 110 kg (average 17090.9091); damaged 3 kg gives 107; damaged 500 kg is refused ("Stok tidak cukup"); adjustment without a note is refused; adjustment -2 with a note gives 105. The movements list shows 4 rows and the database shows stock 105.000, average 17090.9091.
- Decimal quantity on a whole-number product (Indomie 0.5): refused in the Stock page (browser step 6).
- Stock page (owner only), 7 browser steps passed: menu only for owner, Gula shows 105 kg and 4 history rows, insufficient stock refused, note required for adjustments, opening stock with cost works, whole-number rule, cashier cannot open /stok.
- Low-stock page: build passes and the 6 browser steps passed (appears and disappears when the minimum changes, archived products hidden, cashier can see it).
- Rename unit API: base unit rename also updates the product's base unit name; case-only rename works; a name used by another unit (any letter case) is refused; empty name and unknown id are refused; unit factors are unchanged; 2 `unit.rename` audit rows with old and new names.
- Rename unit screen: build passes and the 7 browser steps passed.
- Stock count API on Gula and Indomie: 3 karung gives -5 (stock 150); repeating it changes nothing; 3 karung + 7 kg gives +7 (stock 157); negative count, fractional count on a whole-number product, and a unit of another product are refused; 2 dus + 3 bungkus gives 83 on Indomie. Average cost is unchanged by counts.
- Stock count screen: build passes and the browser steps passed (preview, no difference, confirm, cancel, whole-number rule, required field).
- Suppliers table: blank name and a duplicate name in any letter case are refused (nothing left behind); a valid supplier is saved.
- Suppliers API: add, duplicate refused, blank refused, clear phone, change note, rename to a used name refused, archive and restore, unknown id 404, cashier refused; audit shows 1 create and 4 updates.
- Suppliers page: build passes and the 7 browser steps passed.
- Purchases tables: payment type outside cash/credit refused; deleting a purchase refused (trigger) and the whole statement rolled back; quantity 0 on an item refused; items cannot be updated or deleted; sequence `purchase_number_seq` works.
- Purchase API: a two-product cash purchase gives PB-000002, total 2420000.00, cost per kg 17200 (Gula) and 14000 (Beras); a 25 kg sack bought for 440000 gives 17600 per kg; credit, unknown supplier, fractional quantity on a whole-number product, changed size on a base unit, and a future date are refused; a failing second line leaves nothing saved; list and detail work. Database after the tests: Gula 280 kg (average 17194.8052), Beras 50 kg (14000.0000), Indomie unchanged, 3 purchase movements.
- Purchase screen: build passes and the 8 browser steps passed.
- Note: stock gained through a stock count is valued at the current average cost (Indomie: 0). For the real store, enter starting stock with its cost as opening stock.
- Payables tables: zero amounts, an invalid payment method, changing or deleting payments, changing the payable amount, and deleting payables are all refused; changing only the due date works; nothing is left behind.
- Credit purchases and payables API: credit purchase PB-000005 (1.760.000) creates a payable; partial payment gives outstanding 1.260.000 (partial); overpayment, more than 2 decimals, and paying a settled payable are refused; the final payment gives paid; due date can be changed but not before the purchase date; a past due date shows overdue; a failing second line saves nothing. Database: Gula 430 kg (average 17312.8964), Beras 150 kg (13866.6667); 7 purchases, 3 payables, 2 payments; audit counts match.
- Payables screen and the credit option in the purchase form: build passes and the 8 browser steps passed.
- Cash shifts table: a second open shift for the same user is refused, a closed shift cannot be changed, a negative opening cash, counted cash without a closing time, and deleting are all refused; nothing is left behind.
- Shifts API: the cashier opens a shift, a second open is refused (409), closing gives expected 100000.00, counted 98000.00, difference -2000.00; closing without an open shift (404), a negative amount (400) and more than 2 decimals (400) are refused; the cashier cannot list all shifts (403) but the owner can; audit shows 1 shift.open and 1 shift.close.
- Shift screen: build passes and the 7 browser steps passed.
- Customers table: a blank name and an unknown price tier are refused; the same name twice is allowed; nothing is left behind.
- Customers API: a customer without a tier gets Eceran; Grosir customer saved; blank name, unknown tier (400) and unknown id (404) refused; tier change, note and deactivate work; the cashier can list customers but cannot add one (403); audit shows 2 customer.create and 2 customer.update.

- Customers page: build passes and the 8 browser steps passed.
- Sales tables: 14 database tests passed (changing a sale other than by cancelling, cancelling without a reason, changing or deleting a cancelled or any sale, a repeated request_id, a negative total, item quantity 0, changing or deleting items and payments, an invalid method, cash given below the amount, QRIS with cash given); a proper cancellation works; nothing is left behind. Migrations 0017 (tables) and 0018 (triggers).
- Receivable tables: amount 0, a changed amount or customer, deleting, a second receivable for one sale, payment amount 0, an invalid method, cash without a shift, and changing or deleting payments are refused; changing only the due date works; nothing is left behind. Migrations 0019 and 0020.
- Cashier product search API: search by name, SKU and exact barcode (a partial barcode finds nothing); Grosir prices for a Grosir customer; unknown and inactive customers refused; the purchase cost is never in the response; no login gives 401.
- Checkout API (cash and QRIS): 6 sales TR-000001 to TR-000006; the same request_id returns the same sale; sale by amount stores exactly Rp5.000; mixed cash and QRIS with change; Grosir customer price; wrong payment total, fractional quantity on a whole-number product, cash given below the amount, QRIS with cash given, and an inactive customer are refused; no open shift gives 409; selling past the stock (Aqua) works with a warning. Database: Gula 367.222, Indomie 78, Aqua -2, average costs unchanged, 7 sale movements, 6 audit rows.
- Kasbon in checkout: a full kasbon sale and a part cash, part kasbon sale create receivables (85000 with due date, and 25000 without); kasbon without a customer, payments plus kasbon not equal to the total, a past due date, no payment at all, and an inactive customer are refused; receipts show the receivable; plain cash sales still work. Database: 2 receivables, Gula 361.222, Indomie 68, 9 sales.
- Shift expected cash: closing a shift with 268500.00 of cash sales gives expected 368500.00, counted 368000.00, difference -500.00; the audit row has cashIn.
- Cashier screen, search and cart: build passes and the 10 browser steps passed.
- Customer choice in the cashier screen: build passes and the 7 browser steps passed.
- Payment and checkout screen: build passes; sales TR-000010 to TR-000013 saved from the browser (cash with change, a mixed cash and kasbon sale for Bu Sari, an Aqua sale past the stock); database stock Gula 355.222, Indomie 63, Aqua -3 and a kasbon of 48000.00 all match. The double-click check and the all-QRIS step were not run in the browser (the replay by request_id is covered by the API tests).
- Sales history API: 13 sales of the day with the right total (Rp1.407.500), an empty day, a bad date refused (400); the owner sees all sales (14, including the owner's TR-000014) while the cashier sees only their own and gets 403 on the owner's sale; the owner's shift closed with expected 3500.00 and difference 0.00.
- Receipt and history screens: build passes; the history list, totals, the receipt with the print preview, and the receipt from the cashier screen work. The store name on the receipt is still the placeholder `WarungOS` (see `STORE_NAME` in ReceiptView.tsx).
- Refund table and permission: invalid refunds (amount 0, method card, cash without a shift, unknown sale) are refused, refunds cannot be changed or deleted, nothing is left behind; the permission sales.cancel is given to the owner only (owner 7 permissions, cashier 2). Migrations 0021 and 0022.
- Cancel sale API (owner only): cashier refused (403), unknown sale (404), a short reason (400), a second cancel (409); cancelling cash, QRIS and part-kasbon sales gives refunds cash 7000, qris 18000 and cash 20000 (the kasbon part is not refunded); an old sale from a closed shift is refused until the owner opens a shift (409) and is then refunded in the owner's shift; the owner shift closes with expected 6500.00 (cashIn -3500.00). Database: stock returns (Gula back to 355.222, Indomie +1), the kasir shift's expected cash is unchanged by cancelled-in-same-shift sales (176500.00 before and after), 4 cancelled sales, 4 refunds (cash refunds have a shift, QRIS none), 4 reversal movements, 4 sale.cancel audit rows. The case of a repaid kasbon blocking a cancellation will be tested in 5.8.
- Cancel button in the history screen: build passes and the browser steps passed (owner only, reason required, a message tells how much money to give back).

## Still to confirm in the browser
- Barcode screen (duplicate, add, remove, cashier view) and Tambah satuan screen.

## Before the store trial
- Sales tables are protected too; any real or test sale can only be cleared by the `postgres` admin after disabling the triggers (sales, sale_items, sale_payments, customer_receivables, receivable_payments).
- The test shifts (closed shifts of `kasir`) are protected by a trigger; the admin account must disable it before clearing them. Test customers (Bu Sari, Warung Pak Budi and any added in browser tests) can be deleted normally.
- Clear test data (products, stock movements, audit rows, and the test purchase PB-TEST, which the triggers protect, so the admin account must disable the trigger first) with the `postgres` admin account, because stock movements are append-only for `warungos_app`.

## Known errors
None.

## Phase 5 decisions (confirmed)
No discounts in the first trial; receipt on screen plus the browser print button; a shift is required before selling; only the owner can cancel a sale, with a reason (see DATABASE_DESIGN.md rules 18 to 22 and TECHNICAL_DECISIONS.md 25 to 28). Only the owner adds or edits customers (a Grosir tier gives lower prices).

## Open questions
- Is the store laptop running Windows? (assumed yes)
- Is kasbon needed in the first trial? (assumed yes)
- Barcode scanner: none yet, barcodes are typed. Choose one with USB HID keyboard mode that sends Enter after a scan (test in Notepad). Receipt printer (58 or 80 mm) still undecided.
- Which hosting for the owner dashboard? (decide before Phase 9)

## Project location
`D:\3. Coding\1. Web\Projects\warungos`

## How to continue
Send `CONTINUE WARUNGOS PROJECT` with this file and any relevant source files.
- Kasbon repayment API: cash, QRIS and transfer repayments, overpayment/3-decimals/zero/future date refused, a repaid kasbon blocks cancelling its sale (409), cancelled sales left out of the list, due date change (owner), audit rows receivable.pay and receivable.update. Closing the kasir shift gave expected 183000.00, which was verified by hand from the data: 100000 opening + 103500 cash payments (all statuses) + 10000 cash repayment - 30500 refunds recorded in that shift. The formula in shifts.ts is correct; an earlier prediction forgot the 3500 refund of TR-000015.
- Kasbon screen: build passed and the browser steps matched the expected results (kasir list, payments, overpayment refused, owner due date).
- Backup: backup-setup.ps1 stored the password in pgpass.conf and the connection test passed. backup.ps1 created a 0.11 MB dump (28 tables with data) and the file was readable by pg_restore. restore-test.ps1 restored it into a temporary database and all 33 checks matched the real database (27 tables, row counts, 23 migrations, sales total 1609500.00, payments total 1301500.00, sequences purchase_number_seq=8 and sale_number_seq=18, 21 protective triggers); the temporary database was dropped. schedule-backup.ps1 created the daily 22:00 task; a manual run gave LastTaskResult 0 and a second dump plus a log line.
- Store name: build passed; receipts show Warung Uye.
- Test data cleanup: backup warungos_2026-12-21_125341.dump made and restore-tested (33 of 33 checks the same), then the cleanup ran in one transaction: sales 0, purchases 0, customers 0, suppliers 0, products 5, users 2, total stock 0.000. The sequences were reset, so the next sale is TR-000001. Not yet checked in the browser: login again, Stok all 0, Riwayat and Kasbon empty.
- Expense tables: migration 0023 (tables) and 0024 (triggers and 6 starting categories) applied; seed gave owner 8 and cashier 2 permissions; typecheck passed; SQL tests E1-E15 passed (25 triggers; duplicate category, append-only update/delete, cash without shift, amount 0, bad method, blank description, double void, blank void reason, truncate of expense_voids all refused; nothing left behind). TRUNCATE of expenses alone is refused by PostgreSQL because expense_voids references it, so the expenses truncate trigger is only proven together with expense_voids.
- Expenses API: 36 of 36 API tests passed (categories: cashier cannot create, duplicate refused, inactive hidden from cashier; expenses: cash needs the recorder's open shift, cashier non-cash refused, cash only with today's date, 3 decimals / zero / blank description / inactive category / future date refused; lists per user and for the owner with totals that skip cancelled rows; cancelling: cashier refused, short reason, unknown id, double cancel refused). TRUNCATE of expenses together with expense_voids is refused by the trigger. Database: 2 expenses (cash 5000 with shift, transfer 250000 without), audit expense.create 2, expense.void 1, expense_category.create 1, expense_category.update 1.
- Shift expected cash with expenses: 18 of 18 API tests passed. Kasir shift 100000 - 5000 + 5000 - 12000 closed at expected 88000.00 (cashIn -12000.00, difference 0.00). Owner shift 50000 - 3000 + 12000 (the cash returned by cancelling the expense of the closed kasir shift) closed at expected 59000.00 (cashIn 9000.00). The closed kasir shift stayed at 88000.00. Database: both shifts closed with the expected figures, and the two expense voids point to the kasir shift and the owner shift.

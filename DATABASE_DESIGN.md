# WarungOS: Database Design (draft)

Columns are finalized phase by phase, through migrations.

## Conventions
- Primary key: `id uuid`
- Every table: `created_at timestamptz`; editable tables also `updated_at`
- Money `numeric(14,2)`, unit cost `numeric(14,4)`, quantity `numeric(14,3)`
- Stock is always counted in the product's base unit
- Master data is archived (`is_active`), not deleted

## Local tables

### Users and security
| Table | Key columns |
|---|---|
| roles | name (unique) |
| permissions | code (unique) |
| role_permissions | role_id, permission_id (unique pair) |
| users | username (unique), password_hash, role_id, is_active |
| sessions | user_id, token_hash, expires_at |
| audit_logs | user_id, action, entity, entity_id, before, after (append-only) |
| store_settings | key (unique), value |

### Catalog and stock
| Table | Key columns |
|---|---|
| categories | name (unique) |
| products | sku (unique), name, category_id, base_unit, allow_decimal_qty, stock_qty, avg_cost, min_stock, is_active |
| product_units | product_id, name, factor > 0 (1 = the base unit; one base unit row per product), is_active |
| price_tiers | name (unique), is_default. Seeded with Eceran (default) and Grosir |
| product_unit_prices | product_unit_id, price_tier_id, price >= 0 (unique pair). A missing Grosir row falls back to Eceran |
| product_barcodes | barcode (unique), product_unit_id |
| price_history | product_unit_id, price_tier_id, old_price, new_price, user_id |
| inventory_movements | product_id, type, qty (signed), unit_cost, ref_type, ref_id, user_id (append-only) |
| stock_opnames / stock_opname_items | counted_qty, system_qty |

Movement types: opening, purchase, sale, return, adjustment, damaged, expired, opname, reversal.

### Purchasing
| Table | Key columns |
|---|---|
| suppliers | name (unique, any letter case), phone, note, is_active |
| purchases | number (unique, PB-000001), supplier_id, purchase_date, supplier_invoice, payment_type (cash, credit), total, status (received, cancelled), note, user_id |
| purchase_items | purchase_id, product_id, product_unit_id, qty, factor (editable per line, see rule 9), unit_cost (per purchase unit), line_total, cost_per_base |
| supplier_payables | purchase_id (unique), supplier_id, amount, due_date (optional). The paid amount and the status (unpaid, partial, paid) are derived from the payments, not stored |
| payable_payments | payable_id, amount > 0, method (cash, transfer), paid_date, note, user_id. Append-only |

### Sales
| Table | Key columns |
|---|---|
| customers | name, phone, price_tier_id (default: Eceran). Wholesale and regular customers use Grosir |
| cash_shifts | user_id, opened_at, closed_at, opening_cash, expected_cash, counted_cash, note. One open shift per user; a closed shift cannot change; no delete |
| sales | number (unique, TR-000001 from sale_number_seq), request_id (unique), business_date (set by the API), user_id, shift_id, customer_id (optional, required for kasbon), price_tier_id (the tier used), total, status (completed, cancelled), cancel reason, cancelled by and when |
| sale_items | sale_id, product_id, product_unit_id, name_snapshot, unit_snapshot, factor, qty, base_qty, price, line_total, cost_snapshot (cost per base unit). No discount in the first trial; it can be added later |
| sale_payments | sale_id, method (cash, qris), amount (the part applied to the sale, > 0), tendered (cash given, cash only, not less than amount). Never edited or deleted; refunds for a cancelled sale are separate records added in Task 5.7 |
| sale_returns | sale_id, reason (required), user_id. One row per return. Append-only |
| sale_return_items | return_id, sale_item_id, qty (in the unit of the sale line), base_qty, amount (money given back for the line, the price paid), disposition (restock or damaged). Append-only |
| sale_refunds | sale_id, method (cash, qris), amount > 0, shift_id (the shift the cash left; required for cash), user_id, return_id (set when the refund belongs to a partial return, empty for the refunds of a cancelled sale). Created when a sale is cancelled or partly returned. Append-only |
| customer_receivables | sale_id (unique, one per sale), customer_id, amount > 0, due_date (optional, the only editable field). Paid amount and status are derived from payments; a receivable whose sale is cancelled counts as void. No delete |
| receivable_payments | receivable_id, amount > 0, method (cash, qris, transfer), paid_date, user_id, shift_id (required for cash, so the money counts in that shift's expected cash), note. Append-only |

### Money and sync
| Table | Key columns |
|---|---|
| expense_categories | name (unique, any letter case), is_active. Starts with Listrik dan air, Sewa, Gaji, Kemasan, Transportasi, Lain-lain |
| expenses | expense_date, category_id, amount > 0, method (cash, transfer, qris), shift_id (the shift the cash left from; required for cash), user_id, description (required). Append-only |
| expense_voids | expense_id (unique), reason (required), shift_id (the shift the cash came back to; required when the expense was cash), user_id. Append-only. An expense is cancelled when a row here exists |
| cash_transactions | direction (in, out), amount, source_type, source_id, shift_id |
| sync_outbox | see OFFLINE_SYNC_DESIGN.md |

## Cloud tables (report copies)
daily_summaries, sale_headers, purchase_headers, expense_entries, stock_levels, debt_balances, cashier_shifts, sync_state.

The owner can only read them (Row Level Security). Only the upload function writes.

## Rules
1. Checkout, receiving, payments, returns, and reversals each run in one database transaction. Product rows are locked while stock changes.
2. `stock_qty` changes only together with an inventory movement.
3. New average = (old qty x old average + received qty x new cost) / (old qty + received qty). If old qty <= 0, the new cost becomes the average. Cost is per base unit.
4. Gross profit = net sales - COGS (from `cost_snapshot`), adjusted for returns.
5. Net profit = gross profit - operating expenses - stock losses.
6. A kasbon sale is revenue on the sale date. Repayment is cash flow, not revenue.
7. Buying stock and paying supplier debt are not expenses or COGS.
8. A repeated `request_id` returns the existing sale instead of creating another.

9. Units and sack sizes. Stock is stored in the base unit. A product unit has a default `factor` (for example sack = 50 kg). The factor on a `purchase_items` row can be changed for that purchase only, so a 25 kg sack from another supplier is received correctly, and the stored factor is a snapshot that never changes later. Cost is converted to the base unit.
10. Prices. The price for a sale line is looked up by (unit, customer's tier). If the tier has no price for that unit, the default tier (Eceran) price is used. The price actually used is copied into `sale_items`.
11. Decimal quantities are allowed only for products with `allow_decimal_qty` (kg, liter). Others must be whole numbers.
12. Selling by amount (for example Rp5.000 of sugar): the cashier enters the amount, the system computes qty = amount / price, rounded to 3 decimals, and `sale_items` keeps the line total that was actually paid, so the total is exact.

13. Stock movements. `inventory_movements.qty` is signed and always in the base unit; `unit_cost` is the cost per base unit at that moment. Rows are append-only (a database trigger refuses update, delete and truncate). Opening stock carries an entered cost and updates the average by rule 3. Positive adjustments, negative adjustments, damaged and expired use the current average cost and never change it. A correction is a new movement, never an edit.
14. Receiving a purchase. A purchase is saved and received in one step (no draft). In one transaction: each product row is locked (in a fixed order), the base quantity is `qty x factor`, the cost per base unit is `unit_cost / factor` rounded to 4 decimals, the average cost is updated by rule 3, one `purchase` movement is written per line (ref_type `purchase`, ref_id the purchase), and `stock_qty` is updated. `line_total = round(qty x unit_cost, 2)` and `total` is the sum of the line totals.
15. Purchases are never edited or deleted. `purchase_items` cannot be updated or deleted and `purchases` cannot be deleted (database triggers). A mistake is fixed by cancelling the purchase, which writes reversal movements (a later task). Purchase numbers come from a database sequence.
16. Credit purchases (`payment_type` credit) create one supplier payable for the purchase total, with an optional due date. Until task 4.3b only cash purchases can be saved.
17. Payables. Paid = sum of the payable's payments; outstanding = amount - paid; status is derived (unpaid, partial, paid), never stored, so it cannot disagree with the payments. A payment cannot exceed the outstanding amount (checked in the API with the payable row locked). Payments are append-only; a mistaken payment is corrected by a later task with a reversal. The payable amount and purchase cannot change (database trigger); only the due date can. Buying on credit moves no cash; paying a payable is cash going out (recorded in Phase 6).
18. Checkout. One transaction: the sale is saved with a client-generated `request_id` (a repeated id returns the existing sale), products are locked in a fixed order, each line price is looked up by (unit, customer's tier) with the Eceran fallback and then copied into `sale_items`, `cost_snapshot` is the product's average cost per base unit at that moment, stock is reduced with a `sale` movement per line, payments are saved, and an audit row is written. Selling more than the recorded stock is allowed (stock can go below 0) and the screen shows a warning.
19. Payments and kasbon. Payments (cash, QRIS entered manually) plus the kasbon part must equal the sale total. A kasbon part needs a customer and creates a customer receivable. Cash change is not stored as a payment: `payments.amount` is only the part applied to the sale and `tendered` keeps the cash given.
20. Shifts. A cashier must have an open shift to sell. Opening records the starting cash; closing records the counted cash and the expected cash, so the difference is visible. Expected cash = starting cash + cash payments of every sale made in that shift (even if cancelled later) + cash kasbon repayments received in that shift - cash refunds recorded against that shift - cash expenses recorded in that shift + cash returned by cancelled expenses recorded in that shift (rule 24). One open shift per user. A closed shift cannot change.
21. Cancelling a sale is done by the owner only (permission `sales.cancel`), with a reason. It never deletes: the sale becomes `cancelled`, stock returns through `reversal` movements at the cost snapshot (the average cost of the product is not changed), and the money paid is refunded with `sale_refunds` records. A cash refund is recorded against the sale's own shift if it is still open, otherwise against the cancelling user's open shift (one must be open). A QRIS refund needs no shift. The kasbon part is not refunded: the receivable counts as void because its sale is cancelled. A sale whose kasbon already has repayments cannot be cancelled.
22. Receipts. The receipt is shown on screen and printed with the browser's print function. Printer-specific output is a later task.

23. Expenses. An expense row never changes and is never deleted (database triggers). Cancelling an expense adds one `expense_voids` row with a reason, so the status (completed or cancelled) is derived and cannot disagree with the rows. Only cash expenses touch the cash drawer: a cash expense is recorded against the recorder's open shift and always uses the day it is recorded; transfer and QRIS expenses can use an earlier date and need no shift. Expenses are operating costs; buying stock and paying supplier debt are not expenses (rule 7).
24. Expected shift cash (from task 6.1c) = opening cash + cash payments of the shift's sales + cash kasbon repayments - cash refunds - cash expenses of the shift + cash returned by cancelled expenses recorded in the shift. A cancelled cash expense returns its money in the expense's own shift if that shift is still open, otherwise in the open shift of the person cancelling (same idea as refunds, rule 21), so a closed shift never changes. Who may do what: the owner (`expenses.manage`) records expenses of any method, manages categories and cancels expenses; a cashier (`pos.use`) records cash expenses from their own open shift.

25. Partial returns (from task 6.2). Only the owner returns goods (permission `sales.cancel`), with a reason. A return takes lines from one completed sale: for each line a quantity (the total returned for that line can never exceed what was sold) and whether the goods are `restock` or `damaged`. The money given back is the price paid at the time (no discounts exist yet), through the payment methods the sale was paid with, never more per method than was paid minus what was already refunded. The refund rows go in `sale_refunds` with `return_id`, so the shift's expected cash (rule 20) needs no change. Restocked goods return through a `return` movement at the cost snapshot and do not change the average cost; damaged goods add no stock and are the stock loss for the profit report. A sale that has a kasbon cannot be returned (cancel the whole sale instead), and a sale that has returns cannot be cancelled afterwards, because the cancellation would refund and restock the same goods twice. Nothing is ever edited or deleted.

## Indexes (initial)
product_barcodes(barcode), product_unit_prices(product_unit_id, price_tier_id), products(name), sales(business_date), sale_items(sale_id), inventory_movements(product_id, created_at), sync_outbox(status, next_attempt_at).

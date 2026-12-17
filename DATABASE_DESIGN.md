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
| products | sku (unique), name, category_id, base_unit, stock_qty, avg_cost, min_stock |
| product_units | product_id, name, factor > 0, sell_price >= 0 |
| product_barcodes | barcode (unique), product_unit_id |
| price_history | product_unit_id, old_price, new_price, user_id |
| inventory_movements | product_id, type, qty (signed), unit_cost, ref_type, ref_id, user_id (append-only) |
| stock_opnames / stock_opname_items | counted_qty, system_qty |

Movement types: purchase, sale, return, adjustment, damaged, expired, opname, reversal.

### Purchasing
| Table | Key columns |
|---|---|
| suppliers | name, phone |
| purchases | number (unique), supplier_id, total, payment_type, status |
| purchase_items | purchase_id, product_unit_id, qty, factor, unit_cost |
| supplier_payables | purchase_id, amount, due_date, status |
| payable_payments | payable_id, amount > 0, method |

### Sales
| Table | Key columns |
|---|---|
| customers | name, phone |
| cash_shifts | user_id, opened_at, closed_at, opening_cash, counted_cash |
| sales | number (unique), request_id (unique), business_date, user_id, shift_id, customer_id, total, status |
| sale_items | sale_id, product_id, name_snapshot, unit_snapshot, factor, qty, price, cost_snapshot, discount |
| payments | sale_id, method (cash, qris), amount |
| sales_returns / sales_return_items | sale_id, sale_item_id, qty, refund |
| customer_receivables | sale_id, customer_id, amount, due_date, status |
| receivable_payments | receivable_id, amount > 0, method |

### Money and sync
| Table | Key columns |
|---|---|
| expense_categories | name |
| expenses | category_id, amount > 0, business_date, user_id |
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

## Indexes (initial)
product_barcodes(barcode), products(name), sales(business_date), sale_items(sale_id), inventory_movements(product_id, created_at), sync_outbox(status, next_attempt_at).

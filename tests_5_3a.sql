\set ON_ERROR_STOP off

\echo
\echo ===== T1 update total of a sale -> ERROR (only the cancellation fields can change)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
UPDATE sales SET total = 1 WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T2 cancel without reason -> ERROR sales_cancel_consistent
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
UPDATE sales SET status='cancelled' WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T3 proper cancel -> UPDATE 1, then change again -> ERROR (cancelled sale cannot be changed)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
UPDATE sales SET status='cancelled', cancel_reason='salah input', cancelled_by=(SELECT id FROM users WHERE username='firnando'), cancelled_at=now() WHERE number='TR-TEST';
UPDATE sales SET cancel_reason='lain' WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T4 delete a sale -> ERROR (cannot be deleted)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
DELETE FROM sales WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T5 same request_id twice -> ERROR unique
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST2', request_id, business_date, user_id, shift_id, price_tier_id, 5 FROM sales WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T6 negative total -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), -1 FROM cash_shifts s WHERE s.closed_at IS NULL;
ROLLBACK;

\echo
\echo ===== T7 item with quantity 0 -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_items (sale_id, product_id, product_unit_id, name_snapshot, unit_snapshot, factor, qty, base_qty, price, line_total, cost_snapshot)
SELECT sa.id, p.id, u.id, 'Gula', 'kg', 1, 0, 0, 17000, 0, 17000
FROM sales sa, products p JOIN product_units u ON u.product_id = p.id
WHERE sa.number = 'TR-TEST' AND p.sku = 'GULA' LIMIT 1;
ROLLBACK;

\echo
\echo ===== T8 valid item (INSERT 0 1), then update -> ERROR (append-only)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_items (sale_id, product_id, product_unit_id, name_snapshot, unit_snapshot, factor, qty, base_qty, price, line_total, cost_snapshot)
SELECT sa.id, p.id, u.id, 'Gula', 'kg', 1, 2, 2, 17000, 34000, 17000
FROM sales sa, products p JOIN product_units u ON u.product_id = p.id
WHERE sa.number = 'TR-TEST' AND p.sku = 'GULA' LIMIT 1;
UPDATE sale_items SET qty = 3;
ROLLBACK;

\echo
\echo ===== T9 valid item (INSERT 0 1), then delete -> ERROR (append-only)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_items (sale_id, product_id, product_unit_id, name_snapshot, unit_snapshot, factor, qty, base_qty, price, line_total, cost_snapshot)
SELECT sa.id, p.id, u.id, 'Gula', 'kg', 1, 2, 2, 17000, 34000, 17000
FROM sales sa, products p JOIN product_units u ON u.product_id = p.id
WHERE sa.number = 'TR-TEST' AND p.sku = 'GULA' LIMIT 1;
DELETE FROM sale_items;
ROLLBACK;

\echo
\echo ===== T10 payment method card -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_payments (sale_id, method, amount, tendered) SELECT id, 'card', 10000, NULL FROM sales WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T11 cash tendered less than amount -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_payments (sale_id, method, amount, tendered) SELECT id, 'cash', 10000, 5000 FROM sales WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T12 qris with tendered -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_payments (sale_id, method, amount, tendered) SELECT id, 'qris', 10000, 10000 FROM sales WHERE number='TR-TEST';
ROLLBACK;

\echo
\echo ===== T13 valid cash payment with change (INSERT 0 1), then update -> ERROR (append-only)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_payments (sale_id, method, amount, tendered) SELECT id, 'cash', 10000, 20000 FROM sales WHERE number='TR-TEST';
UPDATE sale_payments SET amount = 1;
ROLLBACK;

\echo
\echo ===== T14 valid payment (INSERT 0 1), then delete -> ERROR (append-only)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO sale_payments (sale_id, method, amount, tendered) SELECT id, 'cash', 10000, 20000 FROM sales WHERE number='TR-TEST';
DELETE FROM sale_payments;
ROLLBACK;

\echo
\echo ===== FINAL: all three must be 0
SELECT (SELECT count(*) FROM sales) AS sales, (SELECT count(*) FROM sale_items) AS items, (SELECT count(*) FROM sale_payments) AS payments;

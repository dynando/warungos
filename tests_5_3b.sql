\set ON_ERROR_STOP off

\echo
\echo ===== R1 receivable amount 0 -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 0 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
ROLLBACK;

\echo
\echo ===== R2 valid receivable (INSERT 0 1), then change amount -> ERROR
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
UPDATE customer_receivables SET amount = 1;
ROLLBACK;

\echo
\echo ===== R3 valid receivable, then delete -> ERROR
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
DELETE FROM customer_receivables;
ROLLBACK;

\echo
\echo ===== R4 valid receivable, change only due_date -> UPDATE 1 (allowed), then change sale_id -> ERROR
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
UPDATE customer_receivables SET due_date = '2027-01-31';
UPDATE customer_receivables SET customer_id = (SELECT id FROM customers ORDER BY name DESC LIMIT 1), amount = amount + 1;
ROLLBACK;

\echo
\echo ===== R5 second receivable for the same sale -> ERROR unique
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 5000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 5000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
ROLLBACK;

\echo
\echo ===== R6 payment amount 0 -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
INSERT INTO receivable_payments (receivable_id, amount, method, paid_date, user_id, shift_id) SELECT r.id, 0, 'qris', '2026-12-20', sa.user_id, sa.shift_id FROM customer_receivables r JOIN sales sa ON sa.id=r.sale_id;
ROLLBACK;

\echo
\echo ===== R7 payment method card -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
INSERT INTO receivable_payments (receivable_id, amount, method, paid_date, user_id, shift_id) SELECT r.id, 1000, 'card', '2026-12-20', sa.user_id, sa.shift_id FROM customer_receivables r JOIN sales sa ON sa.id=r.sale_id;
ROLLBACK;

\echo
\echo ===== R8 cash payment without a shift -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
INSERT INTO receivable_payments (receivable_id, amount, method, paid_date, user_id, shift_id) SELECT r.id, 1000, 'cash', '2026-12-20', sa.user_id, NULL FROM customer_receivables r JOIN sales sa ON sa.id=r.sale_id;
ROLLBACK;

\echo
\echo ===== R9 valid qris payment without shift (INSERT 0 1), then update -> ERROR
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
INSERT INTO receivable_payments (receivable_id, amount, method, paid_date, user_id, shift_id) SELECT r.id, 1000, 'qris', '2026-12-20', sa.user_id, NULL FROM customer_receivables r JOIN sales sa ON sa.id=r.sale_id;
UPDATE receivable_payments SET amount = 2;
ROLLBACK;

\echo
\echo ===== R10 valid cash payment with shift (INSERT 0 1), then delete -> ERROR
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='kasir';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL;
INSERT INTO customer_receivables (sale_id, customer_id, amount) SELECT sa.id, c.id, 10000 FROM sales sa, customers c WHERE sa.number='TR-TEST' ORDER BY c.name LIMIT 1;
INSERT INTO receivable_payments (receivable_id, amount, method, paid_date, user_id, shift_id) SELECT r.id, 1000, 'cash', '2026-12-20', sa.user_id, sa.shift_id FROM customer_receivables r JOIN sales sa ON sa.id=r.sale_id;
DELETE FROM receivable_payments;
ROLLBACK;

\echo
\echo ===== FINAL: both must be 0
SELECT (SELECT count(*) FROM customer_receivables) AS receivables, (SELECT count(*) FROM receivable_payments) AS payments;

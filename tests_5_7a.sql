\set ON_ERROR_STOP off

\echo
\echo ===== F1 refund amount 0 -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='firnando';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL AND s.user_id = (SELECT id FROM users WHERE username='firnando');
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id) SELECT sa.id, 'qris', 0, NULL, sa.user_id FROM sales sa WHERE sa.number='TR-TEST';
ROLLBACK;

\echo
\echo ===== F2 refund method card -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='firnando';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL AND s.user_id = (SELECT id FROM users WHERE username='firnando');
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id) SELECT sa.id, 'card', 1000, NULL, sa.user_id FROM sales sa WHERE sa.number='TR-TEST';
ROLLBACK;

\echo
\echo ===== F3 cash refund without a shift -> ERROR check
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='firnando';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL AND s.user_id = (SELECT id FROM users WHERE username='firnando');
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id) SELECT sa.id, 'cash', 1000, NULL, sa.user_id FROM sales sa WHERE sa.number='TR-TEST';
ROLLBACK;

\echo
\echo ===== F4 valid qris refund (INSERT 0 1), then update -> ERROR (append-only)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='firnando';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL AND s.user_id = (SELECT id FROM users WHERE username='firnando');
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id) SELECT sa.id, 'qris', 1000, NULL, sa.user_id FROM sales sa WHERE sa.number='TR-TEST';
UPDATE sale_refunds SET amount = 2;
ROLLBACK;

\echo
\echo ===== F5 valid cash refund with a shift (INSERT 0 1), then delete -> ERROR (append-only)
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash) SELECT id, 0 FROM users WHERE username='firnando';
INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
SELECT 'TR-TEST', gen_random_uuid(), '2026-12-20', s.user_id, s.id, (SELECT id FROM price_tiers WHERE is_default), 10000
FROM cash_shifts s WHERE s.closed_at IS NULL AND s.user_id = (SELECT id FROM users WHERE username='firnando');
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id) SELECT sa.id, 'cash', 1000, sa.shift_id, sa.user_id FROM sales sa WHERE sa.number='TR-TEST';
DELETE FROM sale_refunds;
ROLLBACK;

\echo
\echo ===== F6 refund of a sale that does not exist -> ERROR foreign key
BEGIN;
INSERT INTO sale_refunds (sale_id, method, amount, user_id) SELECT gen_random_uuid(), 'qris', 1000, id FROM users WHERE username='firnando';
ROLLBACK;

\echo
\echo ===== FINAL: both must be 0
SELECT (SELECT count(*) FROM sale_refunds) AS refunds, (SELECT count(*) FROM sales WHERE number = 'TR-TEST') AS test_sales;

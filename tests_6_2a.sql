-- Tes 6.2a. Setiap blok memakai BEGIN ... ROLLBACK, jadi tidak ada data tes yang tertinggal.
-- Baris "harus ERROR" memang harus menampilkan pesan error.
-- Syarat: user firnando tidak sedang punya shift terbuka.

-- Fungsi bantu yang hanya hidup selama sesi ini: membuat satu penjualan tes lengkap dengan satu barang
CREATE FUNCTION pg_temp.make_sale() RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_user uuid;
  v_shift uuid;
  v_sale uuid;
BEGIN
  SELECT id INTO v_user FROM users WHERE username = 'firnando';
  INSERT INTO cash_shifts (user_id, opening_cash) VALUES (v_user, 0) RETURNING id INTO v_shift;
  INSERT INTO sales (number, request_id, business_date, user_id, shift_id, price_tier_id, total)
  VALUES ('TR-TEST01', gen_random_uuid(), current_date, v_user, v_shift,
          (SELECT id FROM price_tiers WHERE is_default), 10000)
  RETURNING id INTO v_sale;
  INSERT INTO sale_items (sale_id, product_id, product_unit_id, name_snapshot, unit_snapshot, factor,
                          qty, base_qty, price, line_total, cost_snapshot)
  SELECT v_sale, p.id, pu.id, p.name, pu.name, 1, 2, 2, 5000, 10000, 3000
  FROM products p JOIN product_units pu ON pu.product_id = p.id AND pu.is_base
  LIMIT 1;
  RETURN v_sale;
END
$$;

\echo '--- R1: jumlah trigger pelindung (harus 29 = 25 lama + 4 baru)'
SELECT count(*) AS jumlah_trigger FROM pg_trigger WHERE NOT tgisinternal;

\echo '--- R2: retur lengkap tersimpan (harus 1 | 1 | 1)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'barang tidak sesuai', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
INSERT INTO sale_return_items (return_id, sale_item_id, qty, base_qty, amount, disposition)
SELECT (SELECT id FROM sale_returns LIMIT 1), (SELECT id FROM sale_items LIMIT 1), 1, 1, 5000, 'restock';
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id, return_id)
SELECT s.id, 'cash', 5000, s.shift_id, s.user_id, (SELECT id FROM sale_returns LIMIT 1)
FROM sales s WHERE s.number = 'TR-TEST01';
SELECT (SELECT count(*) FROM sale_returns) AS retur,
       (SELECT count(*) FROM sale_return_items) AS barang_retur,
       (SELECT count(*) FROM sale_refunds WHERE return_id IS NOT NULL) AS refund_retur;
ROLLBACK;

\echo '--- R3: retur diubah (harus ERROR: sale_returns is append-only)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
UPDATE sale_returns SET reason = 'ubah';
ROLLBACK;

\echo '--- R4: retur dihapus (harus ERROR: sale_returns is append-only)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
DELETE FROM sale_returns;
ROLLBACK;

\echo '--- R5: barang retur diubah (harus ERROR: sale_return_items is append-only)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
INSERT INTO sale_return_items (return_id, sale_item_id, qty, base_qty, amount, disposition)
SELECT (SELECT id FROM sale_returns LIMIT 1), (SELECT id FROM sale_items LIMIT 1), 1, 1, 5000, 'restock';
UPDATE sale_return_items SET qty = 2;
ROLLBACK;

\echo '--- R6: barang retur dihapus (harus ERROR: sale_return_items is append-only)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
INSERT INTO sale_return_items (return_id, sale_item_id, qty, base_qty, amount, disposition)
SELECT (SELECT id FROM sale_returns LIMIT 1), (SELECT id FROM sale_items LIMIT 1), 1, 1, 5000, 'restock';
DELETE FROM sale_return_items;
ROLLBACK;

\echo '--- R7: alasan retur kosong (harus ERROR: sale_returns_reason_not_blank)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, '   ', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
ROLLBACK;

\echo '--- R8: jumlah retur 0 (harus ERROR: sale_return_items_qty_positive)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
INSERT INTO sale_return_items (return_id, sale_item_id, qty, base_qty, amount, disposition)
SELECT (SELECT id FROM sale_returns LIMIT 1), (SELECT id FROM sale_items LIMIT 1), 0, 0, 5000, 'restock';
ROLLBACK;

\echo '--- R9: status barang tidak dikenal (harus ERROR: sale_return_items_disposition_valid)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
INSERT INTO sale_return_items (return_id, sale_item_id, qty, base_qty, amount, disposition)
SELECT (SELECT id FROM sale_returns LIMIT 1), (SELECT id FROM sale_items LIMIT 1), 1, 1, 5000, 'hilang';
ROLLBACK;

\echo '--- R10: uang kembali negatif (harus ERROR: sale_return_items_amount_nonneg)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_returns (sale_id, reason, user_id)
SELECT s.id, 'tes', s.user_id FROM sales s WHERE s.number = 'TR-TEST01';
INSERT INTO sale_return_items (return_id, sale_item_id, qty, base_qty, amount, disposition)
SELECT (SELECT id FROM sale_returns LIMIT 1), (SELECT id FROM sale_items LIMIT 1), 1, 1, -1, 'restock';
ROLLBACK;

\echo '--- R11: refund menunjuk retur yang tidak ada (harus ERROR: foreign key)'
BEGIN;
SELECT pg_temp.make_sale();
INSERT INTO sale_refunds (sale_id, method, amount, shift_id, user_id, return_id)
SELECT s.id, 'cash', 5000, s.shift_id, s.user_id, gen_random_uuid()
FROM sales s WHERE s.number = 'TR-TEST01';
ROLLBACK;

\echo '--- R12: kosongkan sale_return_items (harus ERROR: sale_return_items is append-only)'
BEGIN;
TRUNCATE TABLE sale_return_items;
ROLLBACK;

\echo '--- R13: kosongkan sale_returns bersama tabel yang merujuknya (harus ERROR: append-only)'
BEGIN;
TRUNCATE TABLE sale_returns, sale_return_items, sale_refunds;
ROLLBACK;

\echo '--- Akhir: tidak ada data tes yang tertinggal (harus 0 | 0 | 0 | 0)'
SELECT (SELECT count(*) FROM sale_returns) AS retur,
       (SELECT count(*) FROM sale_return_items) AS barang_retur,
       (SELECT count(*) FROM sales) AS penjualan,
       (SELECT count(*) FROM sale_refunds) AS refund;
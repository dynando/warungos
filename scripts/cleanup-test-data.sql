-- WarungOS - cleanup-test-data.sql
-- Dijalankan oleh cleanup-test-data.ps1 sebagai admin postgres. Jangan dijalankan manual tanpa backup.
-- Semuanya satu transaksi: kalau satu pemeriksaan gagal, tidak ada yang berubah.

\set ON_ERROR_STOP on

BEGIN;

-- Hanya berlaku di transaksi ini: trigger pelindung tidak aktif, dan kembali normal setelah COMMIT
SET LOCAL session_replication_role = replica;

-- Catat jumlah baris tabel yang harus tetap utuh
CREATE TEMP TABLE keep_before AS
SELECT 'users' AS t, count(*) AS n FROM users
UNION ALL SELECT 'roles', count(*) FROM roles
UNION ALL SELECT 'permissions', count(*) FROM permissions
UNION ALL SELECT 'role_permissions', count(*) FROM role_permissions
UNION ALL SELECT 'categories', count(*) FROM categories
UNION ALL SELECT 'price_tiers', count(*) FROM price_tiers
UNION ALL SELECT 'products', count(*) FROM products
UNION ALL SELECT 'product_units', count(*) FROM product_units
UNION ALL SELECT 'product_unit_prices', count(*) FROM product_unit_prices
UNION ALL SELECT 'product_barcodes', count(*) FROM product_barcodes
UNION ALL SELECT 'price_history', count(*) FROM price_history
UNION ALL SELECT 'triggers', count(*) FROM pg_trigger WHERE NOT tgisinternal;

-- Kosongkan semua data transaksi. Tanpa CASCADE, jadi kalau ada tabel lain yang bergantung, perintah ini gagal
-- (aman) dan tidak menghapus lebih dari yang direncanakan.
TRUNCATE TABLE
  sale_refunds,
  receivable_payments,
  customer_receivables,
  sale_payments,
  sale_items,
  sales,
  cash_shifts,
  payable_payments,
  supplier_payables,
  purchase_items,
  purchases,
  inventory_movements,
  sessions,
  audit_logs,
  customers,
  suppliers;

-- Nomor penjualan dan pembelian mulai dari awal
ALTER SEQUENCE public.sale_number_seq RESTART WITH 1;
ALTER SEQUENCE public.purchase_number_seq RESTART WITH 1;

-- Stok disimpan di produk, jadi harus ikut nol setelah riwayat stok dikosongkan
UPDATE products SET stock_qty = 0, avg_cost = 0;

-- Pemeriksaan. Kalau ada yang gagal, seluruh transaksi dibatalkan.
DO $$
DECLARE
  leftover bigint;
  bad bigint;
BEGIN
  SELECT
    (SELECT count(*) FROM sale_refunds) + (SELECT count(*) FROM receivable_payments)
    + (SELECT count(*) FROM customer_receivables) + (SELECT count(*) FROM sale_payments)
    + (SELECT count(*) FROM sale_items) + (SELECT count(*) FROM sales)
    + (SELECT count(*) FROM cash_shifts) + (SELECT count(*) FROM payable_payments)
    + (SELECT count(*) FROM supplier_payables) + (SELECT count(*) FROM purchase_items)
    + (SELECT count(*) FROM purchases) + (SELECT count(*) FROM inventory_movements)
    + (SELECT count(*) FROM sessions) + (SELECT count(*) FROM audit_logs)
    + (SELECT count(*) FROM customers) + (SELECT count(*) FROM suppliers)
  INTO leftover;
  IF leftover <> 0 THEN
    RAISE EXCEPTION 'Masih ada % baris di tabel yang seharusnya kosong', leftover;
  END IF;

  SELECT count(*) INTO bad FROM products WHERE stock_qty <> 0 OR avg_cost <> 0;
  IF bad <> 0 THEN
    RAISE EXCEPTION '% produk belum bernilai stok 0 dan modal 0', bad;
  END IF;

  SELECT count(*) INTO bad FROM sale_number_seq WHERE is_called;
  IF bad <> 0 THEN
    RAISE EXCEPTION 'Nomor penjualan belum kembali ke awal';
  END IF;
  SELECT count(*) INTO bad FROM purchase_number_seq WHERE is_called;
  IF bad <> 0 THEN
    RAISE EXCEPTION 'Nomor pembelian belum kembali ke awal';
  END IF;

  SELECT count(*) INTO bad FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'O';
  IF bad <> 0 THEN
    RAISE EXCEPTION '% trigger tidak aktif', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM (
    SELECT 'users' AS t, count(*) AS n FROM users
    UNION ALL SELECT 'roles', count(*) FROM roles
    UNION ALL SELECT 'permissions', count(*) FROM permissions
    UNION ALL SELECT 'role_permissions', count(*) FROM role_permissions
    UNION ALL SELECT 'categories', count(*) FROM categories
    UNION ALL SELECT 'price_tiers', count(*) FROM price_tiers
    UNION ALL SELECT 'products', count(*) FROM products
    UNION ALL SELECT 'product_units', count(*) FROM product_units
    UNION ALL SELECT 'product_unit_prices', count(*) FROM product_unit_prices
    UNION ALL SELECT 'product_barcodes', count(*) FROM product_barcodes
    UNION ALL SELECT 'price_history', count(*) FROM price_history
    UNION ALL SELECT 'triggers', count(*) FROM pg_trigger WHERE NOT tgisinternal
  ) AS after
  JOIN keep_before AS before ON before.t = after.t
  WHERE before.n <> after.n;
  IF bad <> 0 THEN
    RAISE EXCEPTION 'Ada tabel yang seharusnya tetap utuh tetapi jumlah barisnya berubah';
  END IF;
END
$$;

COMMIT;

SELECT 'SELESAI: data uji coba sudah dibersihkan' AS hasil;
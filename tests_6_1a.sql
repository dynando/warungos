-- Tes 6.1a. Setiap blok memakai BEGIN ... ROLLBACK, jadi tidak ada data tes yang tertinggal.
-- Baris "harus ERROR" memang harus menampilkan pesan error.

\echo '--- E1: kategori awal ada 6 (harus 6)'
SELECT count(*) AS jumlah_kategori FROM expense_categories;

\echo '--- E2: jumlah trigger pelindung (harus 25 = 21 lama + 4 baru)'
SELECT count(*) AS jumlah_trigger FROM pg_trigger WHERE NOT tgisinternal;

\echo '--- E3: nama kategori kembar beda huruf besar (harus ERROR: duplicate key)'
BEGIN;
INSERT INTO expense_categories (name) VALUES ('LISTRIK DAN AIR');
ROLLBACK;

\echo '--- E4: pengeluaran transfer tersimpan (harus 1), lalu dihapus (harus ERROR: append-only)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Sewa'), 10000, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
SELECT count(*) AS tersimpan FROM expenses;
DELETE FROM expenses;
ROLLBACK;

\echo '--- E5: pengeluaran diubah (harus ERROR: append-only)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Sewa'), 10000, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
UPDATE expenses SET amount = 1;
ROLLBACK;

\echo '--- E6: pengeluaran tunai tanpa shift (harus ERROR: expenses_cash_needs_shift)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Kemasan'), 5000, 'cash',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
ROLLBACK;

\echo '--- E7: jumlah 0 (harus ERROR: expenses_amount_positive)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Kemasan'), 0, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
ROLLBACK;

\echo '--- E8: cara bayar tidak dikenal (harus ERROR: expenses_method_valid)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Kemasan'), 5000, 'kartu',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
ROLLBACK;

\echo '--- E9: keterangan kosong (harus ERROR: expenses_description_not_blank)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Kemasan'), 5000, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), '   ';
ROLLBACK;

\echo '--- E10: pengeluaran tunai dengan shift tersimpan, dibatalkan (harus 1 dan 1), pembatalan kedua (harus ERROR: duplicate key)'
BEGIN;
INSERT INTO cash_shifts (user_id, opening_cash)
SELECT id, 0 FROM users WHERE username = 'firnando';
INSERT INTO expenses (expense_date, category_id, amount, method, shift_id, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Kemasan'), 5000, 'cash',
       (SELECT id FROM cash_shifts LIMIT 1), (SELECT id FROM users WHERE username = 'firnando'), 'plastik';
INSERT INTO expense_voids (expense_id, reason, shift_id, user_id)
SELECT (SELECT id FROM expenses LIMIT 1), 'salah catat', (SELECT id FROM cash_shifts LIMIT 1),
       (SELECT id FROM users WHERE username = 'firnando');
SELECT (SELECT count(*) FROM expenses) AS pengeluaran, (SELECT count(*) FROM expense_voids) AS pembatalan;
INSERT INTO expense_voids (expense_id, reason, shift_id, user_id)
SELECT (SELECT id FROM expenses LIMIT 1), 'lagi', (SELECT id FROM cash_shifts LIMIT 1),
       (SELECT id FROM users WHERE username = 'firnando');
ROLLBACK;

\echo '--- E11: alasan pembatalan kosong (harus ERROR: expense_voids_reason_not_blank)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Sewa'), 10000, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
INSERT INTO expense_voids (expense_id, reason, user_id)
SELECT (SELECT id FROM expenses LIMIT 1), '  ', (SELECT id FROM users WHERE username = 'firnando');
ROLLBACK;

\echo '--- E12: pembatalan diubah (harus ERROR: append-only)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Sewa'), 10000, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
INSERT INTO expense_voids (expense_id, reason, user_id)
SELECT (SELECT id FROM expenses LIMIT 1), 'salah', (SELECT id FROM users WHERE username = 'firnando');
UPDATE expense_voids SET reason = 'ubah';
ROLLBACK;

\echo '--- E13: pembatalan dihapus (harus ERROR: append-only)'
BEGIN;
INSERT INTO expenses (expense_date, category_id, amount, method, user_id, description)
SELECT current_date, (SELECT id FROM expense_categories WHERE name = 'Sewa'), 10000, 'transfer',
       (SELECT id FROM users WHERE username = 'firnando'), 'tes';
INSERT INTO expense_voids (expense_id, reason, user_id)
SELECT (SELECT id FROM expenses LIMIT 1), 'salah', (SELECT id FROM users WHERE username = 'firnando');
DELETE FROM expense_voids;
ROLLBACK;

\echo '--- E14: kosongkan tabel expenses (harus ERROR: append-only)'
BEGIN;
TRUNCATE TABLE expenses;
ROLLBACK;

\echo '--- E15: kosongkan tabel expense_voids (harus ERROR: append-only)'
BEGIN;
TRUNCATE TABLE expense_voids;
ROLLBACK;

\echo '--- Akhir: tidak ada data tes yang tertinggal (harus 0 | 0 | 0)'
SELECT (SELECT count(*) FROM expenses) AS pengeluaran,
       (SELECT count(*) FROM expense_voids) AS pembatalan,
       (SELECT count(*) FROM cash_shifts) AS shift;
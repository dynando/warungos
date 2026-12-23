# WarungOS: Store Trial Checklist

**Store name:** Warung Uye (printed on receipts)
**Last updated:** 2026-12-21

Nothing below is ticked until it has really been done and checked. Do the list in order.

## A. Before the first real day

### A1. Accounts
- [ ] Owner account `firnando` uses a strong password that is used nowhere else.
- [ ] Create a real cashier account for each person who will sell (the Users page). Do not share one account.
- [ ] Delete or deactivate the test cashier `kasir` (or change its password to a strong one).
- [ ] Never write passwords in chat, in files in the project, or on the screen of the laptop.

### A2. Real data
- [x] Decision (2026-12-21): the test products (GULA, BERAS, IND-GRG, MINYAK, AQUA-600) are kept as the first real products. The cleanup sets their stock and average cost to 0. Correct their names, units and prices on the Products page if needed.
- [ ] Enter the real products: name, base unit, sale units (for example sack or carton), Eceran and Grosir prices, barcodes if they are typed.
- [ ] Enter the real suppliers.
- [ ] Enter the real kasbon customers with their price tier (Grosir for "langganan").
- [ ] Enter the real opening stock with a stock count (opname) so the system stock matches the shelf.
- [ ] Enter the real average cost for each product through a purchase (or the first real purchase), because a sale needs a cost to show profit later.

### A3. Test data cleanup (needs the owner's go-ahead, see section B)
- [x] Run `scripts\cleanup-test-data.ps1` (it makes a backup and runs the restore test itself first) and check the result it prints. Done 2026-12-21: sales 0, purchases 0, customers 0, suppliers 0, products 5, users 2, stock 0.
- [ ] Log in again, then check Stok (all 0), Riwayat (empty) and Kasbon (empty).

### A4. Equipment
- [ ] Print one receipt on the real printer from the browser (`Cetak struk`). Check the paper width and that only the receipt prints.
- [ ] Barcode scanner: not available yet. Barcodes are typed. When a scanner is bought, test that it types the code and presses Enter in the Kasir search box.
- [ ] The laptop stays plugged in during opening hours. Check the power settings so it does not sleep while the store is open.

### A5. Backup
- [x] Daily backup at 22:00 (Windows Task Scheduler), 14 newest kept in `D:\warungos-backups`.
- [ ] Copy `D:\warungos-backups` to a flash drive or another disk once a week. A backup on the same laptop does not survive a stolen or broken laptop.
- [ ] Once a month, run `scripts\restore-test.ps1` again.

## B. Test data cleanup (script ready, not yet run)

Protected tables can only be emptied by an administrator after the protective triggers are switched off. This is destructive, so it is a separate step that starts only after the owner says go.

1. Make a backup and pass the restore test. Keep that backup file somewhere safe as the record of the test period.
2. Decide what to keep. Usual choice: keep users, roles, permissions, price tiers, categories; remove everything created during testing (sales, shifts, kasbon, purchases, payables, stock movements, audit log, sessions, test customers, test suppliers, test products).
3. A tested script switches triggers off, empties the tables, resets the number sequences (`sale_number_seq`, `purchase_number_seq`), switches the triggers on again, and checks that all 21 protective triggers are back.
4. After the cleanup: log in, open a shift, make one sale and cancel it to see that everything works, then clear that one sale too, or leave it and note it.

Decided: the test products stay. Everyone is logged out by the cleanup (sessions are emptied); log in again afterwards.

## C. First real day

- [ ] Backup ran the night before (check `D:\warungos-backups\backup.log`).
- [ ] Cashier opens a shift with the real opening cash.
- [ ] Sell as normal: cash, QRIS, kasbon. A mistake is fixed by the owner cancelling the sale (with a reason), never by editing.
- [ ] At closing the cashier counts the drawer and closes the shift. Write down any difference.
- [ ] Owner checks Riwayat and Kasbon at the end of the day.
- [ ] Write down every problem in a notebook (what happened, what was on screen). Bring it to the next session.

## D. Rules during the trial

- Selling more than the recorded stock is allowed with a warning. Fix the stock with a stock count when the warning appears.
- A paid kasbon instalment cannot be edited or deleted. A sale whose kasbon already has instalments cannot be cancelled yet (reversal of instalments is a later task).
- Cashiers never see purchase costs.
- If the laptop or the server stops mid-sale, reopen the app and check Riwayat before entering the sale again. The system refuses a duplicate of the same request, but a sale that was never saved has to be entered again.

## E. Known gaps (will be handled in later phases)

- No discounts, no sales returns of single items (only whole-sale cancel).
- No expenses or profit report yet (Phase 6 and 7).
- No cloud sync or owner dashboard yet (Phase 8 and 9).
- Purchase cancellation and reversal of kasbon instalments are not built.
- Receipt printer and scanner are not chosen yet.

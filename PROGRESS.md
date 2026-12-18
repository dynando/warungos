# WarungOS: Progress

**Last updated:** 2026-12-17

| Item | Status |
|---|---|
| Current phase | Phase 3: Products and inventory |
| Current task | 3.2d Edit products and change prices (API) |
| Last completed | 3.2c Products page (web build passes; browser check of Aqua, duplicate SKU and cashier view still to be confirmed by the user) |
| Status | In progress |
| Next task | 3.2e Edit, price and archive screens, then barcodes and extra units |

## Files created
PROJECT_OVERVIEW.md, ROADMAP.md, PROGRESS.md, TECHNICAL_DECISIONS.md, CHANGELOG.md, DATABASE_DESIGN.md, OFFLINE_SYNC_DESIGN.md
App folders: `web/` (React), `server/` (Fastify).

## Features implemented
Accounts, permissions, audit log, app layout, user list, categories.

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

## Known errors
None.

## Open questions
- Is the store laptop running Windows? (assumed yes)
- Is kasbon needed in the first trial? (assumed yes)
- Which barcode scanner and receipt printer (58 or 80 mm) will be used?
- Which hosting for the owner dashboard? (decide before Phase 9)

## Project location
`D:\3. Coding\1. Web\Projects\warungos`

## How to continue
Send `CONTINUE WARUNGOS PROJECT` with this file and any relevant source files.

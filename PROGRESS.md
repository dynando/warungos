# WarungOS: Progress

**Last updated:** 2026-12-17

| Item | Status |
|---|---|
| Current phase | Phase 2: Local foundation |
| Current task | 2.2c Login page |
| Last completed | 2.2b Login API and sessions |
| Status | In progress |
| Next task | Roles and permissions |

## Files created
PROJECT_OVERVIEW.md, ROADMAP.md, PROGRESS.md, TECHNICAL_DECISIONS.md, CHANGELOG.md, DATABASE_DESIGN.md, OFFLINE_SYNC_DESIGN.md
App folders: `web/` (React), `server/` (Fastify).

## Features implemented
Owner account and login API. No store features yet.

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

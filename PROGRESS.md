# WarungOS: Progress

**Last updated:** 2026-12-17

| Item | Status |
|---|---|
| Current phase | Phase 2: Local foundation |
| Current task | 2.1 Database migrations and first tables |
| Last completed | 1.7 Web app connected to the API (Phase 1 complete) |
| Status | Not started |
| Next task | 2.2 Login, password hashing, sessions |

## Files created
PROJECT_OVERVIEW.md, ROADMAP.md, PROGRESS.md, TECHNICAL_DECISIONS.md, CHANGELOG.md, DATABASE_DESIGN.md, OFFLINE_SYNC_DESIGN.md
App folders: `web/` (React), `server/` (Fastify).

## Features implemented
Connection status page only. No store features yet.

## Tests completed
- `node -v` and `npm -v` run successfully.
- `git status` clean; `origin/main` matches the local commit.
- `select version();` returns PostgreSQL 18.7.
- `npm run dev` in `web/` shows the starter page; changes committed and pushed.
- `GET /api/health` returns status ok.
- `GET /api/health/db` returns ok as `warungos_app`; `server/.env` is not in Git.
- The web page shows the database status, and "Tidak terhubung" when the API is off.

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

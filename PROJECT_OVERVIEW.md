# WarungOS: Project Overview

## Description
WarungOS is an offline-first internal management system for one grocery store, with a read-only cloud dashboard for the owner. It has no customer-facing features.

## Goals (in priority order)
1. Daily operations work without internet.
2. Accurate stock.
3. Correct financial calculations.
4. A reliable, backed-up local database.
5. Safe one-way synchronization to the cloud.
6. Remote monitoring for the owner.
7. Multiple devices on the store network (later).

## Users
| Role | Access |
|---|---|
| Owner / Admin | Everything, plus the remote dashboard (Owner) |
| Cashier | POS and permitted menus only; no costs or profit by default |

## Features
**Local app:** dashboard, POS, products, categories, unit conversion, inventory, stock count, purchasing, suppliers, customers, receivables (kasbon), payables, expenses, cash management, finance, reports, users and permissions, settings, audit log, sync status.

**Owner dashboard:** overview, sales, profit, financial summaries, inventory and low stock, purchasing, expenses, cash flow, cashier activity, sync status.

**Out of scope:** public website, e-commerce, online orders, customer accounts, multiple branches.

## Architecture
```
Browser (React) -> Local API (Node.js) -> Local PostgreSQL -> Sync outbox
                                                                 |
                                                        (internet available)
                                                                 v
                                       Supabase -> Owner dashboard (read-only)
```

## Technology stack
- **Frontend:** React, Vite, TypeScript, Tailwind CSS, shadcn/ui, React Router, TanStack Query, React Hook Form, Zod, Recharts, Lucide
- **Local backend:** Node.js (LTS), Fastify, Drizzle, PostgreSQL
- **Cloud:** Supabase (database, authentication, one upload function)
- **Tools:** VS Code, npm, Git, GitHub

## Working assumptions (please correct if wrong)
- The store laptop runs Windows.
- Credit sales (kasbon) are needed in the first store trial.
- The system will be used in a real store; free cloud plans are used during development only.

## Working rules
One small task at a time. The user tests and confirms each task before the next one starts. No fake functionality.

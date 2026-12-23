# WarungOS: Roadmap

Legend: [x] done, [ ] not started

## Phase 0: Requirements and architecture
- [x] Validate revised scope
- [x] Approve architecture and roadmap
- [x] Review project documents

## Phase 1: Development environment
- [x] 1.1 Check Node.js and npm
- [x] 1.2 Check Git, create the GitHub repository
- [x] 1.3 Install PostgreSQL
- [x] 1.4 Create the React + Vite + TypeScript app
- [x] 1.5 Create the Fastify API
- [x] 1.6 Connect the API to PostgreSQL
- [x] 1.7 Connect the web app to the API

## Phase 2: Local foundation
- [x] Database migrations, first tables
- [x] Login, password hashing, sessions
- [x] Roles and permissions
- [x] Audit log
- [x] Design system and app layout

## Phase 3: Products and inventory
- [x] Categories, products, barcodes
- [x] Unit conversion (units, price tiers, add unit, rename unit)
- [x] Stock movements and adjustments (API and stock page)
- [x] Low-stock page
- [x] Stock count (opname)
- [x] Rename a unit

## Phase 4: Purchasing and suppliers
- [x] Suppliers
- [x] Purchases and receiving
- [x] Moving weighted average cost
- [x] Supplier payables

## Phase 5: POS
- [x] Cart and product search (barcode typed; scanner still to be tested)
- [x] Checkout: cash and manual QRIS
- [x] Customers (table, API, page)
- [x] Kasbon (credit sale, repayment API and screen)
- [x] Cashier shifts (table, API, screen); cash payments count in the expected cash from task 5.4
- [x] Receipts, history, reversals
- [x] Automatic local backup and restore test

**Milestone: store trial** (check real scanner and printer)

## Phase 6: Financial management
- [x] Receivables: due dates, partial payments, history (done in 5.8)
- [x] Payables: payments and history (done in Phase 4)
- [ ] Expenses and cash management
- [ ] Sales returns

## Phase 7: Reports
- [ ] Daily, weekly, monthly, annual sales
- [ ] Gross and net profit
- [ ] Inventory valuation, cash flow
- [ ] Purchasing and expense reports
- [ ] PDF, CSV, Excel export

## Phase 8: Cloud synchronization
- [ ] Cloud tables and security rules
- [ ] Outbox and sync worker
- [ ] Retry, duplicate protection, full resync
- [ ] Sync status page

## Phase 9: Owner dashboard
- [ ] Owner login
- [ ] Mobile overview and reports
- [ ] Alerts and data freshness

## Phase 10: Multiple devices
- [ ] Access over store Wi-Fi/LAN, with HTTPS
- [ ] Device management
- [ ] Simultaneous transaction tests

## Phase 11: Testing, backup, deployment
- [ ] Offline and interrupted-internet tests
- [ ] Data integrity and security tests
- [ ] Backup and recovery drill
- [ ] Deployment and user documentation

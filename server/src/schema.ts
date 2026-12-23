import { sql } from 'drizzle-orm'
import { boolean, check, date, index, jsonb, numeric, pgSequence, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: text('username').notNull().unique(),
    // Only the password hash is stored, never the password itself
    passwordHash: text('password_hash').notNull(),
    roleId: uuid('role_id').notNull().references(() => roles.id),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // Prevents "Budi" and "budi" from becoming two accounts
  (table) => [
    check('users_username_lowercase', sql`${table.username} = lower(${table.username})`),
  ],
)

export const sessions = pgTable('sessions', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  })

  export const permissions = pgTable('permissions', {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  })
  
  export const rolePermissions = pgTable(
    'role_permissions',
    {
      roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
      permissionId: uuid('permission_id')
        .notNull()
        .references(() => permissions.id, { onDelete: 'cascade' }),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })],
  )

  export const auditLogs = pgTable('audit_logs', {
    id: uuid('id').primaryKey().defaultRandom(),
    // Empty when nobody is logged in, for example a failed login
    userId: uuid('user_id').references(() => users.id),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: uuid('entity_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  })

  export const categories = pgTable(
    'categories',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      name: text('name').notNull(),
      isActive: boolean('is_active').notNull().default(true),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
      updatedAt: timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date()),
    },
    (table) => [uniqueIndex('categories_name_unique').on(sql`lower(${table.name})`)],
  )

  export const priceTiers = pgTable(
    'price_tiers',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      name: text('name').notNull(),
      isDefault: boolean('is_default').notNull().default(false),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [
      uniqueIndex('price_tiers_name_unique').on(sql`lower(${table.name})`),
      // Only one tier can be the default
      uniqueIndex('price_tiers_one_default').on(table.isDefault).where(sql`${table.isDefault}`),
    ],
  )
  
  export const products = pgTable(
    'products',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      sku: text('sku').notNull(),
      name: text('name').notNull(),
      categoryId: uuid('category_id').references(() => categories.id),
      // Smallest unit, for example bungkus, botol, kg, liter
      baseUnit: text('base_unit').notNull(),
      allowDecimalQty: boolean('allow_decimal_qty').notNull().default(false),
      // Always counted in the base unit. May be negative (selling past recorded stock)
      stockQty: numeric('stock_qty', { precision: 14, scale: 3 }).notNull().default('0'),
      avgCost: numeric('avg_cost', { precision: 14, scale: 4 }).notNull().default('0'),
      minStock: numeric('min_stock', { precision: 14, scale: 3 }).notNull().default('0'),
      isActive: boolean('is_active').notNull().default(true),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
      updatedAt: timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date()),
    },
    (table) => [
      uniqueIndex('products_sku_unique').on(sql`lower(${table.sku})`),
      check('products_min_stock_not_negative', sql`${table.minStock} >= 0`),
      check('products_avg_cost_not_negative', sql`${table.avgCost} >= 0`),
    ],
  )
  
  export const productUnits = pgTable(
    'product_units',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      productId: uuid('product_id').notNull().references(() => products.id),
      name: text('name').notNull(),
      // How many base units are in one of this unit, for example dus = 40
      factor: numeric('factor', { precision: 14, scale: 3 }).notNull(),
      isBase: boolean('is_base').notNull().default(false),
      isActive: boolean('is_active').notNull().default(true),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [
      uniqueIndex('product_units_name_unique').on(table.productId, sql`lower(${table.name})`),
      uniqueIndex('product_units_one_base').on(table.productId).where(sql`${table.isBase}`),
      check('product_units_factor_positive', sql`${table.factor} > 0`),
      check('product_units_base_factor_is_one', sql`NOT ${table.isBase} OR ${table.factor} = 1`),
    ],
  )
  
  export const productUnitPrices = pgTable(
    'product_unit_prices',
    {
      productUnitId: uuid('product_unit_id').notNull().references(() => productUnits.id),
      priceTierId: uuid('price_tier_id').notNull().references(() => priceTiers.id),
      price: numeric('price', { precision: 14, scale: 2 }).notNull(),
      updatedAt: timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date()),
    },
    (table) => [
      primaryKey({ columns: [table.productUnitId, table.priceTierId] }),
      check('product_unit_prices_not_negative', sql`${table.price} >= 0`),
    ],
  )
  
  export const productBarcodes = pgTable('product_barcodes', {
    id: uuid('id').primaryKey().defaultRandom(),
    barcode: text('barcode').notNull().unique(),
    productUnitId: uuid('product_unit_id').notNull().references(() => productUnits.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  })
  
  export const priceHistory = pgTable('price_history', {
    id: uuid('id').primaryKey().defaultRandom(),
    productUnitId: uuid('product_unit_id').notNull().references(() => productUnits.id),
    priceTierId: uuid('price_tier_id').notNull().references(() => priceTiers.id),
    oldPrice: numeric('old_price', { precision: 14, scale: 2 }),
    newPrice: numeric('new_price', { precision: 14, scale: 2 }).notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  })

  export const inventoryMovements = pgTable(
    'inventory_movements',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      productId: uuid('product_id').notNull().references(() => products.id),
      type: text('type').notNull(),
      // Signed, in the base unit: positive adds stock, negative removes it
      qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
      // Cost per base unit at the time of the movement
      unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull(),
      // Links to the purchase or sale that caused it (used in later phases)
      refType: text('ref_type'),
      refId: uuid('ref_id'),
      note: text('note'),
      userId: uuid('user_id').notNull().references(() => users.id),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [
      index('inventory_movements_product_created').on(table.productId, table.createdAt),
      check('inventory_movements_qty_not_zero', sql`${table.qty} <> 0`),
      check('inventory_movements_cost_not_negative', sql`${table.unitCost} >= 0`),
      check(
        'inventory_movements_type_valid',
        sql`${table.type} in ('opening', 'purchase', 'sale', 'return', 'adjustment', 'damaged', 'expired', 'opname', 'reversal')`,
      ),
    ],
  )

  export const suppliers = pgTable(
    'suppliers',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      name: text('name').notNull(),
      phone: text('phone'),
      note: text('note'),
      isActive: boolean('is_active').notNull().default(true),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
      updatedAt: timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date()),
    },
    (table) => [
      uniqueIndex('suppliers_name_unique').on(sql`lower(${table.name})`),
      check('suppliers_name_not_blank', sql`length(trim(${table.name})) > 0`),
    ],
  )

  export const purchaseNumberSeq = pgSequence('purchase_number_seq')

export const purchases = pgTable(
  'purchases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Example: PB-000001, taken from purchase_number_seq
    number: text('number').notNull(),
    supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
    purchaseDate: date('purchase_date').notNull(),
    // The supplier's own invoice number, if there is one
    supplierInvoice: text('supplier_invoice'),
    paymentType: text('payment_type').notNull(),
    total: numeric('total', { precision: 14, scale: 2 }).notNull(),
    status: text('status').notNull().default('received'),
    note: text('note'),
    userId: uuid('user_id').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('purchases_number_unique').on(table.number),
    index('purchases_supplier_date').on(table.supplierId, table.purchaseDate),
    check('purchases_total_not_negative', sql`${table.total} >= 0`),
    check('purchases_payment_type_valid', sql`${table.paymentType} in ('cash','credit')`),
    check('purchases_status_valid', sql`${table.status} in ('received','cancelled')`),
  ],
)

export const purchaseItems = pgTable(
  'purchase_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    purchaseId: uuid('purchase_id').notNull().references(() => purchases.id),
    productId: uuid('product_id').notNull().references(() => products.id),
    productUnitId: uuid('product_unit_id').notNull().references(() => productUnits.id),
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    // Base units in one purchase unit at the time of purchase (a snapshot)
    factor: numeric('factor', { precision: 14, scale: 3 }).notNull(),
    // Price per purchase unit (for example per karung)
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
    // Cost per base unit (for example per kg)
    costPerBase: numeric('cost_per_base', { precision: 14, scale: 4 }).notNull(),
  },
  (table) => [
    index('purchase_items_purchase').on(table.purchaseId),
    index('purchase_items_product').on(table.productId),
    check('purchase_items_qty_positive', sql`${table.qty} > 0`),
    check('purchase_items_factor_positive', sql`${table.factor} > 0`),
    check('purchase_items_cost_not_negative', sql`${table.unitCost} >= 0 AND ${table.lineTotal} >= 0 AND ${table.costPerBase} >= 0`),
  ],
)

export const supplierPayables = pgTable(
  'supplier_payables',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    purchaseId: uuid('purchase_id').notNull().references(() => purchases.id),
    supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
    // The amount owed (the purchase total). The paid amount and status come from the payments
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    dueDate: date('due_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('supplier_payables_purchase_unique').on(table.purchaseId),
    index('supplier_payables_supplier').on(table.supplierId),
    check('supplier_payables_amount_positive', sql`${table.amount} > 0`),
  ],
)

export const payablePayments = pgTable(
  'payable_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    payableId: uuid('payable_id').notNull().references(() => supplierPayables.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    method: text('method').notNull(),
    paidDate: date('paid_date').notNull(),
    note: text('note'),
    userId: uuid('user_id').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payable_payments_payable').on(table.payableId),
    check('payable_payments_amount_positive', sql`${table.amount} > 0`),
    check('payable_payments_method_valid', sql`${table.method} in ('cash','transfer')`),
  ],
)

export const cashShifts = pgTable(
  'cash_shifts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    // Empty while the shift is still open
    closedAt: timestamp('closed_at', { withTimezone: true }),
    openingCash: numeric('opening_cash', { precision: 14, scale: 2 }).notNull(),
    // Filled when the shift is closed
    expectedCash: numeric('expected_cash', { precision: 14, scale: 2 }),
    countedCash: numeric('counted_cash', { precision: 14, scale: 2 }),
    note: text('note'),
  },
  (t) => [
    // One open shift per user
    uniqueIndex('cash_shifts_one_open_per_user')
      .on(t.userId)
      .where(sql`${t.closedAt} is null`),
    check('cash_shifts_opening_nonneg', sql`${t.openingCash} >= 0`),
    check('cash_shifts_counted_nonneg', sql`${t.countedCash} is null or ${t.countedCash} >= 0`),
    check(
      'cash_shifts_closed_complete',
      sql`(${t.closedAt} is null and ${t.countedCash} is null and ${t.expectedCash} is null)
        or (${t.closedAt} is not null and ${t.countedCash} is not null and ${t.expectedCash} is not null)`,
    ),
  ],
)

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    phone: text('phone'),
    address: text('address'),
    note: text('note'),
    priceTierId: uuid('price_tier_id')
      .notNull()
      .references(() => priceTiers.id),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('customers_name_not_blank', sql`length(trim(${t.name})) > 0`),
    index('customers_name_idx').on(sql`lower(${t.name})`),
  ],
)

export const saleNumberSeq = pgSequence('sale_number_seq')

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: text('number').notNull().unique(),
    // Sent by the cashier screen so a double click cannot create two sales
    requestId: uuid('request_id').notNull().unique(),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    shiftId: uuid('shift_id').notNull().references(() => cashShifts.id),
    customerId: uuid('customer_id').references(() => customers.id),
    priceTierId: uuid('price_tier_id').notNull().references(() => priceTiers.id),
    total: numeric('total', { precision: 14, scale: 2 }).notNull(),
    status: text('status').notNull().default('completed'),
    cancelReason: text('cancel_reason'),
    cancelledBy: uuid('cancelled_by').references(() => users.id),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sales_business_date_idx').on(t.businessDate),
    index('sales_shift_idx').on(t.shiftId),
    index('sales_customer_idx').on(t.customerId),
    check('sales_total_nonneg', sql`${t.total} >= 0`),
    check('sales_status_valid', sql`${t.status} in ('completed', 'cancelled')`),
    check(
      'sales_cancel_consistent',
      sql`(${t.status} = 'completed' and ${t.cancelReason} is null and ${t.cancelledBy} is null and ${t.cancelledAt} is null)
        or (${t.status} = 'cancelled' and coalesce(length(trim(${t.cancelReason})), 0) > 0 and ${t.cancelledBy} is not null and ${t.cancelledAt} is not null)`,
    ),
  ],
)

export const saleItems = pgTable(
  'sale_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    saleId: uuid('sale_id').notNull().references(() => sales.id),
    productId: uuid('product_id').notNull().references(() => products.id),
    productUnitId: uuid('product_unit_id').notNull().references(() => productUnits.id),
    nameSnapshot: text('name_snapshot').notNull(),
    unitSnapshot: text('unit_snapshot').notNull(),
    factor: numeric('factor', { precision: 14, scale: 3 }).notNull(),
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    baseQty: numeric('base_qty', { precision: 14, scale: 3 }).notNull(),
    price: numeric('price', { precision: 14, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
    // Cost per base unit at the time of the sale
    costSnapshot: numeric('cost_snapshot', { precision: 14, scale: 4 }).notNull(),
  },
  (t) => [
    index('sale_items_sale_idx').on(t.saleId),
    index('sale_items_product_idx').on(t.productId),
    check('sale_items_qty_positive', sql`${t.qty} > 0 and ${t.baseQty} > 0 and ${t.factor} > 0`),
    check('sale_items_money_nonneg', sql`${t.price} >= 0 and ${t.lineTotal} >= 0 and ${t.costSnapshot} >= 0`),
  ],
)

export const salePayments = pgTable(
  'sale_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    saleId: uuid('sale_id').notNull().references(() => sales.id),
    method: text('method').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    // Cash given by the customer (cash only)
    tendered: numeric('tendered', { precision: 14, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sale_payments_sale_idx').on(t.saleId),
    check('sale_payments_method_valid', sql`${t.method} in ('cash', 'qris')`),
    check('sale_payments_amount_positive', sql`${t.amount} > 0`),
    check(
      'sale_payments_tendered_valid',
      sql`${t.tendered} is null or (${t.method} = 'cash' and ${t.tendered} >= ${t.amount})`,
    ),
  ],
)

export const customerReceivables = pgTable(
  'customer_receivables',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // One receivable per sale
    saleId: uuid('sale_id').notNull().unique().references(() => sales.id),
    customerId: uuid('customer_id').notNull().references(() => customers.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    dueDate: date('due_date', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('customer_receivables_customer_idx').on(t.customerId),
    check('customer_receivables_amount_positive', sql`${t.amount} > 0`),
  ],
)

export const receivablePayments = pgTable(
  'receivable_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    receivableId: uuid('receivable_id').notNull().references(() => customerReceivables.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    method: text('method').notNull(),
    paidDate: date('paid_date', { mode: 'string' }).notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    // The shift that received the money; required for cash
    shiftId: uuid('shift_id').references(() => cashShifts.id),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('receivable_payments_receivable_idx').on(t.receivableId),
    check('receivable_payments_amount_positive', sql`${t.amount} > 0`),
    check('receivable_payments_method_valid', sql`${t.method} in ('cash', 'qris', 'transfer')`),
    check('receivable_payments_cash_needs_shift', sql`${t.method} <> 'cash' or ${t.shiftId} is not null`),
  ],
)

export const saleRefunds = pgTable(
  'sale_refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    saleId: uuid('sale_id').notNull().references(() => sales.id),
    method: text('method').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    // The shift the cash left from; required for cash
    shiftId: uuid('shift_id').references(() => cashShifts.id),
    userId: uuid('user_id').notNull().references(() => users.id),
    // Set when the refund belongs to a partial return; empty for the refunds of a cancelled sale
    returnId: uuid('return_id').references(() => saleReturns.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sale_refunds_sale_idx').on(t.saleId),
    index('sale_refunds_shift_idx').on(t.shiftId),
    index('sale_refunds_return_idx').on(t.returnId),
    check('sale_refunds_amount_positive', sql`${t.amount} > 0`),
    check('sale_refunds_method_valid', sql`${t.method} in ('cash', 'qris')`),
    check('sale_refunds_cash_needs_shift', sql`${t.method} <> 'cash' or ${t.shiftId} is not null`),
  ],
)

export const saleReturns = pgTable(
  'sale_returns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    saleId: uuid('sale_id').notNull().references(() => sales.id),
    reason: text('reason').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sale_returns_sale_idx').on(t.saleId),
    check('sale_returns_reason_not_blank', sql`length(trim(${t.reason})) > 0`),
  ],
)

export const saleReturnItems = pgTable(
  'sale_return_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    returnId: uuid('return_id').notNull().references(() => saleReturns.id),
    saleItemId: uuid('sale_item_id').notNull().references(() => saleItems.id),
    // Quantity in the unit of the sale line, and the same in base units
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    baseQty: numeric('base_qty', { precision: 14, scale: 3 }).notNull(),
    // Money given back for this line (the price paid at the time of the sale)
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    // restock = goes back on the shelf and into the stock; damaged = does not come back into the stock
    disposition: text('disposition').notNull(),
  },
  (t) => [
    index('sale_return_items_return_idx').on(t.returnId),
    index('sale_return_items_sale_item_idx').on(t.saleItemId),
    check('sale_return_items_qty_positive', sql`${t.qty} > 0 and ${t.baseQty} > 0`),
    check('sale_return_items_amount_nonneg', sql`${t.amount} >= 0`),
    check('sale_return_items_disposition_valid', sql`${t.disposition} in ('restock', 'damaged')`),
  ],
)

export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('expense_categories_name_unique').on(sql`lower(${t.name})`),
    check('expense_categories_name_not_blank', sql`length(trim(${t.name})) > 0`),
  ],
)

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // The day the money was spent. Cash expenses always use the day they are recorded
    expenseDate: date('expense_date', { mode: 'string' }).notNull(),
    categoryId: uuid('category_id').notNull().references(() => expenseCategories.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    method: text('method').notNull(),
    // The shift the cash left from; required for cash
    shiftId: uuid('shift_id').references(() => cashShifts.id),
    userId: uuid('user_id').notNull().references(() => users.id),
    description: text('description').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('expenses_date_idx').on(t.expenseDate),
    index('expenses_shift_idx').on(t.shiftId),
    check('expenses_amount_positive', sql`${t.amount} > 0`),
    check('expenses_method_valid', sql`${t.method} in ('cash', 'transfer', 'qris')`),
    check('expenses_cash_needs_shift', sql`${t.method} <> 'cash' or ${t.shiftId} is not null`),
    check('expenses_description_not_blank', sql`length(trim(${t.description})) > 0`),
  ],
)

// A cancelled expense. The expense row itself never changes: its status is "cancelled" when a row here exists
export const expenseVoids = pgTable(
  'expense_voids',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    expenseId: uuid('expense_id').notNull().unique().references(() => expenses.id),
    reason: text('reason').notNull(),
    // The shift the cash came back to; required when the expense was paid in cash
    shiftId: uuid('shift_id').references(() => cashShifts.id),
    userId: uuid('user_id').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('expense_voids_shift_idx').on(t.shiftId),
    check('expense_voids_reason_not_blank', sql`length(trim(${t.reason})) > 0`),
  ],
)

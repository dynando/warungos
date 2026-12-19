import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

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
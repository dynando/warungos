export const PERMISSIONS = [
  'pos.use',
  'products.view',
  'products.manage',
  'costs.view',
  'reports.view',
  'users.manage',
  'sales.cancel',
  'expenses.manage',
] as const
  
  export type Permission = (typeof PERMISSIONS)[number]
  
  export const CASHIER_PERMISSIONS: Permission[] = ['pos.use', 'products.view']
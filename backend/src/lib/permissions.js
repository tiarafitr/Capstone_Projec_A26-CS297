// Satu definisi izin & beranda per peran. Frontend membangun menu dari sini.
export const PERMISSIONS = {
  owner: [
    'dashboard.view',
    'products.view',
    'products.manage',
    'stock.view',
    'stock.in',
    'stock.adjust',
    'stock.movements',
    'sales.create',
    'sales.view_all',
    'receipts.scan',
    'receipts.review',
    'reports.view',
    'users.manage',
  ],
  keeper: [
    'products.view', // tanpa harga beli
    'sales.create',
    'sales.view_own',
    'receipts.scan',
  ],
};

export const HOME = {
  owner: '/dashboard',
  keeper: '/sales/new',
};

export function permissionsFor(role) {
  return PERMISSIONS[role] || [];
}

export function homeFor(role) {
  return HOME[role] || '/login';
}

import { NavLink } from 'react-router-dom';
import { LayoutDashboard, ShoppingCart, Package, PackagePlus, BarChart2, Settings } from 'lucide-react';
import { useAuth } from '../../features/auth/hooks/useAuth.js';

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard', Icon: LayoutDashboard, permission: 'dashboard.view' },
  { label: 'Transaksi', to: '/transaksi', Icon: ShoppingCart, permission: 'sales.create' },
  { label: 'Manajemen Barang', to: '/barang', Icon: Package, permission: 'products.view' },
  { label: 'Barang Masuk', to: '/barang-masuk', Icon: PackagePlus, permission: 'receipts.scan' },
  { label: 'Laporan Penjualan', to: '/laporan', Icon: BarChart2, permission: 'reports.view' },
  { label: 'Pengaturan', to: '/pengaturan', Icon: Settings, permission: 'users.manage' },
];

function Sidebar({ onClose }) {
  const { user } = useAuth();
  const permissions = user?.permissions ?? [];
  const navItems = NAV_ITEMS.filter((item) => permissions.includes(item.permission));

  return (
    <aside className="w-60 h-screen bg-surface-white border-r border-border flex flex-col p-4">
      {/* 9.2 — Brand label */}
      <div className="mb-6">
        <span className="text-[13px] font-bold text-primary">WARUNG BANG JACK</span>
      </div>

      {/* 9.3–9.4 — Menu navigasi */}
      <nav className="flex flex-col gap-1">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => onClose?.()}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors ${
                isActive
                  ? 'bg-primary-light text-primary font-semibold'
                  : 'text-text-secondary font-medium hover:bg-surface'
              }`
            }
          >
            <item.Icon size={16} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* 9.5 — Info aplikasi */}
      <div className="mt-auto">
        <div className="bg-surface rounded-lg p-3 text-xs text-text-secondary">
          <p className="font-medium">Warung Bang Jack</p>
          <p>v1.0.0</p>
        </div>
      </div>
    </aside>
  );
}

export default Sidebar;

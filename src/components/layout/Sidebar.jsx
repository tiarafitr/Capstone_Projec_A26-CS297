import { NavLink } from 'react-router-dom';
import { LayoutDashboard, ShoppingCart, Package, PackagePlus, BarChart2, Settings } from 'lucide-react';

// Daftar navigasi — 5 item dari Figma + 1 item Barang Masuk dari product.md
const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard', Icon: LayoutDashboard },
  { label: 'Transaksi', to: '/transaksi', Icon: ShoppingCart },
  { label: 'Manajemen Barang', to: '/barang', Icon: Package },
  // PENDING: posisi, ikon, dan label Barang Masuk belum dikonfirmasi dari Figma
  { label: 'Barang Masuk', to: '/barang-masuk', Icon: PackagePlus },
  { label: 'Laporan Penjualan', to: '/laporan', Icon: BarChart2 },
  { label: 'Pengaturan', to: '/pengaturan', Icon: Settings },
];

function Sidebar({ onClose }) {
  return (
    <aside className="w-60 h-screen bg-surface-white border-r border-border flex flex-col p-4">
      {/* 9.2 — Brand label */}
      <div className="mb-6">
        <span className="text-[13px] font-bold text-primary">WARUNG BANG JACK</span>
      </div>

      {/* 9.3–9.4 — Menu navigasi */}
      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => onClose?.()}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors ${
                isActive
                  ? 'bg-primary-light text-primary font-semibold'
                  : 'text-text-secondary font-medium hover:bg-surface' // hover: PENDING validasi dari Figma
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

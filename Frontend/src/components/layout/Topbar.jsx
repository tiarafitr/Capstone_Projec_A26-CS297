import { useMatches, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/hooks/useAuth.js';
import { LogOut, Menu, X } from 'lucide-react';

function Topbar({ onMenuToggle, isSidebarOpen = false }) {
  const matches = useMatches();
  const currentHandle = matches
    .filter((m) => m.handle?.title)
    .at(-1)?.handle ?? {};
  const { title, breadcrumb } = currentHandle;

  const { logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <header className="h-[72px] bg-surface-white border-b border-border px-6 py-4 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-3">
        {onMenuToggle && (
          <button
            type="button"
            onClick={onMenuToggle}
            aria-label={isSidebarOpen ? 'Tutup navigasi' : 'Buka navigasi'}
            aria-expanded={isSidebarOpen}
            className="lg:hidden p-2 rounded-lg text-text-secondary hover:bg-surface"
            // PENDING: ukuran dan styling hamburger button belum dikonfirmasi dari Figma
          >
            {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        )}

        <div className="flex flex-col">
          {breadcrumb && (
            <span className="text-[13px] text-text-secondary">{breadcrumb}</span>
          )}
          {title && (
            <h1 className="text-[28px] font-semibold text-text-primary leading-tight">{title}</h1>
          )}
        </div>
      </div>

      {/* Tombol logout — PENDING: spesifikasi visual eksak dari Figma */}
      <button
        type="button"
        onClick={handleLogout}
        className="flex items-center gap-2 text-text-secondary hover:text-error text-sm font-medium rounded-lg p-2 hover:bg-error-bg transition-colors"
        aria-label="Keluar dari aplikasi"
      >
        <LogOut size={16} />
        <span className="hidden sm:inline">Keluar</span>
      </button>
    </header>
  );
}

export default Topbar;

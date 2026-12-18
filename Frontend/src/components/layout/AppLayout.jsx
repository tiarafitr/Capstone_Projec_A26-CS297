import { useState, useEffect, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

/**
 * AppLayout — wrapper layout dua kolom untuk seluruh halaman authenticated.
 *
 * Menyediakan:
 * - Sidebar permanen di desktop (≥lg)
 * - Sidebar sebagai drawer di mobile (<lg) dengan overlay
 * - Focus management saat drawer dibuka/ditutup
 * - Escape key untuk menutup drawer
 *
 * @param {ReactNode} children - Konten halaman yang dirender di dalam <main> (digantikan oleh <Outlet />)
 */
function AppLayout() {
  // Sub-task 10.2 — State drawer sidebar
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Sub-task 10.5 — Ref untuk drawer dan elemen yang sebelumnya difokus
  const drawerRef = useRef(null);
  const previousFocusRef = useRef(null);

  // Sub-task 10.5 — Focus management: simpan fokus sebelumnya dan pindahkan ke drawer
  useEffect(() => {
    if (isSidebarOpen) {
      previousFocusRef.current = document.activeElement;
      const firstFocusable = drawerRef.current?.querySelector(
        'a, button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    } else {
      previousFocusRef.current?.focus();
    }
  }, [isSidebarOpen]);

  // Sub-task 10.6 — Escape key menutup drawer
  useEffect(() => {
    if (!isSidebarOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsSidebarOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isSidebarOpen]);

  return (
    // Sub-task 10.1 — Struktur dasar layout dua kolom
    <div className="flex h-screen">
      {/* Sub-task 10.3 — Desktop: sidebar permanen, disembunyikan di mobile */}
      <div className="hidden lg:flex lg:shrink-0">
        <Sidebar />
      </div>

      {/* Sub-task 10.4 — Mobile overlay di belakang drawer (z-20, sebelum drawer) */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-20 lg:hidden"
          style={{ backgroundColor: 'rgba(14, 23, 41, 0.5)' }} // PENDING: warna overlay dari Figma mobile
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sub-task 10.3 — Mobile: drawer hanya tampil saat isSidebarOpen === true (z-30) */}
      {isSidebarOpen && (
        <div ref={drawerRef} className="fixed inset-y-0 left-0 z-30 lg:hidden">
          <Sidebar onClose={() => setIsSidebarOpen(false)} />
        </div>
      )}

      {/* Sub-task 10.7 — Area konten kanan */}
      <div className="flex flex-col flex-1 w-full overflow-hidden">
        {/* title dan breadcrumb tidak diteruskan dari AppLayout —
            pola pengiriman dari halaman ke Topbar ditentukan di Spec Authentication (PENDING) */}
        <Topbar
          onMenuToggle={() => setIsSidebarOpen((prev) => !prev)}
          isSidebarOpen={isSidebarOpen}
        />
        <main className="flex-1 overflow-auto bg-surface p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default AppLayout;

import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

/**
 * ProtectedRoute — route guard untuk seluruh halaman authenticated.
 *
 * Perilaku:
 * - isLoading === true  : tampilkan loading state (cegah redirect prematur saat startup)
 * - isAuthenticated === false (setelah loading): redirect ke /login
 * - isAuthenticated === true : render <Outlet /> (konten halaman protected)
 *
 * Tidak menerapkan RBAC — semua pengguna yang sudah login memiliki akses yang sama.
 */
function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();

  // Jangan redirect saat AuthProvider masih memulihkan sesi dari sessionStorage
  // Requirement 6.5: cegah kilatan redirect yang tidak perlu saat startup
  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        {/* PENDING: spesifikasi visual loading state dari Figma belum tersedia */}
        <div className="text-text-secondary text-sm">Memuat...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Requirement 6.2: pengguna belum login → redirect ke /login
    return <Navigate to="/login" replace />;
  }

  // Requirement 6.1: render konten nested protected routes
  return <Outlet />;
}

export default ProtectedRoute;

import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import LoginForm from './LoginForm.jsx';

/**
 * Halaman Login — layout centered card tanpa AppLayout, Sidebar, atau Topbar.
 * Requirement 1.6: tidak menggunakan navigation shell.
 * Requirement 6.3: redirect ke /dashboard jika pengguna sudah terautentikasi.
 */
function LoginPage() {
  const { isAuthenticated } = useAuth();

  // Requirement 6.3: pengguna yang sudah login tidak perlu melihat halaman ini
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center">
      {/* Login Card — spesifikasi dari Figma frame 3:211 */}
      <div className="w-[432px] bg-surface-white rounded-xl p-8 border border-border flex flex-col gap-6">

        {/* Identitas aplikasi */}
        <div className="text-center flex flex-col gap-2">
          {/* PENDING: konfirmasi dari Figma frame 3:211 — brand label dan heading */}
          <span className="text-[13px] font-bold text-primary">
            WARUNG BANG JACK
          </span>
          {/* PENDING: konfirmasi dari Figma frame 3:211 — teks heading dan apakah ada tagline */}
          <h1 className="text-[28px] font-semibold text-text-primary leading-tight">
            Masuk
          </h1>
        </div>

        {/* Form Login */}
        <LoginForm />

      </div>
    </div>
  );
}

export default LoginPage;

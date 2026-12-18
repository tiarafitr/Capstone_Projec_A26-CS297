import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import loginSchema from '../validations/loginSchema.js';
import Input from '../../../components/ui/Input.jsx';
import Button from '../../../components/ui/Button.jsx';

/**
 * Memetakan error dari service ke pesan bahasa Indonesia yang dapat ditampilkan ke pengguna.
 *
 * @param {Error} error
 * @returns {string}
 */
function getFormError(error) {
  if (error.name === 'NetworkError') {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }
  if (error.name === 'ApiError' && error.status === 401) {
    return 'Username atau password salah. Periksa kembali dan coba lagi.';
  }
  if (error.name === 'ApiError') {
    return error.message || 'Login gagal. Coba lagi.';
  }
  return 'Terjadi kesalahan. Coba lagi.';
}

/**
 * Form login — menangani validasi Joi, pengiriman kredensial via AuthContext,
 * dan navigasi ke dashboard setelah berhasil.
 *
 * credentials hanya disimpan di local React state dan dihapus otomatis saat unmount.
 */
function LoginForm() {
  const auth = useAuth();
  const navigate = useNavigate();

  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({ username: undefined, password: undefined });
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  /**
   * Higher-order function — mengembalikan event handler untuk field tertentu.
   * Menghapus error field saat pengguna mulai mengetik (clear-on-change).
   *
   * @param {'username' | 'password'} field
   * @returns {(e: React.ChangeEvent<HTMLInputElement>) => void}
   */
  function handleChange(field) {
    return (e) => {
      setCredentials((prev) => ({ ...prev, [field]: e.target.value }));
      if (fieldErrors[field]) {
        setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
      }
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();

    // Validasi Joi — kumpulkan semua error sekaligus
    const { error: validationError } = loginSchema.validate(credentials, { abortEarly: false });
    if (validationError) {
      const errors = {};
      validationError.details.forEach(({ path, message }) => {
        errors[path[0]] = message;
      });
      setFieldErrors(errors);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const session = await auth.login(credentials);
      const home = session.user.home
        ?? (session.user.permissions?.includes('dashboard.view') ? '/dashboard' : '/sales/new');
      navigate(home);
    } catch (error) {
      setFormError(getFormError(error));
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="flex flex-col gap-6">
        {formError && (
          <div
            className="bg-error-bg text-error text-sm p-3 rounded-lg"
            role="alert"
          >
            {formError}
          </div>
        )}

        <Input
          id="username"
          label="Username atau email"
          type="text"
          autoComplete="username"
          value={credentials.username}
          onChange={handleChange('username')}
          error={fieldErrors.username}
          disabled={isSubmitting}
          autoFocus
        />

        <Input
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={credentials.password}
          onChange={handleChange('password')}
          error={fieldErrors.password}
          disabled={isSubmitting}
        />

        {/* PENDING: label tombol belum dikonfirmasi dari Figma frame 3:211 */}
        <Button
          type="submit"
          variant="primary"
          isLoading={isSubmitting}
          className="w-full"
        >
          Masuk
        </Button>
      </div>
    </form>
  );
}

export default LoginForm;

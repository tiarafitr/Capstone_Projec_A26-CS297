import { Loader2 } from 'lucide-react';

// PENDING: validasi dari Figma — warna teks Button Secondary (sementara: text-text-primary)
// PENDING: validasi dari Figma — warna teks Button Disabled (sementara: text-text-secondary)

const variantClasses = {
  primary: 'bg-primary text-surface-white hover:opacity-90',
  secondary: 'bg-surface-white border border-border text-text-primary hover:bg-surface',
  danger: 'bg-error text-surface-white hover:opacity-90',
};

const disabledClasses = 'bg-button-disabled border border-border text-text-secondary cursor-not-allowed';

const baseClasses =
  'rounded-lg px-4 py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2';

/**
 * Komponen Button shared.
 *
 * @param {'primary' | 'secondary' | 'danger'} variant - Varian tampilan tombol
 * @param {boolean} disabled - Nonaktifkan tombol
 * @param {boolean} isLoading - Tampilkan spinner dan nonaktifkan tombol
 * @param {'button' | 'submit' | 'reset'} type - Tipe native button
 * @param {Function} onClick - Handler klik
 * @param {React.ReactNode} children - Konten tombol
 * @param {string} className - Class tambahan
 */
function Button({
  variant = 'primary',
  disabled = false,
  isLoading = false,
  type = 'button',
  onClick,
  children,
  className = '',
}) {
  const isDisabled = disabled || isLoading;

  const appliedVariantClasses = isDisabled ? disabledClasses : (variantClasses[variant] ?? variantClasses.primary);

  return (
    <button
      type={type}
      disabled={isDisabled}
      onClick={onClick}
      className={`${baseClasses} ${appliedVariantClasses} ${className}`.trim()}
    >
      {isLoading && <Loader2 className="animate-spin" size={16} aria-hidden="true" />}
      {children}
    </button>
  );
}

export default Button;

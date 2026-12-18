const VARIANT_CLASSES = {
  success: 'bg-success-bg text-success-text',
  warning: 'bg-warning-bg text-warning-text',
  error: 'bg-error-bg text-error',
  neutral: 'bg-neutral-bg text-text-secondary',
  info: 'bg-primary-light text-primary',
};

/**
 * Badge — menampilkan label status dengan 5 varian warna.
 *
 * @param {'success'|'warning'|'error'|'neutral'|'info'} variant
 * @param {React.ReactNode} children
 * @param {string} className
 */
export default function Badge({ variant = 'neutral', children, className = '' }) {
  const variantClass = VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.neutral;

  return (
    <span
      className={`rounded text-xs font-medium px-2 py-1 inline-flex items-center ${variantClass} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

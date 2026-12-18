const Input = ({
  id,
  label,
  error,
  helperText,
  disabled = false,
  inputRef,
  ...rest
}) => {
  const helperTextId = id ? `${id}-helper` : undefined;
  const errorId = id ? `${id}-error` : undefined;
  const describedBy =
    [error && errorId, helperText && !error && helperTextId]
      .filter(Boolean)
      .join(' ') || undefined;

  const inputClassName = [
    'w-full rounded-lg p-3 border bg-surface-white text-sm text-text-primary',
    'placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-transparent',
    error
      ? 'border-error focus:ring-error'
      : 'border-border focus:ring-primary',
    disabled ? 'bg-surface cursor-not-allowed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={id} className="text-[13px] font-medium text-text-primary">
          {label}
        </label>
      )}

      <input
        id={id}
        ref={inputRef}
        aria-describedby={describedBy}
        aria-invalid={!!error}
        disabled={disabled}
        className={inputClassName}
        {...rest}
      />

      {helperText && !error && (
        <span id={helperTextId} className="text-xs text-text-secondary">
          {helperText}
        </span>
      )}

      {error && (
        <span id={errorId} className="text-xs text-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
};

export default Input;

import type {
  InputHTMLAttributes,
  ReactNode,
  Ref,
} from "react";

interface FormFieldProps
  extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

export default function FormField({
  label,
  error,
  hint,
  icon,
  trailing,
  id,
  name,
  className = "",
  ref,
  ...props
}: FormFieldProps) {
  const fieldId = id ?? name;

  const describedBy = [
    hint ? `${fieldId}-hint` : null,
    error ? `${fieldId}-error` : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div>

      <label
        htmlFor={fieldId}
        className="mb-2 block text-sm font-semibold"
      >
        {label}
      </label>

      <div className="relative">

        {icon && (
          <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted">
            {icon}
          </div>
        )}

        <input
          {...props}
          ref={ref}
          id={fieldId}
          name={name}
          aria-invalid={Boolean(error)}
          aria-describedby={
            describedBy || undefined
          }
          className={`
            input-field w-full
            ${icon ? "pl-12" : ""}
            ${trailing ? "pr-12" : ""}
            ${error ? "border-danger" : ""}
            ${className}
          `}
        />

        {trailing && (
          <div className="absolute inset-y-0 right-2 flex items-center">
            {trailing}
          </div>
        )}

      </div>

      {hint && (
        <p
          id={`${fieldId}-hint`}
          className="mt-2 text-xs leading-5 text-muted"
        >
          {hint}
        </p>
      )}

      {error && (
        <p
          id={`${fieldId}-error`}
          role="alert"
          className="mt-2 text-xs font-medium text-danger"
        >
          {error}
        </p>
      )}

    </div>
  );
}
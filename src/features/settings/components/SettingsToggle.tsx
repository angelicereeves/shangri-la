"use client";

import { useId } from "react";

interface SettingsToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export default function SettingsToggle({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: SettingsToggleProps) {
  const id = useId();

  return (
    <div
      className="
        flex min-w-0 items-center
        justify-between gap-5 rounded-2xl
        bg-surface-secondary p-4 sm:p-5
      "
    >
      <div className="min-w-0">
        <p
          id={`${id}-label`}
          className="font-semibold text-foreground"
        >
          {label}
        </p>

        {description && (
          <p
            id={`${id}-description`}
            className="mt-2 text-sm leading-6 text-muted"
          >
            {description}
          </p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-labelledby={`${id}-label`}
        aria-describedby={
          description
            ? `${id}-description`
            : undefined
        }
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`
          relative h-7 w-12 shrink-0
          rounded-full transition-colors
          disabled:opacity-50
          ${
            checked
              ? "bg-primary-dark"
              : "bg-muted"
          }
        `}
      >
        <span
          aria-hidden="true"
          className={`
            absolute left-1 top-1 size-5
            rounded-full bg-white
            shadow-sm transition-transform
            ${
              checked
                ? "translate-x-5"
                : "translate-x-0"
            }
          `}
        />
      </button>
    </div>
  );
}

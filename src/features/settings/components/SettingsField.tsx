"use client";

import {
  useId,
  type ReactNode,
} from "react";

interface SettingsFieldProps {
  label: string;
  description?: string;
  error?: string;
  children: (props: {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": boolean;
  }) => ReactNode;
}

export default function SettingsField({
  label,
  description,
  error,
  children,
}: SettingsFieldProps) {
  const id = useId();

  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;

  const describedBy = [
    description ? descriptionId : null,
    error ? errorId : null,
  ].filter(Boolean).join(" ") || undefined;

  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="field-label"
      >
        {label}
      </label>

      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": Boolean(error),
      })}

      {description && (
        <p
          id={descriptionId}
          className="mt-2 text-xs leading-5 text-muted"
        >
          {description}
        </p>
      )}

      {error && (
        <p
          id={errorId}
          className="mt-2 text-sm text-danger"
        >
          {error}
        </p>
      )}
    </div>
  );
}

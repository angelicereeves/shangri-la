"use client";

import { useId } from "react";

import {
  AlertCircle,
  Type,
} from "lucide-react";

import type {
  ScheduleTemplateType,
} from "@/types/schedule";

import {
  TEMPLATE_TYPE_OPTIONS,
} from "@/features/schedule/utils/templateOptions";

/* =========================================================
   Component types
========================================================= */

export interface TemplateDetailsErrors {
  name?: string;

  description?: string;

  type?: string;
}

interface TemplateDetailsFormProps {
  name: string;

  description: string;

  type: ScheduleTemplateType;

  disabled?: boolean;

  errors?: TemplateDetailsErrors;

  onNameChange: (name: string) => void;

  onDescriptionChange: (
    description: string
  ) => void;

  onTypeChange: (
    type: ScheduleTemplateType
  ) => void;
}

/* =========================================================
   Shared styles
========================================================= */

const INPUT_CLASS_NAME =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

const LABEL_CLASS_NAME =
  "block text-sm font-medium text-foreground";

/* =========================================================
   Field error
========================================================= */

function FieldError({
  id,
  message,
}: {
  id: string;
  message?: string;
}) {
  if (!message) {
    return null;
  }

  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-xs text-danger"
    >
      <AlertCircle
        size={14}
        className="mt-0.5 shrink-0"
        aria-hidden="true"
      />

      {message}
    </p>
  );
}

/* =========================================================
   Template details
========================================================= */

export default function TemplateDetailsForm({
  name,
  description,
  type,
  disabled = false,
  errors = {},
  onNameChange,
  onDescriptionChange,
  onTypeChange,
}: TemplateDetailsFormProps) {
  const id = useId();

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">

      {/* Section heading */}

      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Type
            size={20}
            aria-hidden="true"
          />
        </div>

        <div>
          <h3 className="font-semibold text-foreground">
            Template details
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            Define the purpose of this routine.
          </p>
        </div>
      </div>

      {/* Template name */}

      <div className="space-y-2">
        <label
          htmlFor={`${id}-name`}
          className={LABEL_CLASS_NAME}
        >
          Template name

          <span className="ml-1 text-danger">
            *
          </span>
        </label>

        <input
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(event) =>
            onNameChange(event.target.value)
          }
          placeholder="e.g. Productive weekday"
          disabled={disabled}
          required
          aria-invalid={Boolean(errors.name)}
          aria-describedby={
            errors.name
              ? `${id}-name-error`
              : undefined
          }
          className={INPUT_CLASS_NAME}
        />

        <FieldError
          id={`${id}-name-error`}
          message={errors.name}
        />
      </div>

      {/* Description */}

      <div className="space-y-2">
        <label
          htmlFor={`${id}-description`}
          className={LABEL_CLASS_NAME}
        >
          Description

          <span className="ml-2 text-xs font-normal text-muted">
            Optional
          </span>
        </label>

        <textarea
          id={`${id}-description`}
          value={description}
          onChange={(event) =>
            onDescriptionChange(event.target.value)
          }
          placeholder="Describe what this routine is designed to help you accomplish..."
          rows={4}
          disabled={disabled}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={
            errors.description
              ? `${id}-description-error`
              : undefined
          }
          className={`${INPUT_CLASS_NAME} resize-y`}
        />

        <FieldError
          id={`${id}-description-error`}
          message={errors.description}
        />
      </div>

      {/* Template type */}

      <div className="space-y-2">
        <label
          htmlFor={`${id}-type`}
          className={LABEL_CLASS_NAME}
        >
          Template type
        </label>

        <select
          id={`${id}-type`}
          value={type}
          onChange={(event) =>
            onTypeChange(
              event.target.value as ScheduleTemplateType
            )
          }
          disabled={disabled}
          aria-invalid={Boolean(errors.type)}
          aria-describedby={`${id}-type-help${
            errors.type ? ` ${id}-type-error` : ""
          }`}
          className={INPUT_CLASS_NAME}
        >
          {TEMPLATE_TYPE_OPTIONS.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>

        <p
          id={`${id}-type-help`}
          className="text-xs leading-relaxed text-muted"
        >
          Choose a category that best represents
          this routine. You can assign it to specific
          days later.
        </p>

        <FieldError
          id={`${id}-type-error`}
          message={errors.type}
        />
      </div>
    </section>
  );
}
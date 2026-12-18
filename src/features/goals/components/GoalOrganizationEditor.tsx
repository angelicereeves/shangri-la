"use client";

import { useState, type FormEvent } from "react";
import { useGoalDraftNavigationGuard } from "../hooks/useGoalDraftNavigationGuard";
import { Save, X, LoaderCircle } from "lucide-react";

import type {
  GoalOrganizationKind,
  GoalOrganizationEntity,
} from "@/services/goalOrganizationService";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

import {
  organizationPresentation,
  getOrganizationFieldValue,
} from "./goalOrganizationPresentation";

interface GoalOrganizationEditorProps {
  kind: GoalOrganizationKind;
  entity?: GoalOrganizationEntity;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (
    input: Record<string, unknown>,
  ) => Promise<boolean>;
}

export default function GoalOrganizationEditor({
  kind,
  entity,
  saving,
  error,
  onCancel,
  onSubmit,
}: GoalOrganizationEditorProps) {
  const presentation = organizationPresentation[kind];

  const [initialValues] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      presentation.fields.map((field) => [
        field.key,
        getOrganizationFieldValue(entity, field.key),
      ]),
    ),
  );
  const [values, setValues] = useState(initialValues);
  const canLeave = useGoalDraftNavigationGuard(
    presentation.fields.some(({ key }) => values[key] !== initialValues[key]),
    saving,
  );

  async function cancel() {
    if (await canLeave()) onCancel();
  }

  const [validationError, setValidationError] =
    useState<string | null>(null);

  function updateValue(key: string, value: string) {
    setValues((previous) => ({
      ...previous,
      [key]: value,
    }));

    setValidationError(null);
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (saving) return;

    const input: Record<string, unknown> = {};

    for (const field of presentation.fields) {
      const value = (values[field.key] ?? "").trim();

      if (field.required && !value) {
        setValidationError(
          `Please complete ${field.label.toLowerCase()}.`,
        );
        return;
      }

      if (
        field.maxLength !== undefined &&
        value.length > field.maxLength
      ) {
        setValidationError(
          `${field.label} is too long.`,
        );
        return;
      }

      if (!value) {
        if (entity) {
          input[field.key] = undefined;
        }

        continue;
      }

      input[field.key] =
        field.type === "rating"
          ? Number(value)
          : value;
    }

    setValidationError(null);

    try {
      await onSubmit(input);
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : "Unable to save your changes.",
      );
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">
          {entity ? "Edit" : "New"} {presentation.singular}
        </h3>

        <button
          type="button"
          aria-label="Close editor"
          disabled={saving}
          onClick={cancel}
          className="rounded-lg p-2 text-muted hover:bg-primary/10"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <fieldset
        disabled={saving}
        className="min-w-0 space-y-4"
      >
        {presentation.fields.map((field) => (
          <label
            key={field.key}
            className={goalLabelClass}
          >
            {field.label}
            {field.required ? " *" : ""}

            {field.type === "textarea" ? (
              <textarea
                rows={4}
                required={field.required}
                maxLength={field.maxLength}
                placeholder={field.placeholder}
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  updateValue(
                    field.key,
                    event.target.value,
                  )
                }
                className={goalInputClass}
              />
            ) : field.type === "rating" ? (
              <select
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  updateValue(
                    field.key,
                    event.target.value,
                  )
                }
                className={goalInputClass}
              >
                <option value="">Not specified</option>
                <option value="1">1 — Low</option>
                <option value="2">2 — Somewhat important</option>
                <option value="3">3 — Important</option>
                <option value="4">4 — Very important</option>
                <option value="5">5 — Essential</option>
              </select>
            ) : (
              <input
                type={field.type}
                required={field.required}
                maxLength={field.maxLength}
                placeholder={field.placeholder}
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  updateValue(
                    field.key,
                    event.target.value,
                  )
                }
                className={goalInputClass}
              />
            )}
          </label>
        ))}
      </fieldset>

      {(validationError || error) && (
        <p
          role="alert"
          className="rounded-xl bg-danger/10 p-3 text-sm text-danger"
        >
          {validationError || error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={cancel}
          className="rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          {saving ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {saving
            ? "Saving..."
            : entity
              ? "Save changes"
              : `Create ${presentation.singular}`}
        </button>
      </div>
    </form>
  );
}

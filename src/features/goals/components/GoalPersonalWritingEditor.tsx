"use client";

import { useCallback, useState, type FormEvent } from "react";
import { useGoalDraftNavigationGuard } from "../hooks/useGoalDraftNavigationGuard";
import { Save, X, LoaderCircle } from "lucide-react";

import type {
  GoalPersonalWritingKind,
  GoalPersonalWritingEntity,
} from "@/services/goalPersonalWritingService";

import {
  createGoalReflectionInputSchema,
  createGoalCheckInInputSchema,
  createGoalReviewInputSchema,
  updateGoalReflectionInputSchema,
  updateGoalCheckInInputSchema,
  updateGoalReviewInputSchema,
} from "@/lib/validation/goalPersonalWriting";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

import {
  writingPresentation,
  getWritingFieldValue,
  reviewPeriods,
} from "./goalPersonalWritingPresentation";

import { useGoalQuery } from "../hooks/useGoalQuery";
import { listGoalProgressRecords } from "@/services/goalHistoryService";
import { formatGoalDate } from "../utils/goalPresentation";

const schemas = {
  reflections: {
    create: createGoalReflectionInputSchema,
    edit: updateGoalReflectionInputSchema,
  },
  checkIns: {
    create: createGoalCheckInInputSchema,
    edit: updateGoalCheckInInputSchema,
  },
  reviews: {
    create: createGoalReviewInputSchema,
    edit: updateGoalReviewInputSchema,
  },
};

interface Props {
  kind: GoalPersonalWritingKind;
  entry?: GoalPersonalWritingEntity;
  today: string;
  userId: string;
  goalId: string;
  saving: boolean;
  canSubmit: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (input: unknown) => Promise<boolean>;
}

export default function GoalPersonalWritingEditor({
  kind,
  entry,
  today,
  userId,
  goalId,
  saving,
  canSubmit,
  error,
  onCancel,
  onSubmit,
}: Props) {
  const presentation = writingPresentation[kind];

  const [initialValues] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      presentation.fields.map((field) => [
        field.key,
        entry
          ? getWritingFieldValue(entry, field.key)
          : field.key === "dateKey"
            ? today
            : field.key === "period"
              ? "weekly"
              : "",
      ]),
    ),
  );
  const [values, setValues] = useState(initialValues);
  const [initialRecordId] = useState(
    entry && "progressRecordId" in entry ? entry.progressRecordId ?? "" : "",
  );
  const [progressRecordId, setProgressRecordId] = useState(initialRecordId);
  const loadRecords = useCallback(
    (signal: AbortSignal) => listGoalProgressRecords(userId, goalId, { signal }),
    [userId, goalId],
  );
  const records = useGoalQuery(kind === "checkIns" ? JSON.stringify([userId, goalId]) : null, loadRecords);
  const eligibleRecords = (records.data ?? [])
    .filter(({ status, id }) => status === "effective" || id === initialRecordId)
    .reverse();

  const canLeave = useGoalDraftNavigationGuard(
    progressRecordId !== initialRecordId ||
      presentation.fields.some(({ key }) => values[key] !== initialValues[key]),
    saving,
  );

  async function cancel() {
    if (await canLeave()) onCancel();
  }

  const [validationError, setValidationError] =
    useState<string | null>(null);

  function update(key: string, value: string) {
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

    if (saving || !canSubmit) return;

    const input: Record<string, unknown> = {};

    for (const field of presentation.fields) {
      const value = (values[field.key] ?? "").trim();

      if (field.required && !value) {
        setValidationError(
          `Please complete ${field.label.toLowerCase()}.`,
        );
        return;
      }

      if (!value) {
        if (entry) input[field.key] = undefined;
        continue;
      }

      input[field.key] =
        field.type === "rating"
          ? Number(value)
          : value;
    }

    if (kind === "checkIns" && (entry || progressRecordId)) {
      input.progressRecordId = progressRecordId || undefined;
    }

    const schema = schemas[kind][entry ? "edit" : "create"];
    const result = schema.safeParse(input);

    if (!result.success) {
      const issue = result.error.issues[0];

      setValidationError(
        `${issue?.path.join(".") ?? "Entry"}: ${
          issue?.message ?? "Invalid entry."
        }`,
      );
      return;
    }

    setValidationError(null);

    try {
      await onSubmit(result.data);
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : "Unable to save this entry.",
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
          {entry ? "Edit" : "New"} {presentation.singular}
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
          <label key={field.key} className={goalLabelClass}>
            {field.label}
            {field.required ? " *" : ""}

            {field.type === "textarea" ? (
              <textarea
                rows={field.key === "content" ? 7 : 4}
                required={field.required}
                maxLength={field.maxLength}
                placeholder={field.placeholder}
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  update(field.key, event.target.value)
                }
                className={goalInputClass}
              />
            ) : field.type === "rating" ? (
              <select
                required={field.required}
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  update(field.key, event.target.value)
                }
                className={goalInputClass}
              >
                <option value="">
                  {field.required
                    ? "Select a rating"
                    : "Not specified"}
                </option>

                {[1, 2, 3, 4, 5].map((rating) => (
                  <option key={rating} value={rating}>
                    {rating} / 5
                  </option>
                ))}
              </select>
            ) : field.type === "period" ? (
              <select
                required
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  update(field.key, event.target.value)
                }
                className={goalInputClass}
              >
                {reviewPeriods.map((period) => (
                  <option
                    key={period.value}
                    value={period.value}
                  >
                    {period.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                required={field.required}
                maxLength={field.maxLength}
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  update(field.key, event.target.value)
                }
                className={goalInputClass}
              />
            )}
          </label>
        ))}
        {kind === "checkIns" && (
          <div className="space-y-2">
            <label className={goalLabelClass}>
              Linked progress record
              <select
                className={goalInputClass}
                value={progressRecordId}
                disabled={records.loading || records.error !== null}
                onChange={(event) => {
                  setProgressRecordId(event.target.value);
                  setValidationError(null);
                }}
              >
                <option value="">No linked record</option>
                {progressRecordId && !eligibleRecords.some(({ id }) => id === progressRecordId) && (
                  <option value={progressRecordId}>Current linked record</option>
                )}
                {eligibleRecords.map(({ id, sequence, effectiveDateKey, status }) => (
                  <option key={id} value={id}>
                    {formatGoalDate(effectiveDateKey)} · Record {sequence}
                    {status === "voided" ? " (voided)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {records.loading && <p role="status" className="text-sm text-muted">Loading progress records…</p>}
            {records.error && (
              <div role="alert" className="flex items-center gap-2 text-sm text-danger">
                Progress records could not be loaded.
                <button type="button" className="underline" onClick={records.refresh}>Retry</button>
              </div>
            )}
          </div>
        )}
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
          className="rounded-xl border border-primary/20 px-4 py-2.5 text-sm"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving || !canSubmit}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          {saving ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {saving
            ? "Saving..."
            : entry
              ? "Save changes"
              : `Create ${presentation.singular}`}
        </button>
      </div>
    </form>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import type { GoalAssociations } from "@/types/goals";
import { goalMeasurementConfigSchema } from "@/lib/validation/goalMeasurement";
import { supportsGoalLinearPacing } from "@/lib/validation/goals";
import { buildGoalMeasurement } from "../utils/goalFormMeasurement";
import { createGoalMeasurementDraft } from "../utils/goalMeasurementDraft";
import { useGoalDraftNavigationGuard } from "../hooks/useGoalDraftNavigationGuard";
import GoalAssociationFields from "./GoalAssociationFields";
import Link from "next/link";

import {
  CalendarDays,
  Plus,
  RefreshCw,
  Repeat,
} from "lucide-react";

import {
  useGoalRecurringDefinitions,
} from "../hooks/useGoalRecurringDefinitions";

import {
  GOAL_RECURRENCE_FREQUENCIES,
  type GoalRecurrenceFrequency,
} from "@/lib/validation/goalRecurrence";

import type {
  GoalRecurringDefinition,
  GoalRecurringOccurrence,
} from "@/lib/validation/goalRecurringDefinition";

import {
  listGoalRecurringOccurrences,
} from "@/services/goalRecurringDefinitionService";

import {
  resolveGoalOccurrencePeriod,
} from "../recurrence/goalRecurrenceCalendar";

import GoalMeasurementFields, {
  initialMeasurementDraft,
  type GoalMeasurementDraft,
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

interface TemplateDraft {
  title: string;
  description: string;
  measurement: GoalMeasurementDraft;
  associations: GoalAssociations;
  startImmediately: boolean;
}

const initialTemplate: TemplateDraft = {
  title: "",
  description: "",
  measurement: initialMeasurementDraft,
  associations: { visionIds: [], valueIds: [], aspirationIds: [], tags: [] },
  startImmediately: true,
};

function RecurringTemplateFields({
  draft,
  onChange,
}: {
  draft: TemplateDraft;
  onChange: (draft: TemplateDraft) => void;
}) {
  return (
    <div className="min-w-0 space-y-4">
      <label className={goalLabelClass}>
        Title
        <input
          required
          maxLength={200}
          className={goalInputClass}
          value={draft.title}
          onChange={(event) => onChange({ ...draft, title: event.target.value })}
        />
      </label>
      <label className={goalLabelClass}>
        Description
        <textarea
          maxLength={5000}
          className={goalInputClass}
          value={draft.description}
          onChange={(event) => onChange({ ...draft, description: event.target.value })}
        />
      </label>
      <GoalMeasurementFields
        value={draft.measurement}
        onChange={(measurement) => onChange({ ...draft, measurement })}
      />
      <GoalAssociationFields
        value={draft.associations}
        onChange={(associations) => onChange({ ...draft, associations })}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.startImmediately}
          onChange={(event) =>
            onChange({ ...draft, startImmediately: event.target.checked })
          }
        />
        Start generated goals immediately
      </label>
    </div>
  );
}

interface Props {
  today: string;
  nextOrder: number | null;
  onGoalGenerated: () => void;
}

const buttonClass =
  "rounded-lg border border-current/20 px-3 py-2 text-sm font-medium disabled:opacity-40";
const OCCURRENCE_PAGE_SIZE = 12;

export default function GoalRecurringWorkspace({
  today,
  nextOrder,
  onGoalGenerated,
}: Props) {
  const workspace = useGoalRecurringDefinitions();

  const [creating, setCreating] = useState(false);
  const [templateDraft, setTemplateDraft] = useState(initialTemplate);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [frequency, setFrequency] =
    useState<GoalRecurrenceFrequency>("weekly");

  const [startDateKey, setStartDateKey] =
    useState(today);

  const [endDateKey, setEndDateKey] = useState("");
  const [showArchived, setShowArchived] =
    useState(false);

  const [editingDefinition, setEditingDefinition] = useState<GoalRecurringDefinition | null>(null);
  const [editDraft, setEditDraft] = useState<TemplateDraft | null>(null);
  const [initialEditMeasurement, setInitialEditMeasurement] =
    useState<GoalMeasurementDraft | null>(null);

  const [historyId, setHistoryId] =
    useState<string | null>(null);

  const [occurrences, setOccurrences] =
    useState<GoalRecurringOccurrence[]>([]);
  const [hasMoreOccurrences, setHasMoreOccurrences] = useState(false);

  const [historyLoading, setHistoryLoading] =
    useState(false);

  const [historyError, setHistoryError] =
    useState<string | null>(null);

  const [generatedGoalId, setGeneratedGoalId] =
    useState<string | null>(null);

  const busy =
    workspace.isSaving || historyLoading;

  const editingId = editingDefinition?.id ?? null;
  const canLeave = useGoalDraftNavigationGuard(
    (creating && (
      templateDraft !== initialTemplate ||
      frequency !== "weekly" || startDateKey !== today || endDateKey !== ""
    )) ||
      (editingDefinition !== null && editDraft !== null && (
        editDraft.title !== editingDefinition.template.title ||
        editDraft.description !== (editingDefinition.template.description ?? "") ||
        editDraft.measurement !== initialEditMeasurement ||
        editDraft.associations !== editingDefinition.template.associations ||
        editDraft.startImmediately !== editingDefinition.template.startImmediately
      )),
    workspace.isSaving,
  );

  const definitions = workspace.definitions.filter(
    (definition) =>
      showArchived
        ? definition.archivedAt !== undefined
        : definition.archivedAt === undefined,
  );

  async function handleCreate(event: FormEvent) {
    event.preventDefault();

    setTemplateError(null);

    try {
      const result = await workspace.create({
        configuration: {
          frequency,
          startDateKey,
          endDateKey: endDateKey || undefined,
          enabled: true,
        },
        template: {
          ...templateDraft,
          description: templateDraft.description.trim() || undefined,
          measurement: buildGoalMeasurement(templateDraft.measurement),
        },
      });

      if (result.status === "success") {
        setCreating(false);
        setTemplateDraft(initialTemplate);
        setFrequency("weekly");
        setStartDateKey(today);
        setEndDateKey("");
      }
    } catch (error) {
      setTemplateError(error instanceof Error ? error.message : "Invalid goal template.");
    }
  }

  function openEditor(definition: GoalRecurringDefinition) {
    const { template } = definition;
    const measurement = createGoalMeasurementDraft(template.measurement);
    setInitialEditMeasurement(measurement);
    setEditDraft({
      title: template.title,
      description: template.description ?? "",
      measurement,
      associations: template.associations,
      startImmediately: template.startImmediately,
    });
    setTemplateError(null);
    setEditingDefinition(definition);
  }

  async function handleEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingDefinition || !editDraft || !workspace.canManage) return;
    const definition = editingDefinition;

    setTemplateError(null);

    try {
      const measurement = editDraft.measurement === initialEditMeasurement
        ? definition.template.measurement
        : goalMeasurementConfigSchema.parse(buildGoalMeasurement(editDraft.measurement));

      const result = await workspace.edit(definition, {
        template: {
          ...definition.template,
          ...editDraft,
          description: editDraft.description.trim() || undefined,
          measurement,
          planning: {
            ...definition.template.planning,
            linearPacingEnabled:
              definition.template.planning.linearPacingEnabled &&
              supportsGoalLinearPacing(measurement),
          },
        },
      });

      if (result.status === "success") setEditingDefinition(null);
    } catch (error) {
      setTemplateError(error instanceof Error ? error.message : "Invalid goal template.");
    }
  }

  async function handleGenerate(
    definition: GoalRecurringDefinition,
  ) {
    if (nextOrder === null) return;

    const result = await workspace.generate(
      definition,
      today,
      nextOrder,
    );

    if (result.status === "success") {
      setGeneratedGoalId(result.data.goal.id);
      setHistoryId(null);
      onGoalGenerated();
    }
  }

  async function loadOccurrences(
    definition: GoalRecurringDefinition,
    append = false,
  ) {
    if (historyId === definition.id && !append) {
      setHistoryId(null);
      return;
    }

    setHistoryId(definition.id);
    if (!append) {
      setOccurrences([]);
      setHasMoreOccurrences(false);
    }
    setHistoryError(null);
    setHistoryLoading(true);

    try {
      const page = await listGoalRecurringOccurrences(definition.userId, definition.id, {
        pageSize: OCCURRENCE_PAGE_SIZE + 1,
        afterPeriodStartDateKey: append
          ? occurrences.at(-1)?.provenance.periodStartDateKey
          : undefined,
      });
      setHasMoreOccurrences(page.length > OCCURRENCE_PAGE_SIZE);
      setOccurrences((previous) => [
        ...(append ? previous : []),
        ...page.slice(0, OCCURRENCE_PAGE_SIZE),
      ]);
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Unable to load occurrences.",
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Repeat size={21} />
            Recurring goals
          </h2>

          <p className="mt-1 text-sm opacity-70">
            Create repeatable goals with independent progress
            for each calendar period.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Refresh recurring definitions"
            className={buttonClass}
            disabled={busy}
            onClick={workspace.refresh}
          >
            <RefreshCw size={16} />
          </button>

          <button
            type="button"
            className={`${buttonClass} flex items-center gap-2`}
            disabled={!workspace.canManage || busy || editingId !== null}
            onClick={() => {
              setTemplateError(null);
              setCreating(true);
            }}
          >
            <Plus size={16} />
            New recurring goal
          </button>
        </div>
      </div>

      {workspace.mutationError && (
        <p role="alert" className="rounded-lg border p-3 text-sm">
          {workspace.mutationError}
        </p>
      )}

      {generatedGoalId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
          <p>Current occurrence is ready.</p>

          <Link
            href={`/goals/${generatedGoalId}`}
            className={buttonClass}
          >
            Open goal
          </Link>
        </div>
      )}

      {creating && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-xl border border-current/15 p-5"
        >
          <h3 className="font-semibold">
            New recurring definition
          </h3>

          <fieldset disabled={busy}>
            <RecurringTemplateFields draft={templateDraft} onChange={setTemplateDraft} />
          </fieldset>

          {templateError && <p role="alert" className="text-sm text-danger">{templateError}</p>}

          <label className={goalLabelClass}>
            Frequency
            <select
              className={goalInputClass}
              value={frequency}
              onChange={(event) =>
                setFrequency(
                  event.target.value as GoalRecurrenceFrequency,
                )
              }
            >
              {GOAL_RECURRENCE_FREQUENCIES.map(
                (value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ),
              )}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={goalLabelClass}>
              Start date
              <input
                required
                type="date"
                className={goalInputClass}
                value={startDateKey}
                onChange={(event) =>
                  setStartDateKey(event.target.value)
                }
              />
            </label>

            <label className={goalLabelClass}>
              End date (optional)
              <input
                type="date"
                min={startDateKey}
                className={goalInputClass}
                value={endDateKey}
                onChange={(event) =>
                  setEndDateKey(event.target.value)
                }
              />
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className={buttonClass}
              disabled={!workspace.canManage}
            >
              Save definition
            </button>

            <button
              type="button"
              className={buttonClass}
              disabled={busy}
              onClick={async () => {
                if (await canLeave()) {
                  setCreating(false);
                  setTemplateDraft(initialTemplate);
                  setFrequency("weekly");
                  setStartDateKey(today);
                  setEndDateKey("");
                }
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={showArchived}
          disabled={busy}
          onChange={(event) =>
            setShowArchived(event.target.checked)
          }
        />
        Show archived definitions
      </label>

      {workspace.loading && (
        <p className="text-sm opacity-70">
          Loading recurring goals...
        </p>
      )}

      {workspace.error && (
        <div role="alert" className="space-y-2">
          <p>{workspace.error}</p>

          <button
            type="button"
            className={buttonClass}
            onClick={workspace.refresh}
          >
            Retry
          </button>
        </div>
      )}

      {workspace.isReady && definitions.length === 0 && (
        <p className="rounded-xl border border-current/15 p-6 text-center opacity-70">
          No recurring definitions to display.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {definitions.map((definition) => {
          const archived =
            definition.archivedAt !== undefined;

          const period = resolveGoalOccurrencePeriod(
            definition.configuration,
            today,
          );

          return (
            <article
              key={definition.id}
              className="space-y-4 rounded-xl border border-current/15 p-5"
            >
              <div>
                <h3 className="text-lg font-semibold">
                  {definition.template.title}
                </h3>

                <p className="text-sm capitalize opacity-70">
                  {definition.configuration.frequency}
                  {" · "}
                  {archived
                    ? "Archived"
                    : definition.configuration.enabled
                      ? "Enabled"
                      : "Paused"}
                </p>
              </div>

              {definition.template.description && (
                <p className="text-sm opacity-80">
                  {definition.template.description}
                </p>
              )}

              {period && !archived && (
                <p className="flex items-center gap-2 text-sm">
                  <CalendarDays size={16} />
                  {period.periodStartDateKey}
                  {" — "}
                  {period.periodEndDateKey}
                </p>
              )}

              {editingId === definition.id && editDraft && (
                <form className="space-y-4" onSubmit={(event) => void handleEdit(event)}>
                  <fieldset disabled={busy}>
                    <RecurringTemplateFields draft={editDraft} onChange={setEditDraft} />
                  </fieldset>

                  {templateError && <p role="alert" className="text-sm text-danger">{templateError}</p>}

                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className={buttonClass} disabled={!workspace.canManage}>
                      Save template
                    </button>
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
                      onClick={async () => {
                        if (await canLeave()) setEditingDefinition(null);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="flex flex-wrap gap-2">
                {!archived && (
                  <>
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy || !workspace.isReady || !period || nextOrder === null}
                      onClick={() =>
                        handleGenerate(definition)
                      }
                    >
                      Generate current goal
                    </button>

                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy || !workspace.isReady || creating || editingId !== null}
                      onClick={() => openEditor(definition)}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy || !workspace.isReady || editingId === definition.id}
                      onClick={() =>
                        workspace.edit(definition, {
                          configuration: {
                            ...definition.configuration,
                            enabled:
                              !definition.configuration.enabled,
                          },
                        })
                      }
                    >
                      {definition.configuration.enabled
                        ? "Pause"
                        : "Resume"}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy || !workspace.isReady || editingId === definition.id}
                  onClick={() =>
                    workspace.changeArchival(
                      definition,
                      !archived,
                    )
                  }
                >
                  {archived ? "Restore" : "Archive"}
                </button>

                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy}
                  onClick={() =>
                    loadOccurrences(definition)
                  }
                >
                  Occurrences
                </button>
              </div>

              {historyId === definition.id && (
                <div className="space-y-2 border-t border-current/15 pt-3">
                  {historyLoading && (
                    <p>Loading occurrences...</p>
                  )}

                  {historyError && (
                    <p role="alert">{historyError}</p>
                  )}

                  {!historyLoading &&
                    !historyError &&
                    occurrences.length === 0 && (
                      <p className="text-sm opacity-70">
                        No occurrences generated yet.
                      </p>
                    )}

                  {occurrences.map((occurrence) => (
                    <Link
                      key={occurrence.id}
                      href={`/goals/${occurrence.goalId}`}
                      className="block rounded-lg border border-current/15 p-3 text-sm"
                    >
                      {occurrence.provenance.periodStartDateKey}
                      {" — "}
                      {occurrence.provenance.periodEndDateKey}
                    </Link>
                  ))}
                  {hasMoreOccurrences && (
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
                      onClick={() => void loadOccurrences(definition, true)}
                    >
                      Load more occurrences
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

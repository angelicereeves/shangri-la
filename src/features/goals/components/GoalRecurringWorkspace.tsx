"use client";

import { useState, type FormEvent } from "react";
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

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

interface Props {
  today: string;
  nextOrder: number;
  onGoalGenerated: () => void;
}

const buttonClass =
  "rounded-lg border border-current/20 px-3 py-2 text-sm font-medium disabled:opacity-40";

export default function GoalRecurringWorkspace({
  today,
  nextOrder,
  onGoalGenerated,
}: Props) {
  const workspace = useGoalRecurringDefinitions();

  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [frequency, setFrequency] =
    useState<GoalRecurrenceFrequency>("weekly");

  const [startDateKey, setStartDateKey] =
    useState(today);

  const [endDateKey, setEndDateKey] = useState("");
  const [showArchived, setShowArchived] =
    useState(false);

  const [editingId, setEditingId] =
    useState<string | null>(null);

  const [editedTitle, setEditedTitle] = useState("");

  const [historyId, setHistoryId] =
    useState<string | null>(null);

  const [occurrences, setOccurrences] =
    useState<GoalRecurringOccurrence[]>([]);

  const [historyLoading, setHistoryLoading] =
    useState(false);

  const [historyError, setHistoryError] =
    useState<string | null>(null);

  const [generatedGoalId, setGeneratedGoalId] =
    useState<string | null>(null);

  const busy =
    workspace.isSaving || historyLoading;

  const definitions = workspace.definitions.filter(
    (definition) =>
      showArchived
        ? definition.archivedAt !== undefined
        : definition.archivedAt === undefined,
  );

  async function handleCreate(event: FormEvent) {
    event.preventDefault();

    const result = await workspace.create({
      configuration: {
        frequency,
        startDateKey,
        endDateKey: endDateKey || undefined,
        enabled: true,
      },

      template: {
        title: title.trim(),
        description: description.trim() || undefined,
        startImmediately: true,
      },
    });

    if (result.status === "success") {
      setCreating(false);
      setTitle("");
      setDescription("");
      setEndDateKey("");
    }
  }

  async function handleEdit(
    definition: GoalRecurringDefinition,
  ) {
    const result = await workspace.edit(definition, {
      template: {
        ...definition.template,
        title: editedTitle.trim(),
      },
    });

    if (result.status === "success") {
      setEditingId(null);
    }
  }

  async function handleGenerate(
    definition: GoalRecurringDefinition,
  ) {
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
  ) {
    if (historyId === definition.id) {
      setHistoryId(null);
      return;
    }

    setHistoryId(definition.id);
    setOccurrences([]);
    setHistoryError(null);
    setHistoryLoading(true);

    try {
      setOccurrences(
        await listGoalRecurringOccurrences(
          definition.userId,
          definition.id,
        ),
      );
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
            className={buttonClass}
            disabled={busy}
            onClick={workspace.refresh}
          >
            <RefreshCw size={16} />
          </button>

          <button
            type="button"
            className={`${buttonClass} flex items-center gap-2`}
            disabled={!workspace.canManage || busy}
            onClick={() => setCreating(true)}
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

          <label className={goalLabelClass}>
            Title
            <input
              required
              maxLength={200}
              className={goalInputClass}
              value={title}
              onChange={(event) =>
                setTitle(event.target.value)
              }
            />
          </label>

          <label className={goalLabelClass}>
            Description
            <textarea
              maxLength={5000}
              className={goalInputClass}
              value={description}
              onChange={(event) =>
                setDescription(event.target.value)
              }
            />
          </label>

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
              onClick={() => setCreating(false)}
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

              {editingId === definition.id && (
                <div className="flex flex-wrap gap-2">
                  <input
                    className={goalInputClass}
                    value={editedTitle}
                    maxLength={200}
                    onChange={(event) =>
                      setEditedTitle(event.target.value)
                    }
                  />

                  <button
                    type="button"
                    className={buttonClass}
                    disabled={
                      busy || !editedTitle.trim()
                    }
                    onClick={() => handleEdit(definition)}
                  >
                    Save
                  </button>

                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!archived && (
                  <>
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy || !period}
                      onClick={() =>
                        handleGenerate(definition)
                      }
                    >
                      Generate current goal
                    </button>

                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
                      onClick={() => {
                        setEditedTitle(
                          definition.template.title,
                        );
                        setEditingId(definition.id);
                      }}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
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
                  disabled={busy}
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
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

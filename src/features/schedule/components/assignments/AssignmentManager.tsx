"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useToast } from "@/components/shared/ToastProvider";

import {
  useRef,
  useState,
} from "react";

import {
  ArrowLeft,
  CalendarPlus,
  LayoutTemplate,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  LoaderCircle,
  X,
} from "lucide-react";

import {
  useScheduleAssignments,
  type ScheduleAssignmentFilter,
  type ScheduleAssignmentInformation,
} from "@/features/schedule/hooks/useScheduleAssignments";

import {
  useScheduleTemplates,
} from "@/features/schedule/hooks/useScheduleTemplates";

import {
  useAssignmentActions,
} from "@/features/schedule/hooks/useAssignmentActions";

import {
  getAssignmentEditingPolicy,
} from "@/features/schedule/utils/assignmentEditingPolicy";

import {
  assertAssignmentSnapshotMatches,
} from "@/features/schedule/utils/assignmentEditProposal";

import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import type {
  DateKey,
} from "@/types/common";

import type {
  CreateScheduleAssignmentInput,
  ScheduleAssignment,
  ScheduleRecurrenceType,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditRequest,
} from "@/types/scheduleAssignmentEditing";

import AssignmentEditor from "./AssignmentEditor";

import AssignmentOverview from "./AssignmentOverview";

import AssignmentToolbar from "./AssignmentToolbar";

import AssignmentList from "./AssignmentList";

import AssignmentEmptyState from "./AssignmentEmptyState";

import type {
  AssignmentAction,
} from "./AssignmentCard";

import ConfirmationDialog from "../shared/ConfirmationDialog";

/* =========================================================
   Component props
========================================================= */

interface Props {
  today: DateKey;

  onBack: () => void;

  onOpenTemplates: () => void;
}

/* =========================================================
   Manager view
========================================================= */

type AssignmentManagerView =
  | {
      mode: "library";
    }
  | {
      mode: "create";
    }
  | {
      mode: "edit";

      assignment: ScheduleAssignment;
    };

/* =========================================================
   Pending lifecycle action
========================================================= */

interface PendingAssignmentAction {
  kind: AssignmentAction;

  info: ScheduleAssignmentInformation;
}

/* =========================================================
   Assignment manager
========================================================= */

export default function AssignmentManager({
  today,
  onBack,
  onOpenTemplates,
}: Props) {
  const { notify } = useToast();
  /* =======================================================
     Manager view
  ======================================================= */

  const [view, setView] =
    useState<AssignmentManagerView>({
      mode: "library",
    });

  /* =======================================================
     Library filters
  ======================================================= */

  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState<ScheduleAssignmentFilter>(
      "all"
    );

  const [recurrence, setRecurrence] =
    useState<
      ScheduleRecurrenceType | "all"
    >("all");

  /* =======================================================
     Schedule data
  ======================================================= */

  const data =
    useScheduleAssignments({
      search,

      filter,

      recurrenceType: recurrence,

      referenceDate: today,
    });

  const templates =
    useScheduleTemplates();

  const actions =
    useAssignmentActions();

  /* =======================================================
     Lifecycle action state
  ======================================================= */

  const [pending, setPending] =
    useState<PendingAssignmentAction | null>(
      null
    );

  const [end, setEnd] =
    useState<DateKey>(today);

  const [busy, setBusy] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  /* =======================================================
     Manager feedback
  ======================================================= */

  const [managerError, setManagerError] =
    useState<string | null>(null);

  const [message, setMessage] =
    useState("");

  const lock =
    useRef(false);

  /* =======================================================
     Interaction availability
  ======================================================= */

  const interactionBlocked =
    busy ||
    pending !== null ||
    !data.ready ||
    Boolean(data.error);

  const canCreate =
    !interactionBlocked &&
    templates.ready &&
    !templates.error &&
    templates.activeTemplates.length > 0;

  /* =======================================================
     Reset library filters
  ======================================================= */

  function reset(): void {
    setSearch("");

    setFilter("all");

    setRecurrence("all");
  }

  /* =======================================================
     Clear manager feedback
  ======================================================= */

  function clearFeedback(): void {
    setMessage("");

    setManagerError(null);

    setError(null);
  }

  /* =======================================================
     Open assignment creation
  ======================================================= */

  function openCreate(): void {
    if (
      !canCreate ||
      lock.current
    ) {
      return;
    }

    clearFeedback();

    setView({
      mode: "create",
    });
  }

  /* =======================================================
     Open assignment editor
  ======================================================= */

  function openEdit(
    information: ScheduleAssignmentInformation
  ): void {
    if (
      lock.current ||
      interactionBlocked
    ) {
      return;
    }

    clearFeedback();

    if (
      !templates.ready ||
      templates.error
    ) {
      setManagerError(
        "Routine templates are not currently available. " +
          "Refresh the schedule before editing an assignment."
      );

      return;
    }

    if (
      templates.activeTemplates.length === 0
    ) {
      setManagerError(
        "Create or restore an active routine template " +
          "before editing an assignment."
      );

      return;
    }

    const currentAssignment =
      data.getAssignment(
        information.assignment.id
      );

    if (!currentAssignment) {
      setManagerError(
        "This assignment is no longer available."
      );

      return;
    }

    /* -----------------------------------------------------
       Ensure the selected card is still current
    ----------------------------------------------------- */

    try {
      assertAssignmentSnapshotMatches(
        information.assignment,
        currentAssignment
      );
    } catch {
      setManagerError(
        "This assignment has changed. " +
          "Review its updated configuration and try again."
      );

      return;
    }

    if (
      actions.isAssignmentSaving(
        currentAssignment.id
      )
    ) {
      setManagerError(
        "This assignment is currently being saved. " +
          "Wait for the operation to finish before editing."
      );

      return;
    }

    /* -----------------------------------------------------
       Recalculate editing policy
    ----------------------------------------------------- */

    const policy =
      getAssignmentEditingPolicy(
        currentAssignment,
        today
      );

    if (!policy.canEdit) {
      setManagerError(
        policy.reason ??
          "This assignment cannot currently be edited."
      );

      return;
    }

    /* -----------------------------------------------------
       Preserve the original assignment snapshot
    ----------------------------------------------------- */

    setView({
      mode: "edit",

      assignment:
        structuredClone(
          currentAssignment
        ),
    });
  }

  /* =======================================================
     Close editor
  ======================================================= */

  function closeEditor(): void {
    if (lock.current) {
      return;
    }

    setView({
      mode: "library",
    });
  }

  /* =======================================================
     Save new assignment
  ======================================================= */

  async function save(
    input: CreateScheduleAssignmentInput
  ): Promise<void> {
    if (lock.current) {
      throw new Error(
        "Another assignment operation is already running."
      );
    }

    if (view.mode !== "create") {
      throw new Error(
        "The assignment creation session is no longer active."
      );
    }

    if (
      !data.ready ||
      data.error ||
      !templates.ready ||
      templates.error
    ) {
      throw new Error(
        "Current schedule information is unavailable. " +
          "Refresh the schedule before saving."
      );
    }

    lock.current = true;

    try {
      await actions.createAssignment(
        input
      );

      reset();

      setManagerError(null);

      notify({ title: "Assignment created", tone: "success" });

      setView({
        mode: "library",
      });
    } finally {
      lock.current = false;
    }
  }

  /* =======================================================
     Save existing assignment edit
  ======================================================= */

  async function saveEdit(
    request: ScheduleAssignmentEditRequest
  ): Promise<void> {
    if (lock.current) {
      throw new Error(
        "Another assignment operation is already running."
      );
    }

    if (view.mode !== "edit") {
      throw new Error(
        "The assignment editing session is no longer active."
      );
    }

    if (
      !data.ready ||
      data.error ||
      !templates.ready ||
      templates.error
    ) {
      throw new Error(
        "Current schedule information is unavailable. " +
          "Refresh the schedule before saving."
      );
    }

    /* -----------------------------------------------------
       Validate editor identity
    ----------------------------------------------------- */

    if (
      request.originalAssignment.id !==
      view.assignment.id
    ) {
      throw new Error(
        "The editing request does not match " +
          "the selected assignment."
      );
    }

    assertAssignmentSnapshotMatches(
      view.assignment,
      request.originalAssignment
    );

    /* -----------------------------------------------------
       Validate the reference date
    ----------------------------------------------------- */

    if (
      request.referenceDate !== today
    ) {
      throw new Error(
        "The current date has changed. " +
          "Close and reopen the editor before saving."
      );
    }

    /* -----------------------------------------------------
       Check current cached assignment
    ----------------------------------------------------- */

    const currentAssignment =
      data.getAssignment(
        request.originalAssignment.id
      );

    if (!currentAssignment) {
      throw new Error(
        "This assignment is no longer available."
      );
    }

    assertAssignmentSnapshotMatches(
      request.originalAssignment,
      currentAssignment
    );

    /* -----------------------------------------------------
       Check replacement template availability
    ----------------------------------------------------- */

    const replacementTemplate =
      templates.activeTemplates.find(
        (template) =>
          template.id ===
          request.input.templateId
      );

    if (!replacementTemplate) {
      throw new Error(
        "The selected routine is no longer available. " +
          "Choose another active routine."
      );
    }

    /* -----------------------------------------------------
       Execute protected assignment edit
    ----------------------------------------------------- */

    lock.current = true;

    try {
      const result =
        await actions.saveAssignmentEdit(
          request
        );

      reset();

      setManagerError(null);

      if (result.mode === "direct") {
        notify({ title: "Assignment updated", tone: "success" });
      } else {
        setMessage(
          `Your updated routine begins on ` +
            `${result.futureAssignment.recurrence.startDate}. ` +
            `The original assignment has been preserved ` +
            `through ${result.previousAssignment.recurrence.endDate}.`
        );
      }

      setView({
        mode: "library",
      });
    } finally {
      lock.current = false;
    }
  }

  /* =======================================================
     Open lifecycle action
  ======================================================= */

  function openAction(
    kind: AssignmentAction,
    information: ScheduleAssignmentInformation
  ): void {
    if (
      lock.current ||
      interactionBlocked
    ) {
      return;
    }

    clearFeedback();

    const assignment =
      data.getAssignment(
        information.assignment.id
      );

    if (!assignment) {
      setManagerError(
        "This assignment is no longer available."
      );

      return;
    }

    try {
      assertAssignmentSnapshotMatches(
        information.assignment,
        assignment
      );
    } catch {
      setManagerError(
        "This assignment has changed. " +
          "Review its current configuration and try again."
      );

      return;
    }

    if (
      actions.isAssignmentSaving(
        assignment.id
      )
    ) {
      return;
    }

    setEnd(
      assignment.recurrence.startDate > today
        ? assignment.recurrence.startDate
        : today
    );

    setPending({
      kind,

      info: {
        ...information,

        assignment:
          structuredClone(assignment),
      },
    });
  }

  /* =======================================================
     Close lifecycle confirmation
  ======================================================= */

  function closeAction(): void {
    if (
      lock.current ||
      busy
    ) {
      return;
    }

    setPending(null);

    setError(null);
  }

  /* =======================================================
     Confirm lifecycle action
  ======================================================= */

  async function confirm(): Promise<void> {
    if (
      !pending ||
      lock.current
    ) {
      return;
    }

    if (
      !data.ready ||
      data.error
    ) {
      setError(
        "Current assignment information is unavailable. " +
          "Refresh the schedule and try again."
      );

      return;
    }

    const original =
      pending.info.assignment;

    const current =
      data.getAssignment(
        original.id
      );

    if (!current) {
      setError(
        "This assignment is no longer available."
      );

      return;
    }

    /* -----------------------------------------------------
       Protect against stale lifecycle confirmations
    ----------------------------------------------------- */

    try {
      assertAssignmentSnapshotMatches(
        original,
        current
      );
    } catch {
      setError(
        "This assignment changed. " +
          "Close this confirmation and reopen it."
      );

      return;
    }

    if (
      actions.isAssignmentSaving(
        current.id
      )
    ) {
      setError(
        "This assignment is already being saved."
      );

      return;
    }

    /* -----------------------------------------------------
       Validate lifecycle availability
    ----------------------------------------------------- */

    const expired = Boolean(
      current.recurrence.endDate &&
        current.recurrence.endDate < today
    );

    if (pending.kind === "enable") {
      if (current.enabled) {
        setError(
          "This assignment is already enabled."
        );

        return;
      }

      if (expired) {
        setError(
          "An expired assignment cannot be enabled."
        );

        return;
      }

      const template =
        templates.activeTemplates.find(
          (item) =>
            item.id === current.templateId
        );

      if (!template) {
        setError(
          "The assignment's routine is unavailable."
        );

        return;
      }
    }

    if (
      pending.kind === "disable" &&
      !current.enabled
    ) {
      setError(
        "This assignment is already disabled."
      );

      return;
    }

    /* -----------------------------------------------------
       Validate end-date changes
    ----------------------------------------------------- */

    if (pending.kind === "end") {
      if (
        !current.enabled ||
        expired
      ) {
        setError(
          "This assignment cannot currently be ended."
        );

        return;
      }

      const validation =
        scheduleDateKeySchema.safeParse(
          end
        );

      if (
        !validation.success ||
        end < today ||
        end <
          current.recurrence.startDate ||
        (
          current.recurrence.endDate &&
          end >
            current.recurrence.endDate
        )
      ) {
        setError(
          "Choose a valid end date that does not " +
            "extend the existing rule."
        );

        return;
      }
    }

    /* -----------------------------------------------------
       Execute lifecycle operation
    ----------------------------------------------------- */

    lock.current = true;

    setBusy(true);

    setError(null);

    try {
      switch (pending.kind) {
        case "enable": {
          await actions.enableAssignment(
            current.id
          );

          notify({ title: "Assignment enabled", tone: "success" });

          break;
        }

        case "disable": {
          await actions.disableAssignment(
            current.id
          );

          notify({ title: "Assignment disabled", tone: "success" });

          break;
        }

        case "end": {
          await actions.endAssignment(
            current.id,
            end
          );

          setMessage(
            `Assignment end date updated to ${end}.`
          );

          break;
        }
      }

      setPending(null);
    } catch (operationError) {
      setError(
        operationError instanceof Error
          ? operationError.message
          : "Unable to update the assignment."
      );
    } finally {
      lock.current = false;

      setBusy(false);
    }
  }

  /* =======================================================
     Refresh assignment information
  ======================================================= */

  async function refresh(): Promise<void> {
    if (lock.current) {
      return;
    }

    setManagerError(null);

    try {
      await Promise.all([
        data.refresh(),

        templates.refresh(),
      ]);
    } catch (refreshError) {
      setManagerError(
        refreshError instanceof Error
          ? refreshError.message
          : "Unable to refresh assignment information."
      );
    }
  }

  /* =======================================================
     Assignment creation view
  ======================================================= */

  if (view.mode === "create") {
    return (
      <ScrollSection trigger={view.mode}>
        <AssignmentEditor
          key="create-assignment"
          today={today}
          templates={
            templates.activeTemplates
          }
          assignments={
            data.allAssignments
          }
          saving={
            actions.creating
          }
          onSave={save}
          onCancel={closeEditor}
        />
      </ScrollSection>
    );
  }

  /* =======================================================
     Assignment editing view
  ======================================================= */

  if (view.mode === "edit") {
    return (
      <ScrollSection trigger={view.mode}>
        <AssignmentEditor
          key={`edit-assignment-${view.assignment.id}`}
          today={today}
          assignment={
            view.assignment
          }
          templates={
            templates.allTemplates
          }
          assignments={
            data.allAssignments
          }
          saving={
            actions.isAssignmentSaving(
              view.assignment.id
            )
          }
          onSave={save}
          onSaveEdit={saveEdit}
          onCancel={closeEditor}
        />
      </ScrollSection>
    );
  }

  /* =======================================================
     Library state
  ======================================================= */

  const refreshing =
    data.refreshing ||
    templates.refreshing;

  const navigationDisabled =
    busy ||
    pending !== null;

  /* =======================================================
     Assignment library
  ======================================================= */

  return (
    <ScrollSection trigger={view.mode} className="space-y-6">
      {/* =================================================
          Manager header
      ================================================= */}

      <header className="space-y-4">
        <button
          type="button"
          className="button-ghost inline-flex items-center gap-2"
          onClick={onBack}
          disabled={navigationDisabled}
        >
          <ArrowLeft
            size={17}
            aria-hidden="true"
          />

          Weekly calendar
        </button>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              Recurring assignments
            </h2>

            <p className="max-w-xl text-sm leading-relaxed text-muted">
              Choose when your routines apply,
              manage recurring rules and update
              your schedule as your needs change.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="button-ghost inline-flex items-center justify-center gap-2"
              onClick={() =>
                void refresh()
              }
              disabled={
                refreshing ||
                navigationDisabled
              }
            >
              <RefreshCw
                size={16}
                className={
                  refreshing
                    ? "animate-spin"
                    : undefined
                }
                aria-hidden="true"
              />

              Refresh
            </button>

            <button
              type="button"
              className="button-secondary inline-flex items-center justify-center gap-2"
              onClick={onOpenTemplates}
              disabled={navigationDisabled}
            >
              <LayoutTemplate
                size={17}
                aria-hidden="true"
              />

              Template library
            </button>

            <button
              type="button"
              className="button-primary inline-flex items-center justify-center gap-2"
              disabled={!canCreate}
              onClick={openCreate}
            >
              <CalendarPlus
                size={17}
                aria-hidden="true"
              />

              Create assignment
            </button>
          </div>
        </div>
      </header>

      {/* =================================================
          Success feedback
      ================================================= */}

      {message && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/5 p-4"
        >
          <CheckCircle2
            size={20}
            className="mt-0.5 shrink-0 text-success"
            aria-hidden="true"
          />

          <p className="flex-1 text-sm leading-relaxed text-foreground">
            {message}
          </p>

          <button
            type="button"
            className="shrink-0 rounded-lg p-1 text-muted hover:bg-surface-secondary"
            aria-label="Dismiss success message"
            onClick={() =>
              setMessage("")
            }
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* =================================================
          Manager errors
      ================================================= */}

      {managerError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4"
        >
          <AlertCircle
            size={20}
            className="mt-0.5 shrink-0 text-danger"
            aria-hidden="true"
          />

          <p className="flex-1 text-sm leading-relaxed text-foreground">
            {managerError}
          </p>

          <button
            type="button"
            className="shrink-0 rounded-lg p-1 text-muted hover:bg-surface-secondary"
            aria-label="Dismiss error message"
            onClick={() =>
              setManagerError(null)
            }
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* =================================================
          Data loading errors
      ================================================= */}

      {(data.error ||
        templates.error) && (
        <div
          role="alert"
          className="surface-card flex flex-wrap items-center justify-between gap-4 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={20}
              className="mt-0.5 shrink-0 text-danger"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="font-medium text-foreground">
                Schedule information unavailable
              </p>

              <p className="text-sm text-muted">
                {data.error
                  ? "Unable to load current assignments."
                  : "Unable to load routine templates."}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={
              refreshing ||
              navigationDisabled
            }
            onClick={() =>
              void refresh()
            }
          >
            <RefreshCw
              size={16}
              className={
                refreshing
                  ? "animate-spin"
                  : undefined
              }
              aria-hidden="true"
            />

            Retry
          </button>
        </div>
      )}

      {/* =================================================
          Loading state
      ================================================= */}

      {data.loading &&
      !data.ready ? (
        <div
          role="status"
          className="surface-card flex items-center justify-center gap-3 p-10 text-sm text-muted"
        >
          <LoaderCircle
            size={20}
            className="animate-spin text-primary"
            aria-hidden="true"
          />

          Loading assignments...
        </div>
      ) : (
        data.ready && (
          <>
            {/* ===========================================
                Assignment overview
            =========================================== */}

            <AssignmentOverview
              summary={data.summary}
            />

            {/* ===========================================
                Assignment filters
            =========================================== */}

            <AssignmentToolbar
              search={search}
              filter={filter}
              recurrence={recurrence}
              count={
                data.assignments.length
              }
              onSearch={setSearch}
              onFilter={setFilter}
              onRecurrence={setRecurrence}
              onReset={reset}
            />

            {/* ===========================================
                Assignment library
            =========================================== */}

            {data.assignments.length > 0 ? (
              <AssignmentList
                items={
                  data.assignmentInformation
                }
                today={today}
                disabled={
                  interactionBlocked
                }
                onAction={openAction}
                onEdit={openEdit}
              />
            ) : (
              <AssignmentEmptyState
                filtered={
                  data.allAssignments.length > 0
                }
                canCreate={canCreate}
                onCreate={openCreate}
                onReset={reset}
              />
            )}
          </>
        )
      )}

      {/* =================================================
          End-date management
      ================================================= */}

      {pending?.kind === "end" && (
        <ScrollSection trigger={true} className="surface-card space-y-4 p-5">
          <div className="space-y-1">
            <h3 className="font-semibold text-foreground">
              Choose an inclusive end date
            </h3>

            <p className="text-sm text-muted">
              {pending.info.assignment.label ||
                pending.info.template?.name ||
                "Recurring assignment"}
            </p>
          </div>

          <label className="block space-y-2">
            <span className="field-label">
              Assignment end date
            </span>

            <input
              type="date"
              className="input-field"
              min={
                pending.info.assignment.recurrence
                  .startDate > today
                  ? pending.info.assignment.recurrence
                      .startDate
                  : today
              }
              max={
                pending.info.assignment.recurrence
                  .endDate
              }
              value={end}
              disabled={busy}
              onChange={(event) => {
                setEnd(
                  event.target.value as DateKey
                );

                setError(null);
              }}
            />
          </label>

          {error && (
            <p
              role="alert"
              className="text-sm text-danger"
            >
              {error}
            </p>
          )}

          <p className="text-xs leading-relaxed text-muted">
            Recorded days remain unchanged.
            Unrecorded schedules may change
            after the selected end date.
          </p>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className="button-secondary"
              disabled={busy}
              onClick={closeAction}
            >
              Cancel
            </button>

            <button
              type="button"
              className="button-primary inline-flex items-center justify-center gap-2"
              disabled={
                busy || !end
              }
              onClick={() =>
                void confirm()
              }
            >
              {busy && (
                <LoaderCircle
                  size={16}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}

              {busy
                ? "Saving..."
                : "Save end date"}
            </button>
          </div>
        </ScrollSection>
      )}

      {/* =================================================
          Enable / disable confirmation
      ================================================= */}

      {pending &&
        pending.kind !== "end" && (
          <ConfirmationDialog
            title={
              pending.kind === "enable"
                ? "Enable assignment?"
                : "Disable assignment?"
            }
            description="This changes the entire recurring rule, including unrecorded past dates. Existing daily records remain unchanged."
            confirmLabel={
              pending.kind === "enable"
                ? "Enable"
                : "Disable"
            }
            destructive={
              pending.kind === "disable"
            }
            busy={busy}
            error={error}
            onCancel={closeAction}
            onConfirm={() =>
              void confirm()
            }
          />
        )}
    </ScrollSection>
  );
}
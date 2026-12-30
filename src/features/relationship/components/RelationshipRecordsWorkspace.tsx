"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  Heart,
  Plus,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
} from "lucide-react";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import {
  useToast,
} from "@/components/shared/ToastProvider";

import {
  useRegisterNavigationGuard,
} from "@/hooks/useNavigationGuard";

import {
  executeRelationshipRequest,
  type RelationshipServiceRequest,
} from "../client/relationshipService";

import {
  RelationshipClientError,
} from "../client/relationshipClientError";

import {
  useRelationshipRecords,
} from "../hooks/useRelationshipRecords";

import type {
  RelationshipRecord,
  RelationshipRecordStatus,
} from "@/types/relationship/connections";

import {
  createRelationshipSchema,
  type CreateRelationshipInput,
} from "@/lib/validation/relationship/connections";

import RelationshipCard from "./RelationshipCard";
import RelationshipEditor from "./RelationshipEditor";

type RecordMutation = RelationshipServiceRequest<
  "record.create" |
  "record.update" |
  "record.archive" |
  "record.restore"
>;

interface RecordsWorkspaceProps {
  userId: string;
  status: RelationshipRecordStatus;
  createRequested?: boolean;
  onCreateRequestHandled?: () => void;
}

type EditorState =
  | { mode: "create" }
  | { mode: "edit"; record: RelationshipRecord }
  | null;

export default function RelationshipRecordsWorkspace({
  userId,
  status,
  createRequested = false,
  onCreateRequestHandled,
}: RecordsWorkspaceProps) {
  const query = useRelationshipRecords(userId, status);

  const confirm = useConfirmation();
  const { notify } = useToast();

  const [editor, setEditor] = useState<EditorState>(
    createRequested ? { mode: "create" } : null,
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);

  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const session = new AbortController();
    controller.current = session;

    return () => {
      session.abort();

      if (controller.current === session) {
        controller.current = null;
      }
    };
  }, []);

  useRegisterNavigationGuard(
    busy,
    async () => !lock.current,
    () => !lock.current,
  );

  if (createRequested) {
    if (!editor && !busy) {
      setEditor({ mode: "create" });
      setError(null);
    }
  }

  function closeEditor() {
    setEditor(null);
    setError(null);
    onCreateRequestHandled?.();
  }

  async function mutate(
    request: RecordMutation,
    successTitle: string,
    closeOnSuccess = false,
  ) {
    const session = controller.current;

    if (
      lock.current ||
      uncertain ||
      !session ||
      session.signal.aborted
    ) {
      return;
    }

    lock.current = true;
    setBusy(true);
    setError(null);

    try {
      await executeRelationshipRequest(request, {
        expectedUserId: userId,
        signal: session.signal,
      });

      if (session.signal.aborted) return;

      if (closeOnSuccess) {
        closeEditor();
      }

      query.refresh();

      notify({
        title: successTitle,
        tone: "success",
      });
    } catch (failure) {
      if (session.signal.aborted) return;

      const message =
        failure instanceof RelationshipClientError
          ? failure.message
          : "Unable to complete the relationship action.";

      const outcomeUncertain =
        !(failure instanceof RelationshipClientError) ||
        [
          "NETWORK_ERROR",
          "INVALID_RESPONSE",
          "REQUEST_ABORTED",
          "INTERNAL_ERROR",
          "TEMPORARILY_UNAVAILABLE",
        ].includes(failure.code);

      if (outcomeUncertain) {
        setUncertain(true);
        query.refresh();
      }

      setError(message);

      notify({
        title: outcomeUncertain
          ? "Action outcome uncertain"
          : "Relationship action failed",
        description: message,
        tone: "error",
      });
    } finally {
      if (!session.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  async function save(input: CreateRelationshipInput) {
    if (!editor) return;

    if (editor.mode === "create") {
      await mutate(
        {
          operation: "record.create",
          input,
        },
        "Relationship created",
        true,
      );

      return;
    }

    await mutate(
      {
        operation: "record.update",
        input: {
          relationshipId: editor.record.id,
          updates: createRelationshipSchema.parse(input),
        },
      },
      "Relationship updated",
      true,
    );
  }

  async function changeLifecycle(
    record: RelationshipRecord,
    restore: boolean,
  ) {
    const session = controller.current;

    if (
      lock.current ||
      editor ||
      uncertain ||
      !session ||
      session.signal.aborted
    ) {
      return;
    }

    lock.current = true;
    setBusy(true);

    let accepted = false;

    try {
      accepted = await confirm({
        title: restore
          ? "Restore relationship?"
          : "Archive relationship?",
        description: restore
          ? "This relationship will return to your active records."
          : "This relationship will move to your archived records.",
        confirmLabel: restore ? "Restore" : "Archive",
        cancelLabel: "Cancel",
        tone: restore ? undefined : "danger",
      });
    } finally {
      if (!session.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }

    if (!accepted || session.signal.aborted) return;

    await mutate(
      restore
        ? {
            operation: "record.restore",
            input: { relationshipId: record.id },
          }
        : {
            operation: "record.archive",
            input: { relationshipId: record.id },
          },
      restore
        ? "Relationship restored"
        : "Relationship archived",
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="section-heading">
            {status === "active"
              ? "Your relationships"
              : "Archived relationships"}
          </h2>

          <p className="muted-text mt-2">
            {status === "active"
              ? "Manage your personal relationship records."
              : "Review and restore previously archived records."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button-secondary"
            disabled={busy || query.loading || !!editor}
            onClick={query.refresh}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>

          {status === "active" && (
            <button
              type="button"
              className="button-primary"
              disabled={busy || !!editor || uncertain}
              onClick={() => {
                setError(null);
                setEditor({ mode: "create" });
              }}
            >
              <Plus size={18} aria-hidden="true" />
              Add relationship
            </button>
          )}
        </div>
      </div>

      {uncertain && (
        <div
          role="alert"
          className="surface-card space-y-3 border-warning/40 p-5"
        >
          <h3 className="font-semibold text-warning">
            Review the previous action
          </h3>

          <p className="muted-text">
            The previous request may have completed. Check your
            refreshed records before submitting another change.
            The action will not be retried automatically.
          </p>

          <button
            type="button"
            className="button-secondary"
            disabled={query.loading || !!query.error}
            onClick={() => {
              closeEditor();
              setUncertain(false);
            }}
          >
            Discard pending editor and review records
          </button>
        </div>
      )}

      {editor && (
        <RelationshipEditor
          key={
            editor.mode === "edit"
              ? editor.record.id
              : "create"
          }
          record={
            editor.mode === "edit"
              ? editor.record
              : undefined
          }
          saving={busy || uncertain}
          error={error}
          onSave={save}
          onClose={closeEditor}
        />
      )}

      {!editor && error && (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 p-4 text-sm text-danger"
        >
          {error}
        </p>
      )}

      {query.loading ? (
        <div
          role="status"
          className="surface-card flex items-center justify-center gap-3 p-12 text-muted"
        >
          <LoaderCircle
            className="animate-spin"
            size={22}
            aria-hidden="true"
          />
          Loading relationships...
        </div>
      ) : query.error ? (
        <div className="surface-card space-y-4 p-6">
          <p role="alert" className="text-danger">
            {query.error}
          </p>

          <button
            type="button"
            className="button-secondary"
            onClick={query.refresh}
          >
            Try again
          </button>
        </div>
      ) : query.records.length === 0 ? (
        <div className="surface-card flex flex-col items-center px-6 py-14 text-center">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-soft">
            <Heart size={30} aria-hidden="true" />
          </div>

          <h3 className="font-heading text-2xl">
            {status === "active"
              ? "Make room for meaningful connections"
              : "No archived relationships"}
          </h3>

          <p className="muted-text mt-3 max-w-md">
            {status === "active"
              ? "Add a partner, friend, family member or someone else who matters to you."
              : "Relationships you archive will appear here."}
          </p>

          {status === "active" && !editor && (
            <button
              type="button"
              className="button-primary mt-6"
              disabled={busy || uncertain}
              onClick={() => {
                setError(null);
                setEditor({ mode: "create" });
              }}
            >
              <Plus size={18} aria-hidden="true" />
              Add your first relationship
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {query.records.map((record) => (
            <RelationshipCard
              key={record.id}
              relationship={record}
              disabled={busy || !!editor || uncertain}
              onEdit={(selected) => {
                setError(null);
                setEditor({
                  mode: "edit",
                  record: selected,
                });
              }}
              onArchive={(selected) =>
                void changeLifecycle(selected, false)
              }
              onRestore={(selected) =>
                void changeLifecycle(selected, true)
              }
            />
          ))}
        </div>
      )}

      {(query.hasPreviousPage || query.hasNextPage) && (
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            className="button-secondary"
            disabled={
              !query.hasPreviousPage ||
              busy ||
              !!editor ||
              query.loading
            }
            onClick={query.previousPage}
          >
            <ChevronLeft size={17} aria-hidden="true" />
            Previous
          </button>

          <span className="text-sm text-muted">
            Page {query.page}
          </span>

          <button
            type="button"
            className="button-secondary"
            disabled={
              !query.hasNextPage ||
              busy ||
              !!editor ||
              query.loading
            }
            onClick={query.nextPage}
          >
            Next
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

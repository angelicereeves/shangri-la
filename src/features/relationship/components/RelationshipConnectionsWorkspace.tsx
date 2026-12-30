"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

import {
  Users,
  UserPlus,
  Mail,
  KeyRound,
  Copy,
  Check,
  X,
  Link2Off,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import {
  useToast,
} from "@/components/shared/ToastProvider";

import ScrollSection from "@/components/shared/ScrollSection";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  useRelationshipPage,
} from "../hooks/useRelationshipPage";

import {
  useRelationshipAction,
} from "../hooks/useRelationshipAction";

import {
  useRelationshipRecords,
} from "../hooks/useRelationshipRecords";

import {
  sendEmailInvitationSchema,
  redeemConnectionCodeSchema,
} from "@/lib/validation/relationship/invitations";

import RelationshipPageList from "./RelationshipPageList";

type EditorMode = "email" | "generate" | "redeem" | null;

interface GeneratedCode {
  code: string;
  expiresAt: string;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function RelationshipConnectionsWorkspace({
  userId,
}: {
  userId: string;
}) {
  const confirm = useConfirmation();
  const { notify } = useToast();

  const [revision, setRevision] = useState(0);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);
  const [editor, setEditor] = useState<EditorMode>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [relationshipId, setRelationshipId] = useState("");
  const [generatedCode, setGeneratedCode] =
    useState<GeneratedCode | null>(null);

  const [acceptingId, setAcceptingId] =
    useState<string | null>(null);

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const records = useRelationshipRecords(userId, "active");
  const refreshRecords = records.refresh;

  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
    refreshRecords();
  }, [refreshRecords]);

  const action = useRelationshipAction(userId, refresh);

  const loadConnections = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      executeRelationshipRequest(
        {
          operation: "connection.list",
          input: {
            limit: 25,
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        { expectedUserId: userId, signal },
      ),
    [userId],
  );

  const loadIncoming = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      executeRelationshipRequest(
        {
          operation: "invitation.list",
          input: {
            direction: "incoming",
            limit: 25,
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        { expectedUserId: userId, signal },
      ),
    [userId],
  );

  const loadOutgoing = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      executeRelationshipRequest(
        {
          operation: "invitation.list",
          input: {
            direction: "outgoing",
            limit: 25,
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        { expectedUserId: userId, signal },
      ),
    [userId],
  );

  const loadReceipts = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      executeRelationshipRequest(
        {
          operation: "emailReceipt.list",
          input: {
            limit: 25,
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        { expectedUserId: userId, signal },
      ),
    [userId],
  );

  const connections = useRelationshipPage(
    `${userId}:connections`,
    revision,
    loadConnections,
  );

  const incoming = useRelationshipPage(
    `${userId}:incoming`,
    revision,
    loadIncoming,
  );

  const outgoing = useRelationshipPage(
    `${userId}:outgoing`,
    revision,
    loadOutgoing,
  );

  const receipts = useRelationshipPage(
    `${userId}:receipts`,
    revision,
    loadReceipts,
  );

  const disabled = action.busy || action.uncertain;

  const dirty = Boolean(
    (editor || acceptingId) &&
    (email || code || relationshipId),
  );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: action.busy,
    description:
      "Your unfinished connection request will be discarded.",
    isSubmissionLocked: action.isLocked,
  });

  function resetEditor() {
    setEditor(null);
    setAcceptingId(null);
    setEmail("");
    setCode("");
    setRelationshipId("");
    setValidationError(null);
  }

  async function openEditor(mode: EditorMode) {
    if (disabled || action.isLocked()) return;

    if (!(await canLeave())) return;

    resetEditor();
    action.clearError();
    setEditor(mode);
  }

  async function closeEditor() {
    if (await canLeave()) {
      resetEditor();
      action.clearError();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (disabled || action.isLocked()) return;

    setValidationError(null);

    const selectedRelationship = relationshipId || null;

    if (editor === "email") {
      const parsed = sendEmailInvitationSchema.safeParse({
        email,
        relationshipId: selectedRelationship,
      });

      if (!parsed.success) {
        setValidationError("Enter a valid email address.");
        return;
      }

      const result = await action.execute(
        {
          operation: "invitation.sendEmail",
          input: parsed.data,
        },
        "Invitation request submitted",
      );

      if (result) resetEditor();
    }

    if (editor === "generate") {
      if (generatedCode) {
        setValidationError(
          "Revoke your currently displayed code before generating another.",
        );
        return;
      }

      const result = await action.execute(
        {
          operation: "code.generate",
          input: {
            relationshipId: selectedRelationship,
          },
        },
        "Connection code generated",
      );

      if (result) {
        setGeneratedCode(result);
        resetEditor();
      }
    }

    if (editor === "redeem") {
      const parsed = redeemConnectionCodeSchema.safeParse({
        code,
        relationshipId: selectedRelationship,
      });

      if (!parsed.success) {
        setValidationError(
          "Enter a valid 32-character connection code.",
        );
        return;
      }

      const result = await action.execute(
        {
          operation: "code.redeem",
          input: parsed.data,
        },
        "Connection request submitted",
      );

      if (result) resetEditor();
    }

    if (acceptingId) {
      const result = await action.execute(
        {
          operation: "invitation.accept",
          input: {
            invitationId: acceptingId,
            relationshipId: selectedRelationship,
          },
        },
        "Connection accepted",
      );

      if (result) {
        resetEditor();
        records.refresh();
      }
    }
  }

  async function copyCode() {
    if (!generatedCode) return;

    try {
      await navigator.clipboard.writeText(
        generatedCode.code,
      );

      notify({
        title: "Connection code copied",
        tone: "success",
      });
    } catch {
      notify({
        title: "Unable to copy code",
        description: "Select and copy the displayed code manually.",
        tone: "error",
      });
    }
  }

  async function revokeCode() {
    if (!generatedCode) return;

    const result = await action.execute(
      {
        operation: "code.revoke",
        input: {
          code: generatedCode.code,
        },
      },
      "Code revocation processed",
      () =>
        confirm({
          title: "Revoke connection code?",
          description:
            "This code will no longer be available for new connection requests.",
          confirmLabel: "Revoke code",
          cancelLabel: "Cancel",
          tone: "danger",
        }),
    );

    if (result) setGeneratedCode(null);
  }

  async function beginAccept(invitationId: string) {
    if (disabled || action.isLocked()) return;

    if (!(await canLeave())) return;

    resetEditor();
    action.clearError();
    setAcceptingId(invitationId);
  }

  const editorOpen = Boolean(editor || acceptingId);

  const listActionsDisabled = disabled || editorOpen;

  const reconciliationReady =
    !connections.loading &&
    !incoming.loading &&
    !outgoing.loading &&
    !receipts.loading &&
    !connections.error &&
    !incoming.error &&
    !outgoing.error &&
    !receipts.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="section-heading">
            Account connections
          </h2>

          <p className="muted-text mt-2">
            Connect with people you trust and grow together.
          </p>
        </div>

        <button
          type="button"
          className="button-secondary"
          disabled={action.busy}
          onClick={refresh}
        >
          <RefreshCw size={17} aria-hidden="true" />
          Refresh all
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            mode: "email" as const,
            title: "Invite by email",
            description:
              "Send a private connection invitation.",
            icon: Mail,
          },
          {
            mode: "generate" as const,
            title: "Generate a code",
            description:
              "Create a code to share with someone you trust.",
            icon: KeyRound,
          },
          {
            mode: "redeem" as const,
            title: "Enter a code",
            description:
              "Request a connection using someone else's code.",
            icon: UserPlus,
          },
        ].map(({ mode, title, description, icon: Icon }) => (
          <button
            key={mode}
            type="button"
            disabled={disabled}
            onClick={() => void openEditor(mode)}
            className="surface-card flex flex-col items-start gap-4 p-5 text-left transition-colors hover:border-primary disabled:opacity-60"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft">
              <Icon size={23} aria-hidden="true" />
            </span>

            <h3 className="font-heading text-xl">
              {title}
            </h3>

            <p className="muted-text">
              {description}
            </p>
          </button>
        ))}
      </div>

      <div className="surface-card flex items-start gap-3 p-5">
        <ShieldCheck
          size={24}
          className="shrink-0 text-success"
          aria-hidden="true"
        />

        <p className="text-sm leading-relaxed text-muted">
          Connections require mutual consent. Connecting does
          not automatically grant access to your schedules,
          habits, goals, growth records or private journal.
        </p>
      </div>

      {action.uncertain && (
        <div
          role="alert"
          className="surface-card space-y-3 border-warning/40 p-5"
        >
          <h3 className="font-semibold text-warning">
            Review the previous action
          </h3>

          <p className="muted-text">
            Your previous request may have completed.
            Review the refreshed connection and invitation
            lists before submitting another request.
            No automatic retry will be attempted.
          </p>

          <button
            type="button"
            className="button-secondary"
            disabled={!reconciliationReady}
            onClick={() => {
              resetEditor();
              action.acknowledgeUncertainOutcome();
            }}
          >
            I have reviewed the current state
          </button>
        </div>
      )}

      {generatedCode && (
        <section className="surface-card space-y-4 p-5 sm:p-6">
          <h3 className="font-heading text-xl">
            Your connection code
          </h3>

          <p className="muted-text">
            Share this code only with the intended person.
            Keep a copy if you need to revoke it later.
          </p>

          <div className="select-all break-all rounded-xl bg-surface-secondary p-4 font-mono text-lg font-semibold tracking-wider">
            {generatedCode.code}
          </div>

          <p className="text-sm text-muted">
            Expires: {formatDate(generatedCode.expiresAt)}
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="button-primary"
              disabled={action.busy}
              onClick={() => void copyCode()}
            >
              <Copy size={16} aria-hidden="true" />
              Copy code
            </button>

            <button
              type="button"
              className="button-secondary"
              disabled={disabled || editorOpen}
              onClick={() => void revokeCode()}
            >
              Revoke code
            </button>
          </div>
        </section>
      )}

      {editorOpen && (
        <ScrollSection
          trigger={acceptingId ?? editor ?? "connection"}
          label="Connection editor"
          className="surface-card space-y-5 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-heading text-2xl">
              {acceptingId
                ? "Accept connection"
                : editor === "email"
                  ? "Invite by email"
                  : editor === "generate"
                    ? "Generate connection code"
                    : "Enter connection code"}
            </h3>

            <button
              type="button"
              className="button-ghost"
              disabled={disabled}
              aria-label="Close connection editor"
              onClick={() => void closeEditor()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={submit} className="space-y-5">
            <fieldset
              disabled={disabled}
              className="min-w-0 space-y-5"
            >
              {editor === "email" && (
                <label className="block">
                  <span className="field-label">
                    Email address
                  </span>

                  <input
                    required
                    type="email"
                    maxLength={320}
                    className="input-field"
                    placeholder="person@example.com"
                    value={email}
                    onChange={(event) =>
                      setEmail(event.target.value)
                    }
                  />
                </label>
              )}

              {editor === "redeem" && (
                <label className="block">
                  <span className="field-label">
                    Connection code
                  </span>

                  <input
                    required
                    maxLength={32}
                    autoComplete="off"
                    spellCheck={false}
                    className="input-field font-mono uppercase"
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value)
                    }
                  />
                </label>
              )}

              <label className="block">
                <span className="field-label">
                  Personal relationship record
                </span>

                <select
                  className="input-field"
                  value={relationshipId}
                  disabled={records.loading || !!records.error}
                  onChange={(event) =>
                    setRelationshipId(event.target.value)
                  }
                >
                  <option value="">
                    No existing record selected
                  </option>

                  {records.records
                    .filter((record) => !record.connectionId)
                    .map((record) => (
                      <option
                        key={record.id}
                        value={record.id}
                      >
                        {record.name}
                      </option>
                    ))}
                </select>
              </label>

              {records.loading && (
                <p role="status" className="muted-text">
                  Loading personal relationships...
                </p>
              )}

              {records.error && (
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-danger">
                    {records.error}
                  </p>

                  <button
                    type="button"
                    className="button-secondary"
                    onClick={records.refresh}
                  >
                    Retry loading relationships
                  </button>
                </div>
              )}

              {(records.hasPreviousPage ||
                records.hasNextPage) && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={!records.hasPreviousPage}
                    onClick={() => {
                      setRelationshipId("");
                      records.previousPage();
                    }}
                  >
                    Previous records
                  </button>

                  <span className="text-sm text-muted">
                    Page {records.page}
                  </span>

                  <button
                    type="button"
                    className="button-secondary"
                    disabled={!records.hasNextPage}
                    onClick={() => {
                      setRelationshipId("");
                      records.nextPage();
                    }}
                  >
                    Next records
                  </button>
                </div>
              )}

              <p className="muted-text">
                Optionally link this request to an existing
                personal relationship record.
              </p>
            </fieldset>

            {validationError && (
              <p role="alert" className="text-sm text-danger">
                {validationError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
              <button
                type="button"
                className="button-secondary"
                disabled={disabled}
                onClick={() => void closeEditor()}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="button-primary"
                disabled={
                  disabled ||
                  records.loading ||
                  !!records.error
                }
              >
                {action.busy
                  ? "Processing..."
                  : acceptingId
                    ? "Accept connection"
                    : editor === "generate"
                      ? "Generate code"
                      : "Submit invitation"}
              </button>
            </div>
          </form>
        </ScrollSection>
      )}

      {action.error && (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 p-4 text-sm text-danger"
        >
          {action.error}
        </p>
      )}

      <RelationshipPageList
        title="Connected accounts"
        emptyMessage="You have no account connections on this page."
        {...connections}
        disabled={action.busy}
        renderItem={(connection) => (
          <article
            key={connection.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-4"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft">
                <Users size={20} aria-hidden="true" />
              </span>

              <div className="min-w-0">
                <h4 className="break-words font-semibold">
                  {connection.participant?.displayName ??
                    "Disconnected account"}
                </h4>

                <p className="mt-1 text-sm capitalize text-muted">
                  {connection.status}
                </p>

                <p className="mt-1 text-xs text-muted">
                  Connected {formatDate(connection.connectedAt)}
                </p>
              </div>
            </div>

            {connection.status === "connected" && (
              <button
                type="button"
                className="button-ghost text-danger"
                disabled={listActionsDisabled}
                onClick={() =>
                  void action.execute(
                    {
                      operation: "connection.disconnect",
                      input: {
                        connectionId: connection.id,
                      },
                    },
                    "Account disconnected",
                    () =>
                      confirm({
                        title: "Disconnect this account?",
                        description:
                          "This will terminate the connection and remove access granted through it.",
                        confirmLabel: "Disconnect",
                        cancelLabel: "Cancel",
                        tone: "danger",
                      }),
                  )
                }
              >
                <Link2Off size={16} aria-hidden="true" />
                Disconnect
              </button>
            )}
          </article>
        )}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <RelationshipPageList
          title="Incoming invitations"
          emptyMessage="No incoming invitations on this page."
          {...incoming}
          disabled={action.busy}
          renderItem={(invitation) => (
            <article
              key={invitation.id}
              className="space-y-3 rounded-xl border border-border p-4"
            >
              <div>
                <h4 className="break-words font-semibold">
                  {invitation.participant?.displayName ??
                    "Connection invitation"}
                </h4>

                <p className="mt-1 text-sm capitalize text-muted">
                  {invitation.status} · {invitation.method}
                </p>

                <p className="mt-1 text-xs text-muted">
                  Expires {formatDate(invitation.expiresAt)}
                </p>
              </div>

              {invitation.status === "pending" &&
                Date.parse(invitation.expiresAt) > currentTime && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="button-primary"
                      disabled={listActionsDisabled}
                      onClick={() =>
                        void beginAccept(invitation.id)
                      }
                    >
                      <Check size={16} aria-hidden="true" />
                      Accept
                    </button>

                    <button
                      type="button"
                      className="button-secondary"
                      disabled={listActionsDisabled}
                      onClick={() =>
                        void action.execute(
                          {
                            operation: "invitation.decline",
                            input: {
                              invitationId: invitation.id,
                            },
                          },
                          "Invitation declined",
                          () =>
                            confirm({
                              title: "Decline invitation?",
                              description:
                                "This connection request will be declined.",
                              confirmLabel: "Decline",
                              cancelLabel: "Keep invitation",
                            }),
                        )
                      }
                    >
                      Decline
                    </button>
                  </div>
                )}
            </article>
          )}
        />

        <RelationshipPageList
          title="Outgoing connection requests"
          emptyMessage="No outgoing connection requests on this page."
          {...outgoing}
          disabled={action.busy}
          renderItem={(invitation) => (
            <article
              key={invitation.id}
              className="space-y-3 rounded-xl border border-border p-4"
            >
              <h4 className="break-words font-semibold">
                {invitation.participant?.displayName ??
                  "Connection request"}
              </h4>

              <p className="text-sm capitalize text-muted">
                {invitation.status} · {invitation.method}
              </p>

              <p className="text-xs text-muted">
                Expires {formatDate(invitation.expiresAt)}
              </p>

              {invitation.status === "pending" &&
                invitation.method === "code" &&
                Date.parse(invitation.expiresAt) > currentTime && (
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={listActionsDisabled}
                    onClick={() =>
                      void action.execute(
                        {
                          operation: "invitation.cancel",
                          input: {
                            invitationId: invitation.id,
                          },
                        },
                        "Connection request cancelled",
                        () =>
                          confirm({
                            title: "Cancel connection request?",
                            description:
                              "The recipient will no longer be able to accept this request.",
                            confirmLabel: "Cancel request",
                            cancelLabel: "Keep request",
                            tone: "danger",
                          }),
                      )
                    }
                  >
                    Cancel request
                  </button>
                )}
            </article>
          )}
        />
      </div>

      <RelationshipPageList
        title="Email invitation history"
        emptyMessage="No email invitations on this page."
        {...receipts}
        disabled={action.busy}
        renderItem={(receipt) => (
          <article
            key={receipt.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-4"
          >
            <div className="min-w-0">
              <h4 className="break-all font-semibold">
                {receipt.email}
              </h4>

              <p className="mt-1 text-sm capitalize text-muted">
                {receipt.status}
              </p>

              <p className="mt-1 text-xs text-muted">
                Expires {formatDate(receipt.expiresAt)}
              </p>
            </div>

            {receipt.status === "submitted" &&
              Date.parse(receipt.expiresAt) > currentTime && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={listActionsDisabled}
                  onClick={() =>
                    void action.execute(
                      {
                        operation: "emailReceipt.cancel",
                        input: {
                          receiptId: receipt.id,
                        },
                      },
                      "Email invitation cancellation processed",
                      () =>
                        confirm({
                          title: "Cancel email invitation?",
                          description:
                            "This invitation will no longer be available for acceptance.",
                          confirmLabel: "Cancel invitation",
                          cancelLabel: "Keep invitation",
                          tone: "danger",
                        }),
                    )
                  }
                >
                  Cancel invitation
                </button>
              )}
          </article>
        )}
      />
    </div>
  );
}

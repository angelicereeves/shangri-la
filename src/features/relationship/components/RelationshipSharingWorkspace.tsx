"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Share2,
  ShieldCheck,
  Plus,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  X,
} from "lucide-react";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import ScrollSection from "@/components/shared/ScrollSection";
import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";

import { executeRelationshipRequest } from "../client/relationshipService";
import { RelationshipClientError } from "../client/relationshipClientError";
import { useRelationshipPage } from "../hooks/useRelationshipPage";
import { useRelationshipAction } from "../hooks/useRelationshipAction";
import { useRelationshipGrantTitles } from "../hooks/useRelationshipGrantTitles";

import RelationshipResourcePicker, {
  resourceDefinitionKey,
} from "./RelationshipResourcePicker";

import RelationshipSharingEditor, {
  defaultSharingConfiguration,
  isSharingConfigurationValid,
  type SharingConfiguration,
} from "./RelationshipSharingEditor";

import RelationshipGrantCard from "./RelationshipGrantCard";

import type {
  ResourceDefinition,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

import type {
  RelationshipSharingGrant,
  SharingGrantStatus,
} from "@/types/relationship/sharing";

import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

import type {
  RelationshipConnectionView,
} from "@/types/relationship/views";

import {
  bulkSharingSelectionSchema,
} from "@/lib/validation/relationship/sharing";

interface DiscoveryState {
  revision: number;
  definitions: ResourceDefinition[];
  relationships: RelationshipRecord[];
  connections: RelationshipConnectionView[];
  error: string | null;
}

type Editor =
  | { kind: "create" }
  | {
      kind: "edit" | "reshare";
      grant: RelationshipSharingGrant;
    };

const emptyConfiguration = (): SharingConfiguration => ({
  mode: null,
  capabilities: [],
});

function errorMessage(error: unknown): string {
  return error instanceof RelationshipClientError
    ? error.message
    : "Unable to load sharing information.";
}

function referenceKey(
  reference: RelationshipResourceSummary["reference"],
): string {
  return JSON.stringify([
    reference.ownerUserId,
    reference.module,
    reference.resourceType,
    reference.resourceId,
  ]);
}

function useSharingDiscovery(
  userId: string,
  revision: number,
) {
  const [state, setState] =
    useState<DiscoveryState | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    const options = {
      expectedUserId: userId,
      signal: controller.signal,
    };

    async function loadRelationships(
      status: RelationshipRecord["status"],
    ) {
      const records: RelationshipRecord[] = [];
      const visited = new Set<string>();

      let cursor: string | undefined;

      do {
        const page = await executeRelationshipRequest(
          {
            operation: "record.list",
            input: {
              status,
              limit: 50,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          options,
        );

        records.push(...page.records);

        cursor = page.nextCursor ?? undefined;

        if (cursor) {
          if (visited.has(cursor)) {
            throw new Error("Invalid relationship pagination.");
          }

          visited.add(cursor);
        }
      } while (cursor);

      return records;
    }

    async function loadConnections() {
      const connections: RelationshipConnectionView[] = [];
      const visited = new Set<string>();

      let cursor: string | undefined;

      do {
        const page = await executeRelationshipRequest(
          {
            operation: "connection.list",
            input: {
              limit: 25,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          options,
        );

        connections.push(...page.items);

        cursor = page.nextCursor ?? undefined;

        if (cursor) {
          if (visited.has(cursor)) {
            throw new Error("Invalid connection pagination.");
          }

          visited.add(cursor);
        }
      } while (cursor);

      return connections;
    }

    async function load() {
      try {
        const [definitions, relationships, connections] =
          await Promise.all([
            executeRelationshipRequest(
              {
                operation: "resource.definitions",
                input: {},
              },
              options,
            ),
            Promise.all([
              loadRelationships("active"),
              loadRelationships("archived"),
            ]).then(([active, archived]) => [
              ...active,
              ...archived,
            ]),
            loadConnections(),
          ]);

        if (!controller.signal.aborted) {
          setState({
            revision,
            definitions,
            relationships,
            connections,
            error: null,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            revision,
            definitions: [],
            relationships: [],
            connections: [],
            error: errorMessage(error),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, revision]);

  const current =
    state?.revision === revision ? state : null;

  return {
    definitions: current?.definitions ?? [],
    relationships: current?.relationships ?? [],
    connections: current?.connections ?? [],
    loading: current === null,
    error: current?.error ?? null,
  };
}

export default function RelationshipSharingWorkspace({
  userId,
}: {
  userId: string;
}) {
  const confirm = useConfirmation();

  const transitionLock = useRef(false);
  const [transitionPending, setTransitionPending] =
    useState(false);

  async function confirmTransition(
    options: Parameters<typeof confirm>[0],
    apply: () => void,
  ) {
    if (transitionLock.current || action.isLocked()) return;

    transitionLock.current = true;
    setTransitionPending(true);

    try {
      if (await confirm(options)) {
        apply();
      }
    } finally {
      transitionLock.current = false;
      setTransitionPending(false);
    }
  }

  const [revision, setRevision] = useState(0);

  const [status, setStatus] =
    useState<SharingGrantStatus>("active");

  const [relationshipFilter, setRelationshipFilter] =
    useState("");

  const [editor, setEditor] =
    useState<Editor | null>(null);

  const [relationshipId, setRelationshipId] =
    useState("");

  const [definitionKey, setDefinitionKey] =
    useState("");

  const [selected, setSelected] =
    useState<RelationshipResourceSummary[]>([]);

  const [configuration, setConfiguration] =
    useState<SharingConfiguration>(emptyConfiguration);

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [knownTitles, setKnownTitles] =
    useState<Record<string, string>>({});

  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  const action = useRelationshipAction(userId, refresh);

  const discovery = useSharingDiscovery(userId, revision);

  const definition =
    discovery.definitions.find(
      (item) =>
        resourceDefinitionKey(item) === definitionKey,
    ) ?? null;

  const activeRelationships =
    discovery.relationships.filter(
      (record) => record.status === "active",
    );

  const relationship =
    activeRelationships.find(
      (item) => item.id === relationshipId,
    ) ?? null;

  const connection =
    discovery.connections.find(
      (item) =>
        item.id === relationship?.connectionId &&
        item.status === "connected" &&
        item.participant !== null,
    ) ?? null;

  const connected = connection !== null;

  const editingGrant =
    editor && editor.kind !== "create"
      ? editor.grant
      : null;

  const scope = editingGrant
    ? editingGrant.mode === "associated"
      ? "associated" as const
      : "connected" as const
    : undefined;

  const grantConnectionMatches =
    !editingGrant ||
    editingGrant.mode === "associated" ||
    (
      connection !== null &&
      connection.id === editingGrant.connectionId &&
      connection.participant?.userId ===
        editingGrant.recipientUserId
    );

  const loadGrants = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      executeRelationshipRequest(
        {
          operation: "sharing.list",
          input: {
            status,
            limit: 25,
            ...(relationshipFilter
              ? { relationshipId: relationshipFilter }
              : {}),
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        {
          expectedUserId: userId,
          signal,
        },
      ),
    [userId, status, relationshipFilter],
  );

  const grants = useRelationshipPage(
    JSON.stringify([userId, status, relationshipFilter]),
    revision,
    loadGrants,
  );

  const resolvedTitles = useRelationshipGrantTitles(
    userId,
    revision,
    grants.items,
  );

  const loadResources = useCallback(
    (cursor: string | undefined, signal: AbortSignal) => {
      if (!definitionKey) {
        return Promise.resolve({
          items: [] as RelationshipResourceSummary[],
          nextCursor: null,
        });
      }

      const [selectedModule, selectedType] =
        definitionKey.split(":");

      return executeRelationshipRequest(
        {
          operation: "resource.listOwned",
          input: {
            module: selectedModule as ResourceDefinition["module"],
            resourceType: selectedType,
            limit: 25,
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        {
          expectedUserId: userId,
          signal,
        },
      );
    },
    [userId, definitionKey],
  );

  const resources = useRelationshipPage(
    JSON.stringify([userId, definitionKey]),
    revision,
    loadResources,
  );

  const dirty = editor !== null && (
    editor.kind === "create"
      ? Boolean(
          relationshipId ||
          selected.length ||
          configuration.mode ||
          definitionKey
        )
      : (
          configuration.mode !== editor.grant.mode ||
          JSON.stringify(
            [...configuration.capabilities].sort(),
          ) !== JSON.stringify(
            [...editor.grant.capabilities].sort(),
          )
        )
  );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving:
      action.busy ||
      action.uncertain ||
      transitionPending,
    isSubmissionLocked: () =>
      action.isLocked() || transitionLock.current,
    description:
      "Your unsaved sharing configuration will be discarded.",
  });

  const blocked =
    action.busy ||
    action.uncertain ||
    transitionPending;

  const valid =
    editor !== null &&
    relationship !== null &&
    definition !== null &&
    grantConnectionMatches &&
    isSharingConfigurationValid(
      configuration,
      definition,
      connected,
      scope,
    ) &&
    (
      editor.kind !== "create" ||
      (
        selected.length > 0 &&
        selected.every(
          (item) =>
            !item.archived &&
            item.reference.ownerUserId === userId &&
            item.reference.module === definition.module &&
            item.reference.resourceType ===
              definition.resourceType,
        )
      )
    );

  const validationGuidance = !editor
    ? null
    : !relationship
      ? "Choose a relationship to continue."
      : !definition
        ? "Choose a resource type and select at least one resource."
        : editor.kind === "create" && selected.length === 0
          ? "Select at least one resource to share."
          : !configuration.mode
            ? "Choose an access level to continue."
            : configuration.mode === "collaborative" &&
                configuration.capabilities.length === 0
              ? "Select at least one collaboration permission."
              : null;

  function resetEditor() {
    setEditor(null);
    setRelationshipId("");
    setDefinitionKey("");
    setSelected([]);
    setConfiguration(emptyConfiguration());
    setValidationError(null);
    action.clearError();
  }

  function openCreate() {
    if (blocked || editor) return;

    setRelationshipId("");
    setDefinitionKey("");
    setSelected([]);
    setConfiguration(emptyConfiguration());
    setValidationError(null);
    action.clearError();
    setEditor({ kind: "create" });
  }

  function openGrant(
    grant: RelationshipSharingGrant,
    kind: "edit" | "reshare",
  ) {
    if (blocked || editor) return;

    setRelationshipId(grant.relationshipId);
    setDefinitionKey(resourceDefinitionKey(grant.resource));
    setSelected([]);

    setConfiguration(
      kind === "reshare"
        ? emptyConfiguration()
        : {
            mode: grant.mode,
            capabilities: [...grant.capabilities],
          },
    );

    setValidationError(null);
    action.clearError();
    setEditor({ kind, grant });
  }

  async function closeEditor() {
    if (blocked || action.isLocked()) return;

    if (await canLeave()) {
      resetEditor();
    }
  }

  async function changeDefinition(next: ResourceDefinition) {
    if (
      blocked ||
      transitionLock.current ||
      action.isLocked() ||
      editor?.kind !== "create"
    ) return;

    const nextKey = resourceDefinitionKey(next);

    if (nextKey === definitionKey) return;

    function apply() {
      setDefinitionKey(nextKey);
      setSelected([]);
      setConfiguration(
        relationshipId
          ? defaultSharingConfiguration(connected)
          : emptyConfiguration(),
      );
      setValidationError(null);
    }

    if (selected.length || configuration.mode) {
      await confirmTransition(
        {
          title: "Change resource type?",
          description:
            "Your current resource selection and permissions will be cleared.",
          confirmLabel: "Change resource type",
          cancelLabel: "Keep selection",
        },
        apply,
      );

      return;
    }

    apply();
  }

  async function changeRelationship(nextId: string) {
    if (
      blocked ||
      transitionLock.current ||
      action.isLocked() ||
      editor?.kind !== "create"
    ) return;

    if (nextId === relationshipId) return;

    function apply() {
      const nextRelationship = activeRelationships.find(
        (record) => record.id === nextId,
      );
      const nextConnection = discovery.connections.find(
        (item) =>
          item.id === nextRelationship?.connectionId &&
          item.status === "connected" &&
          item.participant !== null,
      );

      setRelationshipId(nextId);
      setConfiguration(
        defaultSharingConfiguration(nextConnection !== undefined),
      );
      setValidationError(null);
    }

    if (configuration.mode) {
      await confirmTransition(
        {
          title: "Change relationship?",
          description:
            "You will need to select the access level and permissions again.",
          confirmLabel: "Change relationship",
          cancelLabel: "Keep relationship",
        },
        apply,
      );

      return;
    }

    apply();
  }

  function changeSelection(
    next: RelationshipResourceSummary[],
  ) {
    setSelected(next);

    setKnownTitles((previous) => {
      const updated = { ...previous };

      for (const resource of next) {
        updated[referenceKey(resource.reference)] =
          resource.title;
      }

      return updated;
    });

    setValidationError(null);
  }

  async function save() {
    if (
      blocked ||
      action.isLocked() ||
      transitionLock.current ||
      discovery.loading ||
      discovery.error ||
      !editor ||
      !valid ||
      !configuration.mode
    ) {
      return;
    }

    const mode = configuration.mode;
    const capabilities =
      [...configuration.capabilities].sort();

    setValidationError(null);

    const recipientLabel =
      mode === "associated"
        ? relationship?.name || "this relationship"
        : connection?.participant?.displayName ||
          "the connected account";

    const accessDescription =
      mode === "associated"
        ? "This is a private association. No other account will receive access."
        : mode === "shared"
          ? "The connected account will receive read-only access."
          : `The connected account will receive view access and ${capabilities.length} explicitly selected collaboration permissions.`;

    if (editor.kind === "create") {
      const parsed = bulkSharingSelectionSchema.safeParse({
        selections: selected.map((item) => ({
          relationshipId,
          resource: item.reference,
          mode,
          capabilities,
        })),
      });

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues[0]?.message ||
          "Invalid sharing selection.",
        );

        return;
      }

      const result = await action.execute(
        {
          operation: "sharing.bulkCreate",
          input: parsed.data,
        },
        mode === "associated"
          ? "Resource associations saved"
          : "Resource sharing saved",
        () =>
          confirm({
            title: `Confirm ${selected.length} resource${selected.length === 1 ? "" : "s"}`,
            description:
              `${recipientLabel}: ${accessDescription}`,
            confirmLabel: "Confirm and save",
            cancelLabel: "Cancel",
          }),
      );

      if (result !== null) {
        resetEditor();
        setStatus("active");
        setRelationshipFilter(relationshipId);
      }

      return;
    }

    const input = {
      grantId: editor.grant.id,
      expectedRevision: editor.grant.revision,
      mode,
      capabilities,
    };

    const result = await action.execute(
      editor.kind === "edit"
        ? {
            operation: "sharing.update",
            input,
          }
        : {
            operation: "sharing.reshare",
            input,
          },
      editor.kind === "edit"
        ? "Sharing permissions updated"
        : "Sharing restored",
      () =>
        confirm({
          title: editor.kind === "edit"
            ? "Update sharing permissions?"
            : "Restore sharing?",
          description:
            `${recipientLabel}: ${accessDescription}`,
          confirmLabel: "Confirm",
          cancelLabel: "Cancel",
        }),
    );

    if (result !== null) {
      resetEditor();
      setStatus("active");
    }
  }

  async function revoke(grant: RelationshipSharingGrant) {
    if (blocked || editor || action.isLocked()) return;

    const associated = grant.mode === "associated";

    await action.execute(
      {
        operation: "sharing.revoke",
        input: {
          grantId: grant.id,
          expectedRevision: grant.revision,
        },
      },
      associated
        ? "Association removed"
        : "Sharing access revoked",
      () =>
        confirm({
          title: associated
            ? "Remove private association?"
            : "Revoke sharing access?",
          description: associated
            ? "The resource itself will not be deleted."
            : "The recipient will lose access through this grant. Your original resource will not be deleted.",
          confirmLabel: associated
            ? "Remove association"
            : "Revoke access",
          cancelLabel: "Cancel",
          tone: "danger",
        }),
    );
  }

  return (
    <section className="space-y-6">
      <div className="surface-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-primary-soft p-3">
              <Share2 size={24} aria-hidden="true" />
            </div>

            <div>
              <h2 className="section-heading">
                Manage sharing
              </h2>

              <p className="muted-text mt-2">
                Choose what to share, with whom, and how
                they can interact with your resources.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="button-secondary"
              disabled={blocked || Boolean(editor)}
              onClick={refresh}
            >
              <RefreshCw size={17} aria-hidden="true" />
              Refresh
            </button>

            <button
              type="button"
              className="button-primary"
              disabled={
                blocked ||
                Boolean(editor) ||
                discovery.loading ||
                Boolean(discovery.error) ||
                activeRelationships.length === 0
              }
              onClick={openCreate}
            >
              <Plus size={18} aria-hidden="true" />
              Share resources
            </button>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl bg-surface-secondary p-4">
          <ShieldCheck
            size={22}
            className="shrink-0 text-success"
            aria-hidden="true"
          />

          <p className="muted-text text-sm">
            Sharing is always opt-in. Your connections
            cannot access resources unless you explicitly
            authorize them. Your journal remains private.
          </p>
        </div>

        {discovery.loading && (
          <p role="status" className="muted-text">
            Loading relationships and available resources...
          </p>
        )}

        {discovery.error && (
          <div role="alert" className="space-y-2">
            <p className="text-danger">{discovery.error}</p>

            <button
              type="button"
              className="button-secondary"
              disabled={action.busy}
              onClick={refresh}
            >
              Retry loading
            </button>
          </div>
        )}

        {!discovery.loading &&
          !discovery.error &&
          activeRelationships.length === 0 && (
            <p className="muted-text">
              Create a personal relationship before
              associating or sharing resources.
            </p>
          )}
      </div>

      {action.uncertain && (
        <div
          role="alert"
          className="surface-card space-y-3 p-5"
        >
          <h3 className="font-semibold">
            Verify the previous action
          </h3>

          <p className="muted-text">
            The previous request may have completed.
            Review the refreshed grants before submitting
            another sharing action.
          </p>

          <button
            type="button"
            className="button-secondary"
            disabled={
              grants.loading ||
              Boolean(grants.error) ||
              discovery.loading ||
              Boolean(discovery.error)
            }
            onClick={() => {
              resetEditor();
              action.acknowledgeUncertainOutcome();
            }}
          >
            Discard draft and review grants
          </button>
        </div>
      )}

      {editor && (
        <ScrollSection
          trigger={editor.kind === "create"
            ? "new-sharing"
            : `${editor.kind}:${editor.grant.id}`}
          label="Sharing configuration editor"
          className="surface-card space-y-6 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="section-heading">
                {editor.kind === "create"
                  ? "Share resources"
                  : editor.kind === "edit"
                    ? "Edit access"
                    : "Restore sharing"}
              </h2>

              <p className="muted-text mt-1">
                Configure exactly what this relationship
                can access.
              </p>
            </div>

            <button
              type="button"
              aria-label="Close sharing editor"
              className="button-ghost"
              disabled={blocked}
              onClick={() => void closeEditor()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <fieldset disabled={blocked} className="space-y-5">
            <label className="block space-y-2">
              <span className="field-label">
                Relationship
              </span>

              <select
                className="input-field"
                value={relationshipId}
                disabled={
                  editor.kind !== "create" ||
                  discovery.loading ||
                  Boolean(discovery.error)
                }
                onChange={(event) =>
                  void changeRelationship(event.target.value)
                }
              >
                <option value="">
                  Choose a relationship
                </option>

                {activeRelationships.map((record) => (
                  <option key={record.id} value={record.id}>
                    {record.name}
                  </option>
                ))}
              </select>
            </label>

            {relationship && (
              <div className="rounded-xl bg-surface-secondary p-4">
                <p className="font-medium">
                  {connected
                    ? `Connected account: ${connection.participant?.displayName || "Connected user"}`
                    : "Private relationship"}
                </p>

                <p className="muted-text mt-1 text-sm">
                  {connected
                    ? "You can associate resources privately or grant explicit account access."
                    : "You can create private associations. Account sharing requires an active connection."}
                </p>
              </div>
            )}

            {!grantConnectionMatches && (
              <p role="alert" className="text-danger text-sm">
                The original account connection is no longer
                available. This grant cannot be edited or
                restored through a different connection.
              </p>
            )}

            {editor.kind === "create" ? (
              <RelationshipResourcePicker
                definitions={discovery.definitions}
                definition={definition}
                resources={resources.items}
                selected={selected}
                loading={resources.loading}
                error={resources.error}
                disabled={
                  blocked ||
                  discovery.loading ||
                  Boolean(discovery.error)
                }
                page={resources.page}
                hasPreviousPage={resources.hasPreviousPage}
                hasNextPage={resources.hasNextPage}
                onDefinitionChange={(next) =>
                  void changeDefinition(next)
                }
                onSelectionChange={changeSelection}
                onPreviousPage={resources.previousPage}
                onNextPage={resources.nextPage}
                onRetry={resources.refresh}
              />
            ) : (
              <div className="rounded-xl border border-border p-4">
                <p className="font-semibold">
                  {resolvedTitles.titles[
                    referenceKey(editor.grant.resource)
                  ] ||
                    knownTitles[
                      referenceKey(editor.grant.resource)
                    ] ||
                    definition?.singularLabel ||
                    editor.grant.resource.resourceType}
                </p>

                <p className="muted-text mt-1 break-all text-xs">
                  {editor.grant.resource.resourceId}
                </p>
              </div>
            )}

            {editor.kind === "create" &&
              selected.length > 0 && (
                <div className="space-y-3 rounded-xl border border-border p-4">
                  <h3 className="font-semibold">
                    Selected resources ({selected.length})
                  </h3>

                  {selected.map((resource) => (
                    <div
                      key={referenceKey(resource.reference)}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="min-w-0 break-words text-sm">
                        {resource.title}
                      </span>

                      <button
                        type="button"
                        className="button-ghost shrink-0"
                        aria-label={`Remove ${resource.title} from selection`}
                        onClick={() =>
                          changeSelection(
                            selected.filter(
                              (item) =>
                                referenceKey(item.reference) !==
                                referenceKey(resource.reference),
                            ),
                          )
                        }
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

            {definition &&
              relationship &&
              grantConnectionMatches &&
              (
                editor.kind !== "create" ||
                selected.length > 0
              ) && (
                <RelationshipSharingEditor
                  definition={definition}
                  configuration={configuration}
                  connected={connected}
                  scope={scope}
                  disabled={
                    blocked ||
                    discovery.loading ||
                    Boolean(discovery.error)
                  }
                  onChange={(next) => {
                    setConfiguration(next);
                    setValidationError(null);
                  }}
                />
              )}

            {(validationError || action.error) && (
              <div role="alert" className="space-y-3">
                <p className="text-danger text-sm">
                  {validationError || action.error}
                </p>

                {action.error &&
                  !action.uncertain &&
                  editor.kind !== "create" && (
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={blocked}
                      onClick={async () => {
                        if (await canLeave()) {
                          resetEditor();
                          refresh();
                        }
                      }}
                    >
                      Discard draft and reload grants
                    </button>
                  )}
              </div>
            )}

            {!valid && !validationError && !action.error && validationGuidance && (
              <p className="muted-text text-sm" role="status">
                {validationGuidance}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
              <button
                type="button"
                className="button-secondary"
                onClick={() => void closeEditor()}
              >
                Cancel
              </button>

              <button
                type="button"
                className="button-primary"
                disabled={
                  !valid ||
                  blocked ||
                  discovery.loading ||
                  Boolean(discovery.error)
                }
                onClick={() => void save()}
              >
                {action.busy && (
                  <LoaderCircle
                    size={17}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                )}

                {editor.kind === "create"
                  ? "Save sharing"
                  : editor.kind === "edit"
                    ? "Save permissions"
                    : "Restore sharing"}
              </button>
            </div>
          </fieldset>
        </ScrollSection>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="section-heading">
              Your sharing grants
            </h2>

            <p className="muted-text mt-1">
              Manage access and review previous sharing.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["active", "revoked"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={status === value
                  ? "button-primary"
                  : "button-secondary"}
                aria-pressed={status === value}
                disabled={action.busy || Boolean(editor)}
                onClick={() => setStatus(value)}
              >
                {value === "active"
                  ? "Active grants"
                  : "Sharing history"}
              </button>
            ))}
          </div>
        </div>

        <label className="block max-w-md space-y-2">
          <span className="field-label">
            Filter by relationship
          </span>

          <select
            className="input-field"
            value={relationshipFilter}
            disabled={action.busy || Boolean(editor)}
            onChange={(event) =>
              setRelationshipFilter(event.target.value)
            }
          >
            <option value="">All relationships</option>

            {discovery.relationships.map((record) => (
              <option key={record.id} value={record.id}>
                {record.name}
                {record.status === "archived"
                  ? " (Archived)"
                  : ""}
              </option>
            ))}
          </select>
        </label>

        {!editor && action.error && !action.uncertain && (
          <p role="alert" className="text-danger">
            {action.error}
          </p>
        )}

        {resolvedTitles.loading && (
          <p role="status" className="muted-text text-sm">
            Resolving resource names...
          </p>
        )}

        {resolvedTitles.incomplete && (
          <p className="muted-text text-sm">
            Some resource names could not be resolved.
            Their identifiers are shown instead.
          </p>
        )}

        {grants.loading ? (
          <div
            role="status"
            className="surface-card flex items-center justify-center gap-3 p-8"
          >
            <LoaderCircle
              size={20}
              className="animate-spin"
              aria-hidden="true"
            />
            Loading sharing grants...
          </div>
        ) : grants.error ? (
          <div role="alert" className="surface-card space-y-3 p-5">
            <p className="text-danger">{grants.error}</p>

            <button
              type="button"
              className="button-secondary"
              disabled={action.busy}
              onClick={grants.refresh}
            >
              Try again
            </button>
          </div>
        ) : grants.items.length === 0 ? (
          <div className="surface-card space-y-2 p-8 text-center">
            <h3 className="font-semibold">
              {status === "active"
                ? "No active sharing grants"
                : "No revoked grants"}
            </h3>

            <p className="muted-text">
              {status === "active"
                ? "Your resources remain private until you choose to share them."
                : "Revoked sharing grants will appear here."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {grants.items.map((grant) => (
              <RelationshipGrantCard
                key={grant.id}
                grant={grant}
                definition={discovery.definitions.find(
                  (item) =>
                    item.module === grant.resource.module &&
                    item.resourceType ===
                      grant.resource.resourceType,
                )}
                relationshipName={discovery.relationships.find(
                  (item) => item.id === grant.relationshipId,
                )?.name}
                resourceTitle={
                  resolvedTitles.titles[
                    referenceKey(grant.resource)
                  ] ||
                  knownTitles[referenceKey(grant.resource)]
                }
                disabled={
                  blocked ||
                  Boolean(editor) ||
                  discovery.loading
                }
                onEdit={() => openGrant(grant, "edit")}
                onRevoke={() => void revoke(grant)}
                onReshare={() => openGrant(grant, "reshare")}
              />
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            className="button-secondary"
            disabled={
              action.busy ||
              Boolean(editor) ||
              grants.loading ||
              !grants.hasPreviousPage
            }
            onClick={grants.previousPage}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Previous
          </button>

          <span className="muted-text text-sm">
            Page {grants.page}
          </span>

          <button
            type="button"
            className="button-secondary"
            disabled={
              action.busy ||
              Boolean(editor) ||
              grants.loading ||
              !grants.hasNextPage
            }
            onClick={grants.nextPage}
          >
            Next
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

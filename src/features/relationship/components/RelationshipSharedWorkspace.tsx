"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  Inbox,
  ShieldCheck,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import ScrollSection from "@/components/shared/ScrollSection";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  useRelationshipPage,
} from "../hooks/useRelationshipPage";

import {
  useSharedResourceDetail,
} from "../hooks/useSharedResourceDetail";

import SharedResourceCard from "./shared/SharedResourceCard";
import SharedResourceDetail from "./shared/SharedResourceDetail";

import {
  formatSharedLabel,
} from "./shared/SharedResourcePresentation";

import type {
  RelationshipConnectionView,
} from "@/types/relationship/views";

import type {
  RelationshipResourceModule,
} from "@/types/relationship/resources";

const resourceTypes = {
  schedule: [
    "template",
    "assignment",
    "daily-record",
  ],
  habits: ["habit"],
  goals: ["goal"],
  growth: [
    "skill",
    "interest",
    "development-area",
    "career-direction",
    "career-role",
    "learning-item",
    "path",
  ],
} as const;

type SharedModule = keyof typeof resourceTypes;

interface ConnectionState {
  revision: number;
  items: RelationshipConnectionView[];
  error: boolean;
}

function useSharedConnections(
  userId: string,
  revision: number,
) {
  const [state, setState] =
    useState<ConnectionState | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const items: RelationshipConnectionView[] = [];
        const visited = new Set<string>();
        let cursor: string | undefined;

        do {
          const page = await executeRelationshipRequest(
            {
              operation: "connection.list",
              input: {
                limit: 50,
                ...(cursor ? { afterId: cursor } : {}),
              },
            },
            {
              expectedUserId: userId,
              signal: controller.signal,
            },
          );

          if (controller.signal.aborted) return;

          items.push(
            ...page.items.filter(
              (item) =>
                item.status === "connected" &&
                item.participant !== null,
            ),
          );

          cursor = page.nextCursor ?? undefined;

          if (cursor) {
            if (visited.has(cursor)) {
              throw new Error("Invalid pagination cursor");
            }

            visited.add(cursor);
          }
        } while (cursor);

        if (!controller.signal.aborted) {
          setState({
            revision,
            items,
            error: false,
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({
            revision,
            items: [],
            error: true,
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
    items: current?.items ?? [],
    loading: current === null,
    error: current?.error ?? false,
  };
}

export default function RelationshipSharedWorkspace({
  userId,
}: {
  userId: string;
}) {
  const [revision, setRevision] = useState(0);

  const [connectionId, setConnectionId] =
    useState("");

  const [selectedModule, setSelectedModule] =
    useState<SharedModule | "">("");

  const [resourceType, setResourceType] =
    useState("");

  const [selectedGrantId, setSelectedGrantId] =
    useState<string | null>(null);

  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  const connections = useSharedConnections(
    userId,
    revision,
  );

  const loadResources = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      executeRelationshipRequest(
        {
          operation: "sharedResource.list",
          input: {
            limit: 25,

            ...(connectionId
              ? { connectionId }
              : {}),

            ...(selectedModule
              ? {
                  module:
                    selectedModule as RelationshipResourceModule,
                }
              : {}),

            ...(selectedModule && resourceType
              ? { resourceType }
              : {}),

            ...(cursor
              ? { afterId: cursor }
              : {}),
          },
        },
        {
          expectedUserId: userId,
          signal,
        },
      ),
    [
      userId,
      connectionId,
      selectedModule,
      resourceType,
    ],
  );

  const resources = useRelationshipPage(
    JSON.stringify([
      userId,
      connectionId,
      selectedModule,
      resourceType,
    ]),
    revision,
    loadResources,
  );

  const detail = useSharedResourceDetail(
    userId,
    selectedGrantId,
    revision,
  );

  useEffect(() => {
    function revalidate() {
      if (document.visibilityState === "visible") {
        refresh();
      }
    }

    document.addEventListener(
      "visibilitychange",
      revalidate,
    );

    return () => {
      document.removeEventListener(
        "visibilitychange",
        revalidate,
      );
    };
  }, [refresh]);

  function ownerName(
    id: string,
    ownerUserId: string,
  ): string | undefined {
    return connections.items.find(
      (connection) =>
        connection.id === id &&
        connection.participant?.userId === ownerUserId,
    )?.participant?.displayName ?? undefined;
  }

  function openResource(grantId: string) {
    setSelectedGrantId(grantId);
    refresh();
  }

  function closeResource() {
    setSelectedGrantId(null);
    refresh();
  }

  function clearFilters() {
    setConnectionId("");
    setSelectedModule("");
    setResourceType("");
  }

  const filtersActive = Boolean(
    connectionId ||
    selectedModule ||
    resourceType,
  );

  return (
    <div className="space-y-6">
      <div className="surface-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Inbox size={24} aria-hidden="true" />
            </div>

            <div>
              <h2 className="section-heading">
                Shared with you
              </h2>

              <p className="mt-1 text-sm text-muted">
                Explore resources shared by the people
                you are connected with.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="button-secondary"
            onClick={refresh}
            disabled={
              selectedGrantId
                ? detail.loading
                : resources.loading
            }
          >
            <RefreshCw size={17} aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="flex items-start gap-3 rounded-xl bg-surface-secondary p-4">
          <ShieldCheck
            size={20}
            className="shrink-0 text-success"
            aria-hidden="true"
          />

          <p className="text-sm text-muted">
            You can only access resources explicitly
            shared with your account. Resource owners
            remain in control of their permissions.
          </p>
        </div>
      </div>

      <ScrollSection
        trigger={selectedGrantId ?? "shared-inbox"}
        scrollOnMount={false}
        label={
          selectedGrantId
            ? "Shared resource details"
            : "Shared resource inbox"
        }
        className="space-y-5"
      >
        {selectedGrantId ? (
          <>
            {detail.loading ? (
              <div
                role="status"
                className="surface-card flex items-center justify-center gap-3 p-10 text-muted"
              >
                <LoaderCircle
                  size={22}
                  className="animate-spin"
                  aria-hidden="true"
                />

                Checking access and loading resource...
              </div>
            ) : detail.error ? (
              <div
                role="alert"
                className="surface-card space-y-4 p-6"
              >
                <AlertCircle
                  size={26}
                  className="text-danger"
                  aria-hidden="true"
                />

                <h3 className="section-heading">
                  {detail.accessLost
                    ? "Access unavailable"
                    : "Unable to load resource"}
                </h3>

                <p className="text-muted">
                  {detail.error}
                </p>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={closeResource}
                  >
                    <ArrowLeft size={17} aria-hidden="true" />
                    Back to shared resources
                  </button>

                  {!detail.accessLost && (
                    <button
                      type="button"
                      className="button-primary"
                      onClick={refresh}
                    >
                      Try again
                    </button>
                  )}
                </div>
              </div>
            ) : detail.resource ? (
              <SharedResourceDetail
                resource={detail.resource}
                ownerName={ownerName(
                  detail.resource.connectionId,
                  detail.resource.resource.ownerUserId,
                )}
                onClose={closeResource}
                onRefresh={refresh}
              />
            ) : null}
          </>
        ) : (
          <>
            <section className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-heading text-lg font-semibold">
                  Filter shared resources
                </h3>

                {filtersActive && (
                  <button
                    type="button"
                    className="button-ghost"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-2">
                  <span className="field-label">
                    Shared by
                  </span>

                  <select
                    className="input-field w-full"
                    value={connectionId}
                    disabled={
                      connections.loading ||
                      connections.error
                    }
                    onChange={(event) =>
                      setConnectionId(event.target.value)
                    }
                  >
                    <option value="">
                      Everyone
                    </option>

                    {connectionId &&
                      !connections.items.some(
                        (item) => item.id === connectionId,
                      ) && (
                        <option value={connectionId}>
                          Selected connection unavailable
                        </option>
                      )}

                    {connections.items.map((connection) => (
                      <option
                        key={connection.id}
                        value={connection.id}
                      >
                        {connection.participant?.displayName ??
                          "Connected account"}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2">
                  <span className="field-label">
                    Module
                  </span>

                  <select
                    className="input-field w-full"
                    value={selectedModule}
                    onChange={(event) => {
                      setSelectedModule(
                        event.target.value as SharedModule | "",
                      );

                      setResourceType("");
                    }}
                  >
                    <option value="">All modules</option>

                    {Object.keys(resourceTypes).map((item) => (
                      <option key={item} value={item}>
                        {formatSharedLabel(item)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2">
                  <span className="field-label">
                    Resource type
                  </span>

                  <select
                    className="input-field w-full"
                    value={resourceType}
                    disabled={!selectedModule}
                    onChange={(event) =>
                      setResourceType(event.target.value)
                    }
                  >
                    <option value="">All resource types</option>

                    {selectedModule &&
                      resourceTypes[selectedModule].map((type) => (
                        <option key={type} value={type}>
                          {formatSharedLabel(type)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>

              {connections.error && (
                <p role="status" className="text-sm text-muted">
                  Connection names could not be loaded.
                  Resource access is checked separately.
                </p>
              )}
            </section>

            {resources.loading ? (
              <div
                role="status"
                className="surface-card flex items-center justify-center gap-3 p-10 text-muted"
              >
                <LoaderCircle
                  size={22}
                  className="animate-spin"
                  aria-hidden="true"
                />

                Loading shared resources...
              </div>
            ) : resources.error ? (
              <div
                role="alert"
                className="surface-card space-y-4 p-6"
              >
                <p className="text-danger">
                  {resources.error}
                </p>

                <button
                  type="button"
                  className="button-secondary"
                  onClick={refresh}
                >
                  Try again
                </button>
              </div>
            ) : resources.items.length === 0 ? (
              <div className="surface-card space-y-4 p-10 text-center">
                <Inbox
                  size={40}
                  className="mx-auto text-muted"
                  aria-hidden="true"
                />

                <h3 className="font-heading text-xl font-semibold">
                  {filtersActive
                    ? "No matching resources on this page"
                    : "No shared resources on this page"}
                </h3>

                <p className="mx-auto max-w-md text-sm text-muted">
                  {resources.hasNextPage
                    ? "Additional resources may be available on the next page."
                    : filtersActive
                      ? "Try changing or clearing your filters."
                      : "Resources shared with your account will appear here."}
                </p>

                {filtersActive && (
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {resources.items.map((item) => (
                  <SharedResourceCard
                    key={item.grantId}
                    item={item}
                    ownerName={ownerName(
                      item.connectionId,
                      item.resource.ownerUserId,
                    )}
                    onOpen={() => openResource(item.grantId)}
                  />
                ))}
              </div>
            )}

            {!resources.loading &&
              !resources.error &&
              (resources.hasPreviousPage ||
                resources.hasNextPage) && (
                <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={!resources.hasPreviousPage}
                    onClick={resources.previousPage}
                  >
                    <ChevronLeft size={17} aria-hidden="true" />
                    Previous
                  </button>

                  <span className="text-sm text-muted">
                    Page {resources.page}
                  </span>

                  <button
                    type="button"
                    className="button-secondary"
                    disabled={!resources.hasNextPage}
                    onClick={resources.nextPage}
                  >
                    Next
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </div>
              )}
          </>
        )}
      </ScrollSection>
    </div>
  );
}

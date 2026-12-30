import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

import type {
  RelationshipConnectionView,
  RelationshipInvitationView,
} from "@/types/relationship/views";

import type {
  SharedResourceListItem,
} from "@/types/relationship/sharedResources";

import {
  executeRelationshipRequest,
} from "../../client/relationshipService";

export interface OverviewData {
  records: RelationshipRecord[];
  connections: RelationshipConnectionView[];
  invitations: RelationshipInvitationView[];
  sharedResources: SharedResourceListItem[];
}

export interface OverviewPage<T> {
  items: readonly T[];
  nextCursor: string | null;
}

function overviewResourceKey(item: SharedResourceListItem): string {
  const resource = item.resource;
  return [
    item.connectionId,
    resource.ownerUserId,
    resource.module,
    resource.resourceType,
    resource.resourceId,
  ].join("/");
}

export function deduplicateOverviewResources(
  resources: readonly SharedResourceListItem[],
): SharedResourceListItem[] {
  const byResource = new Map<string, SharedResourceListItem>();

  for (const resource of resources) {
    const key = overviewResourceKey(resource);
    const previous = byResource.get(key);

    if (!previous || resource.grantRevision > previous.grantRevision) {
      byResource.set(key, resource);
    }
  }

  return Array.from(byResource.values());
}

export async function collectOverviewPages<T>(
  load: (
    cursor: string | undefined,
  ) => Promise<OverviewPage<T>>,
  identify: (item: T) => string,
  signal: AbortSignal,
): Promise<T[]> {
  const items = new Map<string, T>();
  const visited = new Set<string>();

  let cursor: string | undefined;

  do {
    signal.throwIfAborted();

    const page = await load(cursor);

    signal.throwIfAborted();

    for (const item of page.items) {
      items.set(identify(item), item);
    }

    cursor = page.nextCursor ?? undefined;

    if (cursor) {
      if (visited.has(cursor)) {
        throw new Error(
          "Invalid overview pagination.",
        );
      }

      visited.add(cursor);
    }
  } while (cursor);

  return Array.from(items.values());
}

export async function loadRelationshipOverview(
  userId: string,
  signal: AbortSignal,
): Promise<OverviewData> {
  const options = {
    expectedUserId: userId,
    signal,
  };

  const [
    records,
    connections,
    invitations,
    sharedResources,
  ] = await Promise.all([
    collectOverviewPages(
      async (cursor) => {
        const page = await executeRelationshipRequest(
          {
            operation: "record.list",
            input: {
              status: "active",
              limit: 25,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          options,
        );

        return {
          items: page.records,
          nextCursor: page.nextCursor,
        };
      },
      (record) => record.id,
      signal,
    ),

    collectOverviewPages(
      (cursor) =>
        executeRelationshipRequest(
          {
            operation: "connection.list",
            input: {
              limit: 25,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          options,
        ),
      (connection) => connection.id,
      signal,
    ),

    collectOverviewPages(
      (cursor) =>
        executeRelationshipRequest(
          {
            operation: "invitation.list",
            input: {
              direction: "incoming",
              limit: 25,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          options,
        ),
      (invitation) => invitation.id,
      signal,
    ),

    collectOverviewPages(
      (cursor) =>
        executeRelationshipRequest(
          {
            operation: "sharedResource.list",
            input: {
              limit: 25,
              ...(cursor ? { afterId: cursor } : {}),
            },
          },
          options,
        ),
      (resource) => resource.grantId,
      signal,
    ),
  ]);

  signal.throwIfAborted();

  const connectedIds = new Set(
    connections
      .filter((connection) => connection.status === "connected")
      .map((connection) => connection.id),
  );

  return {
    records: records.filter(
      (record) =>
        record.status === "active" &&
        record.ownerUserId === userId,
    ),
    connections: connections.filter(
      (connection) =>
        connection.status === "connected",
    ),
    invitations: invitations.filter(
      (invitation) =>
        invitation.direction === "incoming" &&
        invitation.status === "pending",
    ),
    sharedResources: deduplicateOverviewResources(
      sharedResources.filter(
        (resource) =>
          connectedIds.has(resource.connectionId) &&
          resource.permissions.canView &&
          !resource.summary.archived,
      ),
    ),
  };
}

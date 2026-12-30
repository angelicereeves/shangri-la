import type {
  SharedResourceListItem,
} from "@/types/relationship/sharedResources";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  executeRelationshipRequest,
} from "../../client/relationshipService";

import { collectOverviewPages } from "./overviewData";

export const OVERVIEW_DETAIL_CONCURRENCY = 4;
export const OVERVIEW_DETAIL_LIMIT = 40;

export interface OverviewInsights {
  details: SharedResourceViewResponse[];
  outgoing: RelationshipSharingGrant[] | null;
  failedCount: number;
  omittedCount: number;
}

export async function mapOverviewConcurrent<T, R>(
  items: readonly T[],
  concurrency: number,
  load: (item: T) => Promise<R>,
  signal: AbortSignal,
): Promise<PromiseSettledResult<R>[]> {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw new Error("Invalid overview concurrency.");
  }

  signal.throwIfAborted();

  const results: PromiseSettledResult<R>[] =
    new Array(items.length);

  let next = 0;

  async function worker() {
    while (next < items.length) {
      signal.throwIfAborted();

      const index = next++;

      try {
        const value = await load(items[index]);

        signal.throwIfAborted();

        results[index] = {
          status: "fulfilled",
          value,
        };
      } catch (reason) {
        signal.throwIfAborted();

        results[index] = {
          status: "rejected",
          reason,
        };
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(concurrency, items.length) },
      () => worker(),
    ),
  );

  signal.throwIfAborted();

  return results;
}

function supportsOverviewInsights(
  item: SharedResourceListItem,
): boolean {
  const { module, resourceType } = item.resource;

  switch (module) {
    case "schedule":
      return resourceType === "daily-record";
    case "habits":
      return resourceType === "habit";
    case "goals":
      return resourceType === "goal";
    case "growth":
      return [
        "learning-item",
        "path",
        "career-direction",
        "skill",
      ].includes(resourceType);
    default:
      return false;
  }
}

export function selectOverviewResources(
  resources: readonly SharedResourceListItem[],
  todayKey: string | null = null,
): SharedResourceListItem[] {
  function datePriority(item: SharedResourceListItem): number {
    if (
      !todayKey ||
      item.resource.module !== "schedule" ||
      item.resource.resourceType !== "daily-record"
    ) {
      return 0;
    }

    return item.summary.title.includes(todayKey) ||
      item.resource.resourceId === todayKey
      ? 1
      : 0;
  }

  const eligible = resources
    .filter(
      (item) =>
        item.permissions.canView &&
        !item.summary.archived &&
        supportsOverviewInsights(item),
    )
    .sort(
      (left, right) =>
        datePriority(right) - datePriority(left) ||
        (right.summary.updatedAt ?? "").localeCompare(
          left.summary.updatedAt ?? "",
        ) ||
        left.grantId.localeCompare(right.grantId),
    );

  const groups = [
    "schedule",
    "habits",
    "goals",
    "growth",
  ].map((module) =>
    eligible.filter(
      (item) => item.resource.module === module,
    ),
  );

  const ordered: SharedResourceListItem[] = [];
  const longest = Math.max(
    0,
    ...groups.map((group) => group.length),
  );

  for (let index = 0; index < longest; index++) {
    for (const group of groups) {
      const item = group[index];

      if (item) ordered.push(item);
    }
  }

  return ordered;
}

export function matchesOverviewResource(
  expected: SharedResourceListItem,
  actual: SharedResourceViewResponse,
): boolean {
  return (
    expected.grantId === actual.grantId &&
    expected.connectionId === actual.connectionId &&
    expected.grantRevision === actual.grantRevision &&
    expected.resource.module === actual.resource.module &&
    expected.resource.resourceType === actual.resource.resourceType &&
    expected.resource.resourceId === actual.resource.resourceId &&
    expected.resource.ownerUserId === actual.resource.ownerUserId &&
    actual.permissions.canView &&
    !actual.summary.archived
  );
}

export async function loadOverviewInsights(
  userId: string,
  resources: readonly SharedResourceListItem[],
  signal: AbortSignal,
  todayKey: string | null = null,
): Promise<OverviewInsights> {
  const options = {
    expectedUserId: userId,
    signal,
  };

  const eligible = selectOverviewResources(resources, todayKey);

  const selected = eligible.slice(
    0,
    OVERVIEW_DETAIL_LIMIT,
  );

  const outgoingRequest = collectOverviewPages(
    (cursor) =>
      executeRelationshipRequest(
        {
          operation: "sharing.list",
          input: {
            status: "active",
            limit: 25,
            ...(cursor ? { afterId: cursor } : {}),
          },
        },
        options,
      ),
    (grant) => grant.id,
    signal,
  ).then(
    (grants) =>
      grants.filter(
        (grant) =>
          grant.ownerUserId === userId &&
          grant.status === "active",
      ),
    () => null,
  );

  const [results, outgoing] = await Promise.all([
    mapOverviewConcurrent(
      selected,
      OVERVIEW_DETAIL_CONCURRENCY,
      async (item) => {
        const detail = await executeRelationshipRequest(
          {
            operation: "sharedResource.get",
            input: {
              grantId: item.grantId,
            },
          },
          options,
        );

        if (!matchesOverviewResource(item, detail)) {
          throw new Error(
            "Shared resource changed during overview retrieval.",
          );
        }

        return detail;
      },
      signal,
    ),
    outgoingRequest,
  ]);

  signal.throwIfAborted();

  const details = results.flatMap((result) =>
    result.status === "fulfilled"
      ? [result.value]
      : [],
  );

  return {
    details,
    outgoing,
    failedCount: selected.length - details.length,
    omittedCount: eligible.length - selected.length,
  };
}

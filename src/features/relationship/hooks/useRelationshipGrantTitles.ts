"use client";

import { useEffect, useState } from "react";

import { executeRelationshipRequest } from "../client/relationshipService";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import type {
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

export function relationshipResourceKey(
  reference: RelationshipResourceSummary["reference"],
): string {
  return JSON.stringify([
    reference.ownerUserId,
    reference.module,
    reference.resourceType,
    reference.resourceId,
  ]);
}

interface TitleState {
  key: string;
  titles: Record<string, string>;
  incomplete: boolean;
}

const MAX_DISCOVERY_PAGES = 10;

export function useRelationshipGrantTitles(
  userId: string,
  revision: number,
  grants: readonly RelationshipSharingGrant[],
) {
  const referencesKey = JSON.stringify(
    grants
      .map((grant) => relationshipResourceKey(grant.resource))
      .sort(),
  );

  const key = JSON.stringify([
    userId,
    revision,
    referencesKey,
  ]);

  const [state, setState] =
    useState<TitleState | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function resolveTitles() {
      const titles: Record<string, string> = {};
      let incomplete = false;

      const references = (
        JSON.parse(referencesKey) as string[]
      ).map(
        (reference) =>
          JSON.parse(reference) as [
            string,
            RelationshipResourceSummary["reference"]["module"],
            string,
            string,
          ],
      );

      const groups = new Map<
        string,
        {
          resourceModule:
            RelationshipResourceSummary["reference"]["module"];
          resourceType: string;
          pending: Set<string>;
        }
      >();

      for (const [
        ownerUserId,
        resourceModule,
        resourceType,
        resourceId,
      ] of references) {
        if (ownerUserId !== userId) continue;

        const groupKey = JSON.stringify([
          resourceModule,
          resourceType,
        ]);

        let group = groups.get(groupKey);

        if (!group) {
          group = {
            resourceModule,
            resourceType,
            pending: new Set(),
          };

          groups.set(groupKey, group);
        }

        group.pending.add(resourceId);
      }

      for (const group of groups.values()) {
        if (controller.signal.aborted) return;

        try {
          let cursor: string | undefined;
          const visited = new Set<string>();

          for (
            let pageNumber = 0;
            pageNumber < MAX_DISCOVERY_PAGES;
            pageNumber += 1
          ) {
            if (
              controller.signal.aborted ||
              group.pending.size === 0
            ) {
              break;
            }

            const page = await executeRelationshipRequest(
              {
                operation: "resource.listOwned",
                input: {
                  module: group.resourceModule,
                  resourceType: group.resourceType,
                  limit: 100,
                  ...(cursor ? { afterId: cursor } : {}),
                },
              },
              {
                expectedUserId: userId,
                signal: controller.signal,
              },
            );

            if (controller.signal.aborted) return;

            for (const resource of page.items) {
              if (
                resource.reference.ownerUserId !== userId ||
                resource.reference.module !== group.resourceModule ||
                resource.reference.resourceType !== group.resourceType
              ) {
                continue;
              }

              if (
                group.pending.has(
                  resource.reference.resourceId,
                )
              ) {
                titles[
                  relationshipResourceKey(resource.reference)
                ] = resource.title;

                group.pending.delete(
                  resource.reference.resourceId,
                );
              }
            }

            cursor = page.nextCursor ?? undefined;

            if (!cursor) break;

            if (visited.has(cursor)) {
              incomplete = true;
              break;
            }

            visited.add(cursor);
          }

          if (group.pending.size > 0) {
            incomplete = true;
          }
        } catch {
          if (controller.signal.aborted) return;
          incomplete = true;
        }
      }

      if (!controller.signal.aborted) {
        setState({
          key,
          titles,
          incomplete,
        });
      }
    }

    void resolveTitles();

    return () => controller.abort();
  }, [userId, referencesKey, key]);

  const current = state?.key === key ? state : null;

  return {
    titles: current?.titles ?? {},
    loading: grants.length > 0 && current === null,
    incomplete: current?.incomplete ?? false,
  };
}

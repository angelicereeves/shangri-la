"use client";

import { useCallback } from "react";
import type { Goal, GoalAssociations } from "@/types/goals";
import {
  getGoalOrganizationEntity,
  type GoalOrganizationKind,
} from "@/services/goalOrganizationService";
import { useGoalQuery } from "../hooks/useGoalQuery";
import { getOrganizationEntityTitle } from "./goalOrganizationPresentation";

function getAssociationGroups(associations: GoalAssociations) {
  return [
    { label: "Category", kind: "goalCategories", ids: associations.categoryId ? [associations.categoryId] : [] },
    { label: "Visions", kind: "goalVisions", ids: associations.visionIds },
    { label: "Values", kind: "goalValues", ids: associations.valueIds },
    { label: "Aspirations", kind: "goalAspirations", ids: associations.aspirationIds },
  ] satisfies { label: string; kind: GoalOrganizationKind; ids: string[] }[];
}

export default function GoalAssociationSummary({ goal }: { goal: Goal }) {
  // Association links are the query input. A title or progress update leaves them unchanged.
  const key = JSON.stringify([goal.userId, goal.associations] as const);
  const loader = useCallback(async (signal: AbortSignal) => {
    const [uid, associations]: [string, GoalAssociations] = JSON.parse(key);
    const groups = getAssociationGroups(associations).filter(({ ids }) => ids.length > 0);

    return Promise.all(groups.map(async ({ label, kind, ids }) => ({
      label,
      entries: await Promise.all(ids.map(async (id) => {
        const entity = await getGoalOrganizationEntity(uid, kind, id, { signal });
        return {
          id,
          title: entity ? getOrganizationEntityTitle(entity) : "Unavailable",
          archived: entity?.archivedAt !== undefined,
        };
      })),
    })));
  }, [key]);
  const hasAssociations = getAssociationGroups(goal.associations).some(({ ids }) => ids.length > 0);
  const query = useGoalQuery(hasAssociations ? key : null, loader);

  if (!hasAssociations) return null;

  return (
    <section className="mt-4 border-t border-primary/10 pt-4">
      <h3 className="text-sm font-medium">Associations</h3>

      {query.loading && <p role="status" className="mt-2 text-sm text-muted">Loading associations…</p>}

      {query.error && (
        <div className="mt-2 text-sm">
          <p role="alert" className="text-danger">Unable to load associations.</p>
          <button type="button" className="mt-1 text-primary" onClick={query.refresh}>
            Try again
          </button>
        </div>
      )}

      <dl className="mt-2 space-y-3 text-sm">
        {query.data?.map(({ label, entries }) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            {entries.map(({ id, title, archived }) => (
              <dd key={id} className="break-words">
                {title}{archived && " (Archived)"}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </section>
  );
}

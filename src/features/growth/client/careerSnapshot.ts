import type {
  GrowthCareerPlanningEntity,
  GrowthCareerHistory,
  GrowthCareerHistoryRevision,
  GrowthCareerHistoryStatus,
} from "@/types/growth/career";
import type { GrowthArchiveFilter } from "@/types/growth/queries";
import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
  growthCareerHistorySnapshotShape,
} from "@/lib/validation/growth/career";
import { getGrowthCareerDateBounds } from "@/lib/validation/growth/careerDates";
import { GrowthDomainError } from "../shared/mutationError";
import {
  compareGrowthReadText,
  parseGrowthReadDocuments,
  type GrowthReadDocument,
} from "./readDocuments";

type Documents = readonly GrowthReadDocument[];
export type GrowthCareerHistoryFilter = "all" | GrowthCareerHistoryStatus;

export interface GrowthCareerReadDocuments {
  readonly directions: Documents;
  readonly roles: Documents;
  readonly history: Documents;
}

export function assertGrowthCareerFilters(
  archive: GrowthArchiveFilter = "all",
  status: GrowthCareerHistoryFilter = "all",
) {
  if (
    !["all", "active", "archived"].includes(archive) ||
    !["all", "recorded", "voided"].includes(status)
  ) {
    throw new GrowthDomainError("VALIDATION_FAILED", "Invalid Career filter.");
  }
}

function planningEntities<T extends GrowthCareerPlanningEntity>(
  entities: T[],
  archive: GrowthArchiveFilter,
) {
  return entities
    .filter(entity => archive === "all" ||
      (entity.archivedAt === undefined) === (archive === "active"))
    .sort((a, b) =>
      Number(b.favorite) - Number(a.favorite) ||
      compareGrowthReadText(a.normalizedTitle, b.normalizedTitle) ||
      compareGrowthReadText(a.id, b.id),
    );
}

export function buildGrowthCareerDirectionsSnapshot(
  userId: string, documents: Documents, archive: GrowthArchiveFilter = "all",
) {
  assertGrowthCareerFilters(archive);
  return planningEntities(
    parseGrowthReadDocuments(userId, documents, growthCareerDirectionSchema),
    archive,
  );
}

export function buildGrowthCareerRolesSnapshot(
  userId: string, documents: Documents, archive: GrowthArchiveFilter = "all",
) {
  assertGrowthCareerFilters(archive);
  return planningEntities(
    parseGrowthReadDocuments(userId, documents, growthCareerRoleSchema),
    archive,
  );
}

function startDate(history: GrowthCareerHistory) {
  return history.startDate ? getGrowthCareerDateBounds(history.startDate).earliest : "";
}

export function buildGrowthCareerHistorySnapshot(
  userId: string, documents: Documents, status: GrowthCareerHistoryFilter = "all",
) {
  assertGrowthCareerFilters("all", status);
  return parseGrowthReadDocuments(userId, documents, growthCareerHistorySchema)
    .filter(record => status === "all" || record.status === status)
    .sort((a, b) =>
      Number(b.isCurrent) - Number(a.isCurrent) ||
      compareGrowthReadText(startDate(b), startDate(a)) ||
      compareGrowthReadText(b.createdAt, a.createdAt) ||
      compareGrowthReadText(a.id, b.id),
    );
}

export function buildGrowthCareerSnapshot(
  userId: string,
  documents: GrowthCareerReadDocuments,
  archive: GrowthArchiveFilter = "all",
  status: GrowthCareerHistoryFilter = "all",
) {
  return {
    directions: buildGrowthCareerDirectionsSnapshot(userId, documents.directions, archive),
    roles: buildGrowthCareerRolesSnapshot(userId, documents.roles, archive),
    history: buildGrowthCareerHistorySnapshot(userId, documents.history, status),
  } as const;
}

export type GrowthCareerSnapshot = ReturnType<typeof buildGrowthCareerSnapshot>;

function invalidRevision(): never {
  throw new GrowthDomainError("INTEGRITY_ERROR", "Invalid Career history revision chain.");
}

// Both inputs have passed the same strict Zod shape, including nested fields.
function snapshotContent(record: GrowthCareerHistoryRevision["snapshot"]) {
  return JSON.stringify(Object.keys(growthCareerHistorySnapshotShape)
    .filter(key => key !== "status")
    .map(key => record[key as keyof typeof record]));
}

export function buildGrowthCareerHistoryRevisionSnapshot(
  userId: string, historyId: string, documents: Documents,
): GrowthCareerHistoryRevision[] {
  const ids = new Set<string>();
  const revisions = documents.map(document => {
    const parsed = growthCareerHistoryRevisionSchema.safeParse(document.data);
    if (!parsed.success) return invalidRevision();
    const revision = parsed.data;
    if (revision.id !== document.id || revision.userId !== userId ||
        revision.entityId !== historyId || ids.has(document.id)) {
      return invalidRevision();
    }
    ids.add(document.id);
    return revision;
  }).sort((a, b) => a.revisionNumber - b.revisionNumber);

  revisions.forEach((revision, index) => {
    if (revision.revisionNumber !== index + 1) invalidRevision();
    if (index === 0) {
      if (revision.action !== "created") invalidRevision();
      return;
    }
    const previous = revisions[index - 1];
    if (
      revision.action === "created" ||
      revision.previousRevisionId !== previous.id ||
      revision.recordedAt < previous.recordedAt ||
      (previous.snapshot.status === "voided") !== (revision.action === "restored") ||
      (revision.action === "corrected") !==
        (snapshotContent(previous.snapshot) !== snapshotContent(revision.snapshot))
    ) invalidRevision();
  });
  return revisions.reverse();
}

export function assertGrowthCareerHistoryRevisionConsistency(
  history: GrowthCareerHistory,
  revisions: readonly GrowthCareerHistoryRevision[],
) {
  const latest = revisions[0];
  if (!latest || latest.id !== history.currentRevisionId ||
      latest.entityId !== history.id || latest.userId !== history.userId ||
      latest.revisionNumber !== history.revisionNumber ||
      revisions.length !== history.revisionNumber ||
      latest.recordedAt !== history.updatedAt ||
      revisions[revisions.length - 1].recordedAt !== history.createdAt ||
      latest.snapshot.status !== history.status ||
      snapshotContent(latest.snapshot) !== snapshotContent(history)) {
    invalidRevision();
  }
}

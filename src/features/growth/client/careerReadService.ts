import {
  getDocFromServer, getDocsFromServer, query, where, type Query,
} from "firebase/firestore";
import { COLLECTIONS } from "@/config/database";
import type { GrowthOwnerReadableCollection } from "@/config/growthPersistence";
import { growthCollection, growthDocument } from "@/lib/firebase/growthReferences";
import { growthUserIdSchema, growthEntityIdSchema } from "@/lib/validation/growth/primitives";
import { throwIfRequestCancelled, type RequestCancellationOptions } from "@/lib/utils/requestCancellation";
import type { GrowthArchiveFilter } from "@/types/growth/queries";
import { GrowthDomainError } from "../shared/mutationError";
import type { GrowthReadDocument } from "./readDocuments";
import {
  assertGrowthCareerFilters,
  assertGrowthCareerHistoryRevisionConsistency,
  buildGrowthCareerDirectionsSnapshot,
  buildGrowthCareerRolesSnapshot,
  buildGrowthCareerHistorySnapshot,
  buildGrowthCareerHistoryRevisionSnapshot,
  type GrowthCareerHistoryFilter,
  type GrowthCareerSnapshot,
} from "./careerSnapshot";

export interface GrowthCareerReadOptions extends RequestCancellationOptions {
  readonly archive?: GrowthArchiveFilter;
  readonly status?: GrowthCareerHistoryFilter;
}

function validate(userId: string, options: RequestCancellationOptions, ...ids: string[]) {
  throwIfRequestCancelled(options.signal);
  if (!growthUserIdSchema.safeParse(userId).success ||
      ids.some(id => !growthEntityIdSchema.safeParse(id).success)) {
    throw new GrowthDomainError("VALIDATION_FAILED", "Invalid Career identifier.");
  }
}

async function readDocuments(reference: Query, options: RequestCancellationOptions) {
  const snapshot = await getDocsFromServer(reference);
  throwIfRequestCancelled(options.signal);
  return snapshot.docs.map(doc => ({ id: doc.id, data: doc.data() }));
}

async function readOne<T>(
  userId: string,
  id: string,
  collection: GrowthOwnerReadableCollection,
  build: (userId: string, documents: readonly GrowthReadDocument[]) => T[],
  options: RequestCancellationOptions,
): Promise<T | null> {
  validate(userId, options, id);
  const snapshot = await getDocFromServer(growthDocument(userId, collection, id));
  throwIfRequestCancelled(options.signal);
  if (!snapshot.exists()) return null;
  if (snapshot.id !== id) {
    throw new GrowthDomainError("INTEGRITY_ERROR", "Unexpected Career document identity.");
  }
  const [entity] = build(userId, [{ id, data: snapshot.data() }]);
  throwIfRequestCancelled(options.signal);
  return entity;
}

export async function readGrowthCareerDirections(
  userId: string,
  options: Omit<GrowthCareerReadOptions, "status"> = {},
) {
  validate(userId, options);
  assertGrowthCareerFilters(options.archive);
  const documents = await readDocuments(
    growthCollection(userId, COLLECTIONS.GROWTH_CAREER_DIRECTIONS), options,
  );
  const result = buildGrowthCareerDirectionsSnapshot(userId, documents, options.archive);
  throwIfRequestCancelled(options.signal);
  return result;
}

export function readGrowthCareerDirection(
  userId: string, id: string, options: RequestCancellationOptions = {},
) {
  return readOne(userId, id, COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
    buildGrowthCareerDirectionsSnapshot, options);
}

export async function readGrowthCareerRoles(
  userId: string,
  options: Omit<GrowthCareerReadOptions, "status"> = {},
) {
  validate(userId, options);
  assertGrowthCareerFilters(options.archive);
  const documents = await readDocuments(
    growthCollection(userId, COLLECTIONS.GROWTH_CAREER_ROLES), options,
  );
  const result = buildGrowthCareerRolesSnapshot(userId, documents, options.archive);
  throwIfRequestCancelled(options.signal);
  return result;
}

export function readGrowthCareerRole(
  userId: string, id: string, options: RequestCancellationOptions = {},
) {
  return readOne(userId, id, COLLECTIONS.GROWTH_CAREER_ROLES,
    buildGrowthCareerRolesSnapshot, options);
}

export async function readGrowthCareerHistory(
  userId: string,
  options: Omit<GrowthCareerReadOptions, "archive"> = {},
) {
  validate(userId, options);
  assertGrowthCareerFilters("all", options.status);
  const documents = await readDocuments(
    growthCollection(userId, COLLECTIONS.GROWTH_CAREER_HISTORY), options,
  );
  const result = buildGrowthCareerHistorySnapshot(userId, documents, options.status);
  throwIfRequestCancelled(options.signal);
  return result;
}

export function readGrowthCareerHistoryRecord(
  userId: string, id: string, options: RequestCancellationOptions = {},
) {
  return readOne(userId, id, COLLECTIONS.GROWTH_CAREER_HISTORY,
    buildGrowthCareerHistorySnapshot, options);
}

// Independent owner-scoped server reads. Cancel on account changes.
export async function readGrowthCareer(
  userId: string, options: GrowthCareerReadOptions = {},
): Promise<GrowthCareerSnapshot> {
  validate(userId, options);
  assertGrowthCareerFilters(options.archive, options.status);
  const [directions, roles, history] = await Promise.all([
    readGrowthCareerDirections(userId, options),
    readGrowthCareerRoles(userId, options),
    readGrowthCareerHistory(userId, options),
  ]);
  throwIfRequestCancelled(options.signal);
  return { directions, roles, history };
}

export async function readGrowthCareerHistoryRevisions(
  userId: string, id: string, options: RequestCancellationOptions = {},
) {
  validate(userId, options, id);
  const documents = await readDocuments(query(
    growthCollection(userId, COLLECTIONS.GROWTH_RECORD_REVISIONS),
    where("entityType", "==", "career-history"),
    where("entityId", "==", id),
  ), options);
  const revisions = buildGrowthCareerHistoryRevisionSnapshot(userId, id, documents);
  throwIfRequestCancelled(options.signal);
  return revisions;
}

export async function readGrowthCareerHistoryDetail(
  userId: string, id: string, options: RequestCancellationOptions = {},
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await readGrowthCareerHistoryRecord(userId, id, options);
    throwIfRequestCancelled(options.signal);
    if (!before) return null;
    const revisions = await readGrowthCareerHistoryRevisions(userId, id, options);
    const history = await readGrowthCareerHistoryRecord(userId, id, options);
    throwIfRequestCancelled(options.signal);
    if (!history) {
      throw new GrowthDomainError("INTEGRITY_ERROR", "Career history disappeared.");
    }
    if (before.version !== history.version ||
        before.currentRevisionId !== history.currentRevisionId ||
        before.revisionNumber !== history.revisionNumber ||
        before.updatedAt !== history.updatedAt) continue;

    assertGrowthCareerHistoryRevisionConsistency(history, revisions);
    return { history, revisions };
  }
  throw new GrowthDomainError("TEMPORARILY_UNAVAILABLE", "Career history changed during retrieval.");
}

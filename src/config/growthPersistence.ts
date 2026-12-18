import { COLLECTIONS } from "@/config/database";

/* =========================================================
   Growth collection access policies
========================================================= */

export type GrowthCollectionAccess =
  | "owner-read"
  | "singleton-read"
  | "server-only";

export const GROWTH_COLLECTION_ACCESS = Object.freeze({
  [COLLECTIONS.GROWTH_METADATA]: "singleton-read",
  [COLLECTIONS.GROWTH_DOMAINS]: "owner-read",
  [COLLECTIONS.GROWTH_CATEGORIES]: "owner-read",
  [COLLECTIONS.GROWTH_TAGS]: "owner-read",
  [COLLECTIONS.GROWTH_UNIQUE_KEYS]: "server-only",
  [COLLECTIONS.GROWTH_OPERATION_RECEIPTS]: "server-only",

  [COLLECTIONS.GROWTH_SKILLS]: "owner-read",
  [COLLECTIONS.GROWTH_SKILL_ASSESSMENTS]: "owner-read",

  [COLLECTIONS.GROWTH_LEARNING_ITEMS]: "owner-read",
  [COLLECTIONS.GROWTH_LEARNING_UNITS]: "owner-read",
  [COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS]: "owner-read",

  [COLLECTIONS.GROWTH_PRACTICE_SESSIONS]: "owner-read",
  [COLLECTIONS.GROWTH_PRACTICE_TIMERS]: "singleton-read",

  [COLLECTIONS.GROWTH_PATHS]: "owner-read",
  [COLLECTIONS.GROWTH_PATH_STEPS]: "owner-read",
  [COLLECTIONS.GROWTH_PATH_EVENTS]: "owner-read",

  [COLLECTIONS.GROWTH_INTERESTS]: "owner-read",
  [COLLECTIONS.GROWTH_DEVELOPMENT_AREAS]: "owner-read",

  [COLLECTIONS.GROWTH_CAREER_DIRECTIONS]: "owner-read",
  [COLLECTIONS.GROWTH_CAREER_ROLES]: "owner-read",
  [COLLECTIONS.GROWTH_CAREER_HISTORY]: "owner-read",

  [COLLECTIONS.GROWTH_COMPANIES]: "owner-read",
  [COLLECTIONS.GROWTH_JOB_APPLICATIONS]: "owner-read",
  [COLLECTIONS.GROWTH_APPLICATION_EVENTS]: "owner-read",
  [COLLECTIONS.GROWTH_INTERVIEWS]: "owner-read",
  [COLLECTIONS.GROWTH_APPLICATION_TASKS]: "owner-read",
  [COLLECTIONS.GROWTH_OFFERS]: "owner-read",

  [COLLECTIONS.GROWTH_ACHIEVEMENTS]: "owner-read",
  [COLLECTIONS.GROWTH_CREDENTIALS]: "owner-read",
  [COLLECTIONS.GROWTH_CREDENTIAL_EVENTS]: "owner-read",
  [COLLECTIONS.GROWTH_PROJECTS]: "owner-read",

  [COLLECTIONS.GROWTH_RECORD_REVISIONS]: "owner-read",
  [COLLECTIONS.GROWTH_RESOURCES]: "owner-read",
} as const satisfies Record<string, GrowthCollectionAccess>);

/* =========================================================
   Collection types
========================================================= */

export type GrowthCollectionName =
  keyof typeof GROWTH_COLLECTION_ACCESS;

export type GrowthCollectionByAccess<
  Access extends GrowthCollectionAccess,
> = {
  [Collection in GrowthCollectionName]:
    (typeof GROWTH_COLLECTION_ACCESS)[Collection] extends Access
      ? Collection
      : never;
}[GrowthCollectionName];

export type GrowthOwnerReadableCollection =
  GrowthCollectionByAccess<"owner-read">;

export type GrowthSingletonCollection =
  GrowthCollectionByAccess<"singleton-read">;

export type GrowthServerOnlyCollection =
  GrowthCollectionByAccess<"server-only">;

export const GROWTH_COLLECTION_NAMES = Object.freeze(
  Object.keys(
    GROWTH_COLLECTION_ACCESS,
  ) as GrowthCollectionName[],
);

/* =========================================================
   Explicit singleton read permissions

   Unlisted metadata documents remain server-only.
========================================================= */

export const GROWTH_READABLE_SINGLETONS = Object.freeze({
  [COLLECTIONS.GROWTH_METADATA]: Object.freeze([
    "configuration",
  ] as const),

  [COLLECTIONS.GROWTH_PRACTICE_TIMERS]: Object.freeze([
    "current",
  ] as const),
} satisfies Record<
  GrowthSingletonCollection,
  readonly string[]
>);

/* =========================================================
   Runtime collection validation
========================================================= */

export function isGrowthCollectionName(
  value: unknown,
): value is GrowthCollectionName {
  return (
    typeof value === "string" &&
    Object.hasOwn(GROWTH_COLLECTION_ACCESS, value)
  );
}

export function isGrowthOwnerReadableCollection(
  value: unknown,
): value is GrowthOwnerReadableCollection {
  return (
    isGrowthCollectionName(value) &&
    GROWTH_COLLECTION_ACCESS[value] === "owner-read"
  );
}

export function isGrowthSingletonCollection(
  value: unknown,
): value is GrowthSingletonCollection {
  return (
    isGrowthCollectionName(value) &&
    GROWTH_COLLECTION_ACCESS[value] === "singleton-read"
  );
}

export function isGrowthServerOnlyCollection(
  value: unknown,
): value is GrowthServerOnlyCollection {
  return (
    isGrowthCollectionName(value) &&
    GROWTH_COLLECTION_ACCESS[value] === "server-only"
  );
}

export function canReadGrowthDocument(
  collection: unknown,
  documentId: unknown,
): boolean {
  if (
    typeof documentId !== "string" ||
    documentId.length === 0
  ) {
    return false;
  }

  if (isGrowthOwnerReadableCollection(collection)) {
    return true;
  }

  if (isGrowthSingletonCollection(collection)) {
    const allowed: readonly string[] =
      GROWTH_READABLE_SINGLETONS[collection];

    return allowed.includes(documentId);
  }

  return false;
}

export function canListGrowthCollection(
  collection: unknown,
): boolean {
  return isGrowthOwnerReadableCollection(collection);
}

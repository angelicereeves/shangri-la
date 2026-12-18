import type {
  GrowthPracticeSession,
  GrowthPracticeSessionSnapshot,
  GrowthPracticeSessionRevision,
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  growthPracticeSessionSchema,
  growthPracticeSessionRevisionSchema,
  growthPracticeTimerSchema,
} from "@/lib/validation/growth/practice";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  parseGrowthReadDocuments,
  compareGrowthReadText,
} from "./readDocuments";

import type {
  GrowthReadDocument,
} from "./readDocuments";

/* =========================================================
   Snapshot integrity
========================================================= */

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Session status filtering
========================================================= */

export type GrowthPracticeSessionFilter =
  | "all"
  | "recorded"
  | "voided";

export function assertGrowthPracticeSessionFilter(
  filter: GrowthPracticeSessionFilter,
): void {
  if (
    filter !== "all" &&
    filter !== "recorded" &&
    filter !== "voided"
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid practice session filter.",
    );
  }
}

/* =========================================================
   Current session snapshots
========================================================= */

export function buildGrowthPracticeSessionsSnapshot(
  userId: string,
  documents: readonly GrowthReadDocument[],
  filter: GrowthPracticeSessionFilter = "all",
): GrowthPracticeSession[] {
  assertGrowthPracticeSessionFilter(filter);

  const sessions = parseGrowthReadDocuments(
    userId,
    documents,
    growthPracticeSessionSchema,
  );

  return sessions
    .filter((session) =>
      filter === "all" ||
      session.status === filter,
    )
    .sort((first, second) =>
      compareGrowthReadText(
        second.startedAt,
        first.startedAt,
      ) ||
      compareGrowthReadText(
        second.endedAt,
        first.endedAt,
      ) ||
      compareGrowthReadText(
        second.createdAt,
        first.createdAt,
      ) ||
      compareGrowthReadText(
        second.id,
        first.id,
      ),
    );
}

/* =========================================================
   Browser-safe snapshot comparison
========================================================= */

function identifiersEqual(
  first: readonly string[],
  second: readonly string[],
): boolean {
  return (
    first.length === second.length &&
    first.every(
      (identifier, index) =>
        identifier === second[index],
    )
  );
}

function organizationsEqual(
  first: GrowthPracticeSessionSnapshot["organization"],
  second: GrowthPracticeSessionSnapshot["organization"],
): boolean {
  if (first === undefined || second === undefined) {
    return first === second;
  }

  return (
    first.kind === second.kind &&
    first.id === second.id
  );
}

function sessionSnapshotsEqual(
  first: GrowthPracticeSessionSnapshot,
  second: GrowthPracticeSessionSnapshot,
  compareStatus = true,
): boolean {
  return (
    first.title === second.title &&
    identifiersEqual(
      first.tagIds,
      second.tagIds,
    ) &&
    identifiersEqual(
      first.skillIds,
      second.skillIds,
    ) &&
    organizationsEqual(
      first.organization,
      second.organization,
    ) &&
    first.learningItemId === second.learningItemId &&
    first.notes === second.notes &&
    first.reflection === second.reflection &&
    first.source === second.source &&
    first.timerId === second.timerId &&
    first.startedAt === second.startedAt &&
    first.endedAt === second.endedAt &&
    first.durationMs === second.durationMs &&
    (
      !compareStatus ||
      first.status === second.status
    )
  );
}

/* =========================================================
   Immutable revision transition validation
========================================================= */

function assertRevisionTransition(
  previous: GrowthPracticeSessionRevision,
  current: GrowthPracticeSessionRevision,
): void {
  if (
    current.action === "created" ||
    current.previousRevisionId !== previous.id ||
    current.recordedAt < previous.recordedAt
  ) {
    return integrityError(
      "Invalid practice session revision chain.",
    );
  }

  if (
    current.snapshot.source !==
      previous.snapshot.source ||
    current.snapshot.timerId !==
      previous.snapshot.timerId
  ) {
    return integrityError(
      "Practice recording provenance has changed.",
    );
  }

  if (
    previous.snapshot.status === "voided"
      ? current.action !== "restored"
      : current.action === "restored"
  ) {
    return integrityError(
      "Invalid practice session revision transition.",
    );
  }

  if (
    current.action === "voided" ||
    current.action === "restored"
  ) {
    if (
      !sessionSnapshotsEqual(
        previous.snapshot,
        current.snapshot,
        false,
      )
    ) {
      return integrityError(
        "Practice lifecycle revision changed session fields.",
      );
    }
  }

  if (
    current.action === "corrected" &&
    sessionSnapshotsEqual(
      previous.snapshot,
      current.snapshot,
    )
  ) {
    return integrityError(
      "Practice correction contains no changes.",
    );
  }
}

/* =========================================================
   Immutable session revision snapshots
========================================================= */

export function buildGrowthPracticeSessionRevisionSnapshot(
  userId: string,
  sessionId: string,
  documents: readonly GrowthReadDocument[],
): GrowthPracticeSessionRevision[] {
  const identifiers = new Set<string>();

  const revisions = documents.map((document) => {
    const parsed =
      growthPracticeSessionRevisionSchema.safeParse(
        document.data,
      );

    if (!parsed.success) {
      return integrityError(
        "Invalid stored practice session revision.",
      );
    }

    const revision = parsed.data;

    if (
      revision.id !== document.id ||
      revision.userId !== userId ||
      revision.entityId !== sessionId ||
      identifiers.has(revision.id)
    ) {
      return integrityError(
        "Invalid practice session revision identity.",
      );
    }

    identifiers.add(revision.id);

    return revision;
  });

  revisions.sort(
    (first, second) =>
      first.revisionNumber - second.revisionNumber,
  );

  for (
    let index = 0;
    index < revisions.length;
    index++
  ) {
    const current = revisions[index];

    if (current.revisionNumber !== index + 1) {
      return integrityError(
        "Practice session revision sequence is incomplete.",
      );
    }

    if (index === 0) {
      if (current.action !== "created") {
        return integrityError(
          "Invalid initial practice session revision.",
        );
      }

      continue;
    }

    assertRevisionTransition(
      revisions[index - 1],
      current,
    );
  }

  return revisions.reverse();
}

/* =========================================================
   Current session and revision consistency
========================================================= */

export function assertGrowthPracticeSessionRevisionConsistency(
  session: GrowthPracticeSession,
  revisions: readonly GrowthPracticeSessionRevision[],
): void {
  // Revision snapshots are returned newest first.
  const latest = revisions[0];

  if (
    !latest ||
    latest.id !== session.currentRevisionId ||
    latest.revisionNumber !== session.revisionNumber ||
    latest.recordedAt !== session.updatedAt ||
    revisions.length !== session.revisionNumber
  ) {
    return integrityError(
      "Practice session revision pointer is inconsistent.",
    );
  }

  const identifiers = new Set<string>();

  for (
    let index = 0;
    index < revisions.length;
    index++
  ) {
    const revision = revisions[index];
    const predecessor = revisions[index + 1];

    if (
      revision.userId !== session.userId ||
      revision.entityId !== session.id ||
      revision.entityType !== "practice-session" ||
      revision.revisionNumber !==
        session.revisionNumber - index ||
      revision.recordedAt < session.createdAt ||
      revision.recordedAt > session.updatedAt ||
      identifiers.has(revision.id)
    ) {
      return integrityError(
        "Invalid practice session revision metadata.",
      );
    }

    identifiers.add(revision.id);

    if (predecessor !== undefined) {
      assertRevisionTransition(
        predecessor,
        revision,
      );
    } else if (
      revision.action !== "created" ||
      revision.recordedAt !== session.createdAt
    ) {
      return integrityError(
        "Invalid practice session creation revision.",
      );
    }
  }

  if (
    !sessionSnapshotsEqual(
      latest.snapshot,
      session,
    )
  ) {
    return integrityError(
      "Practice session does not match its current revision.",
    );
  }
}

/* =========================================================
   Persistent singleton timer snapshot
========================================================= */

export function buildGrowthPracticeTimerSnapshot(
  userId: string,
  document: GrowthReadDocument | undefined,
): GrowthPracticeTimer | undefined {
  if (document === undefined) {
    return undefined;
  }

  if (document.id !== "current") {
    return integrityError(
      "Invalid current practice timer document identity.",
    );
  }

  const timers = parseGrowthReadDocuments(
    userId,
    [document],
    growthPracticeTimerSchema,
  );

  return timers[0];
}

import { z } from "zod";

import {
  growthEntityShape,
  growthOrganizationShape,
} from "./common";

import {
  growthEntityIdSchema,
  growthTitleSchema,
  growthNotesSchema,
  growthAssociationIdsSchema,
} from "./primitives";

import {
  growthRevisionMetadataShape,
  growthRevisionChainSchema,
  growthRevisionPointerSchema,
} from "./history";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  GROWTH_PRACTICE_SESSION_SOURCES,
} from "@/types/growth/practice";

import {
  GROWTH_RECORD_STATUSES,
  GROWTH_PRACTICE_TIMER_STATUSES,
} from "@/types/growth/lifecycle";

/* =========================================================
   Practice duration primitives
========================================================= */

export const growthPracticeDurationSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

export const growthPracticeAccumulatedDurationSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

/* =========================================================
   Shared practice activity fields
========================================================= */

export const growthPracticeActivityShape = {
  ...growthOrganizationShape,

  title: growthTitleSchema,

  skillIds: growthAssociationIdsSchema,

  learningItemId: growthEntityIdSchema.optional(),

  notes: growthNotesSchema.optional(),

  reflection: growthNotesSchema.optional(),
};

/* =========================================================
   Practice session snapshots
========================================================= */

export const growthPracticeSessionSnapshotShape = {
  ...growthPracticeActivityShape,

  source: z.enum(GROWTH_PRACTICE_SESSION_SOURCES),

  timerId: growthEntityIdSchema.optional(),

  startedAt: growthCanonicalTimestampSchema,

  endedAt: growthCanonicalTimestampSchema,

  durationMs: growthPracticeDurationSchema,

  status: z.enum(GROWTH_RECORD_STATUSES),
};

function hasValidSessionDuration(
  session: {
    startedAt: string;
    endedAt: string;
    durationMs: number;
  },
): boolean {
  const elapsed =
    Date.parse(session.endedAt) -
    Date.parse(session.startedAt);

  return (
    elapsed > 0 &&
    session.durationMs > 0 &&
    session.durationMs <= elapsed
  );
}

function hasValidSessionSource(
  session: {
    source: "manual" | "timer";
    timerId?: string;
  },
): boolean {
  return session.source === "timer"
    ? session.timerId !== undefined
    : session.timerId === undefined;
}

export const growthPracticeSessionSnapshotSchema = z
  .strictObject(growthPracticeSessionSnapshotShape)
  .refine(hasValidSessionDuration, {
    path: ["durationMs"],
    message: "Invalid practice session duration.",
  })
  .refine(hasValidSessionSource, {
    path: ["timerId"],
    message: "Practice source and timer identity disagree.",
  });

/* =========================================================
   Current practice session documents
========================================================= */

export const growthPracticeSessionSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthPracticeSessionSnapshotShape,
    ...growthRevisionPointerSchema.shape,
  })
  .refine(hasValidSessionDuration, {
    path: ["durationMs"],
    message: "Invalid practice session duration.",
  })
  .refine(hasValidSessionSource, {
    path: ["timerId"],
    message: "Practice source and timer identity disagree.",
  })
  .refine(
    (session) =>
      session.updatedAt >= session.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid entity timestamps.",
    },
  )
  .refine(
    (session) =>
      session.endedAt <= session.updatedAt,
    {
      path: ["endedAt"],
      message: "Practice cannot end in the future.",
    },
  );

/* =========================================================
   Immutable practice session revisions
========================================================= */

const revisionShape = {
  ...growthRevisionMetadataShape,

  entityType: z.literal("practice-session"),

  snapshot: growthPracticeSessionSnapshotSchema,
};

export const growthPracticeSessionRevisionSchema = z
  .union([
    z.strictObject({
      ...revisionShape,
      ...growthRevisionChainSchema.options[0].shape,
    }),

    z.strictObject({
      ...revisionShape,
      ...growthRevisionChainSchema.options[1].shape,
    }),
  ])
  .refine(
    (revision) =>
      revision.action === "created" ||
      revision.previousRevisionId !== revision.id,
    {
      path: ["previousRevisionId"],
      message: "A revision cannot reference itself.",
    },
  )
  .refine(
    (revision) =>
      revision.snapshot.endedAt <= revision.recordedAt,
    {
      path: ["snapshot", "endedAt"],
      message: "Practice cannot end in the future.",
    },
  )
  .refine(
    (revision) =>
      revision.action === "voided"
        ? revision.snapshot.status === "voided"
        : revision.snapshot.status === "recorded",
    {
      path: ["snapshot", "status"],
      message: "Revision action and session status disagree.",
    },
  );

/* =========================================================
   Persistent active timer
========================================================= */

export const growthPracticeTimerSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthPracticeActivityShape,

    id: z.literal("current"),

    timerId: growthEntityIdSchema,

    startedAt: growthCanonicalTimestampSchema,

    status: z.enum(GROWTH_PRACTICE_TIMER_STATUSES),

    accumulatedDurationMs:
      growthPracticeAccumulatedDurationSchema,

    runningSince:
      growthCanonicalTimestampSchema.optional(),
  })
  .refine(
    (timer) =>
      timer.updatedAt >= timer.createdAt &&
      timer.startedAt === timer.createdAt,
    {
      path: ["startedAt"],
      message: "Invalid timer timestamps.",
    },
  )
  .refine(
    (timer) =>
      timer.status === "running"
        ? (
            timer.runningSince !== undefined &&
            timer.runningSince >= timer.startedAt &&
            timer.runningSince <= timer.updatedAt
          )
        : timer.runningSince === undefined,
    {
      path: ["runningSince"],
      message: "Timer state and running timestamp disagree.",
    },
  )
  .refine(
    (timer) => {
      const boundary =
        timer.runningSince ?? timer.updatedAt;

      const elapsed =
        Date.parse(boundary) -
        Date.parse(timer.startedAt);

      return (
        elapsed >= 0 &&
        timer.accumulatedDurationMs <= elapsed
      );
    },
    {
      path: ["accumulatedDurationMs"],
      message: "Accumulated practice time exceeds elapsed time.",
    },
  );

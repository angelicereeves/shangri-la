import { z } from "zod";

import {
  growthHistoricalEventShape,
} from "./history";

import {
  growthOrderedShape,
} from "./common";

import {
  growthEntityIdSchema,
} from "./primitives";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  GROWTH_PATH_EVENT_TYPES,
} from "@/types/growth/paths";

import {
  growthPathProgressShape,
  hasValidGrowthPathProgress,
} from "./pathProgress";

import {
  growthPathStatusSchema,
  growthPathStepStatusSchema,
  growthPathDependencyIdsSchema,
  hasValidGrowthPathCompletion,
} from "./paths";

import {
  hasValidGrowthPathLifecycleEvent,
  hasValidGrowthPathStepEvent,
} from "./pathEventTransitions";

/* =========================================================
   Historical path progress snapshots
========================================================= */

export const growthPathProgressSnapshotSchema = z
  .strictObject({
    ...growthPathProgressShape,

    status: growthPathStatusSchema,

    startedAt:
      growthCanonicalTimestampSchema.optional(),

    completedAt:
      growthCanonicalTimestampSchema.optional(),

    archivedAt:
      growthCanonicalTimestampSchema.optional(),
  })
  .refine(hasValidGrowthPathProgress, {
    path: ["progressBasisPoints"],
    message: "Invalid historical path progress.",
  })
  .refine(
    (snapshot) =>
      snapshot.archivedAt === undefined ||
      (
        (
          snapshot.startedAt === undefined ||
          snapshot.archivedAt >= snapshot.startedAt
        ) &&
        (
          snapshot.completedAt === undefined ||
          snapshot.archivedAt >= snapshot.completedAt
        )
      ),
    {
      path: ["archivedAt"],
      message: "Historical path archival precedes start or completion.",
    },
  )
  .refine(hasValidGrowthPathCompletion, {
    path: ["status"],
    message: "Historical path completion is inconsistent.",
  })
  .refine(
    (snapshot) =>
      snapshot.status !== "planned" ||
      (
        snapshot.completedSteps === 0 &&
        snapshot.progressBasisPoints === 0 &&
        snapshot.startedAt === undefined
      ),
    {
      path: ["status"],
      message: "Planned paths cannot have started.",
    },
  )
  .refine(
    (snapshot) =>
      !["active", "paused", "completed"].includes(
        snapshot.status,
      ) ||
      snapshot.startedAt !== undefined,
    {
      path: ["startedAt"],
      message: "Started paths require a start timestamp.",
    },
  )
  .refine(
    (snapshot) =>
      snapshot.completedSteps === 0 ||
      snapshot.startedAt !== undefined,
    {
      path: ["startedAt"],
      message: "Historical progress requires a start timestamp.",
    },
  )
  .refine(
    (snapshot) =>
      snapshot.status === "completed"
        ? (
            snapshot.startedAt !== undefined &&
            snapshot.completedAt !== undefined &&
            snapshot.completedAt >= snapshot.startedAt
          )
        : snapshot.completedAt === undefined,
    {
      path: ["completedAt"],
      message: "Invalid historical path completion timestamp.",
    },
  );

/* =========================================================
   Historical path step snapshots
========================================================= */

export const growthPathStepSnapshotSchema = z
  .strictObject({
    ...growthOrderedShape,

    status: growthPathStepStatusSchema,

    dependencyIds: growthPathDependencyIdsSchema,

    completedAt:
      growthCanonicalTimestampSchema.optional(),

    archivedAt:
      growthCanonicalTimestampSchema.optional(),
  })
  .refine(
    (snapshot) =>
      (snapshot.status === "completed") ===
      (snapshot.completedAt !== undefined),
    {
      path: ["completedAt"],
      message: "Historical step completion is inconsistent.",
    },
  )
  .refine(
    (snapshot) =>
      snapshot.archivedAt === undefined ||
      snapshot.completedAt === undefined ||
      snapshot.archivedAt >= snapshot.completedAt,
    {
      path: ["archivedAt"],
      message: "Historical step archival precedes completion.",
    },
  );

/* =========================================================
   Shared historical event fields
========================================================= */

const growthPathEventBaseShape = {
  ...growthHistoricalEventShape,

  resulting: growthPathProgressSnapshotSchema,
};

const growthExistingPathEventShape = {
  ...growthPathEventBaseShape,

  previous: growthPathProgressSnapshotSchema,
};

const growthPathStepEventShape = {
  ...growthExistingPathEventShape,

  stepId: growthEntityIdSchema,

  resultingStep: growthPathStepSnapshotSchema,
};

/* =========================================================
   Path creation event
========================================================= */

const growthPathCreatedEventSchema = z
  .strictObject({
    ...growthPathEventBaseShape,

    type: z.literal("path-created"),

    sequence: z.literal(1),
  });

/* =========================================================
   Path lifecycle events
========================================================= */

const growthPathLifecycleEventSchema = z
  .strictObject({
    ...growthExistingPathEventShape,

    type: z.enum([
      "status-changed",
      "path-archived",
      "path-restored",
    ]),
  });

/* =========================================================
   Step creation events
========================================================= */

const growthPathStepCreatedEventSchema = z
  .strictObject({
    ...growthPathStepEventShape,

    type: z.literal("step-created"),
  });

/* =========================================================
   Step mutation events
========================================================= */

const growthPathStepChangedEventSchema = z
  .strictObject({
    ...growthPathStepEventShape,

    type: z.enum([
      "step-status-changed",
      "step-archived",
      "step-restored",
      "step-reordered",
      "step-dependencies-changed",
    ]),

    previousStep: growthPathStepSnapshotSchema,
  });

/* =========================================================
   Complete historical event schema
========================================================= */

export const growthPathEventTypeSchema = z.enum(
  GROWTH_PATH_EVENT_TYPES,
);

export const growthPathEventSchema = z
  .discriminatedUnion("type", [
    growthPathCreatedEventSchema,
    growthPathLifecycleEventSchema,
    growthPathStepCreatedEventSchema,
    growthPathStepChangedEventSchema,
  ])
  .superRefine((event, context) => {
    if (event.occurredAt > event.recordedAt) {
      context.addIssue({
        code: "custom",
        path: ["occurredAt"],
        message: "Path event cannot occur in the future.",
      });
    }

    if (
      event.type !== "path-created" &&
      event.sequence <= 1
    ) {
      context.addIssue({
        code: "custom",
        path: ["sequence"],
        message: "Subsequent path events require a sequence above one.",
      });
    }

    if (event.type === "path-created") {
      const snapshot = event.resulting;

      if (
        snapshot.status !== "planned" ||
        snapshot.totalSteps !== 0 ||
        snapshot.completedSteps !== 0 ||
        snapshot.progressBasisPoints !== 0 ||
        snapshot.archivedAt !== undefined
      ) {
        context.addIssue({
          code: "custom",
          path: ["resulting"],
          message: "Invalid initial path projection.",
        });
      }
    }

    const pathSnapshots = [
      event.resulting,
      ...("previous" in event ? [event.previous] : []),
    ];

    for (const snapshot of pathSnapshots) {
      for (const key of [
        "startedAt",
        "completedAt",
      ] as const) {
        const timestamp = snapshot[key];

        if (
          timestamp !== undefined &&
          timestamp > event.occurredAt
        ) {
          context.addIssue({
            code: "custom",
            path: [key],
            message: "Historical path timestamp exceeds event time.",
          });
        }
      }

      if (
        snapshot.archivedAt !== undefined &&
        snapshot.archivedAt > event.occurredAt
      ) {
        context.addIssue({
          code: "custom",
          message: "Historical path archive timestamp exceeds event time.",
        });
      }
    }

    if ("stepId" in event) {
      const stepSnapshots = [
        event.resultingStep,
        ...(
          "previousStep" in event
            ? [event.previousStep]
            : []
        ),
      ];

      for (const snapshot of stepSnapshots) {
        if (snapshot.dependencyIds.includes(event.stepId)) {
          context.addIssue({
            code: "custom",
            path: ["stepId"],
            message: "Historical step cannot depend on itself.",
          });
        }

        if (
          snapshot.completedAt !== undefined &&
          snapshot.completedAt > event.occurredAt
        ) {
          context.addIssue({
            code: "custom",
            message: "Historical step completion exceeds event time.",
          });
        }

        if (
          snapshot.archivedAt !== undefined &&
          snapshot.archivedAt > event.occurredAt
        ) {
          context.addIssue({
            code: "custom",
            message: "Historical step archive timestamp exceeds event time.",
          });
        }
      }
    }

    switch (event.type) {
      case "path-created":
        break;

      case "status-changed":
      case "path-archived":
      case "path-restored":
        if (!hasValidGrowthPathLifecycleEvent(event)) {
          context.addIssue({
            code: "custom",
            path: ["resulting"],
            message: "Invalid historical path lifecycle transition.",
          });
        }

        break;

      case "step-created":
      case "step-status-changed":
      case "step-archived":
      case "step-restored":
      case "step-reordered":
      case "step-dependencies-changed":
        if (!hasValidGrowthPathStepEvent(event)) {
          context.addIssue({
            code: "custom",
            path: ["resultingStep"],
            message: "Invalid historical path step transition.",
          });
        }

        break;

      default: {
        const exhaustive: never = event;

        throw new Error(
          `Unsupported path event: ${String(exhaustive)}`,
        );
      }
    }

    if (event.type === "step-created") {
      const snapshot = event.resultingStep;

      if (
        snapshot.status !== "not-started" ||
        snapshot.completedAt !== undefined ||
        snapshot.archivedAt !== undefined
      ) {
        context.addIssue({
          code: "custom",
          path: ["resultingStep"],
          message: "Invalid initial path step state.",
        });
      }
    }
  });

/* =========================================================
   Parsed historical document types
========================================================= */

export type ParsedGrowthPathProgressSnapshot =
  z.infer<typeof growthPathProgressSnapshotSchema>;

export type ParsedGrowthPathStepSnapshot =
  z.infer<typeof growthPathStepSnapshotSchema>;

export type ParsedGrowthPathEvent =
  z.infer<typeof growthPathEventSchema>;

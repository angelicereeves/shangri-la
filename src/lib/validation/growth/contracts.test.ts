import { z } from "zod";

import {
  describe,
  expect,
  it,
} from "vitest";

import {
  growthEntitySchema,
  growthOrganizationReferenceSchema,
  growthRegionalDateSchema,
  growthVersionExpectationSchema,
} from "./common";

import {
  growthEntityReferenceSchema,
  growthHistoricalAssociationSchema,
} from "./associations";

import {
  growthHistoricalEventSchema,
  growthRevisionChainSchema,
  growthRevisionPointerSchema,
} from "./history";

import {
  createGrowthMutationRequestSchema,
  growthOperationTypeSchema,
  growthEntityMutationResultSchema,
  growthMutationFailureSchema,
} from "./operations";

import {
  growthDateRangeFilterSchema,
  growthSearchQuerySchema,
  growthPaginationRequestSchema,
  growthPaginationCursorSchema,
} from "./queries";

const entity = {
  id: "entity-1",
  userId: "user-1",
  schemaVersion: 1,
  version: 1,
  createdAt: "2026-12-11T10:00:00.000Z",
  updatedAt: "2026-12-11T11:00:00.000Z",
};

describe("Growth common entity validation", () => {
  it("accepts valid entity metadata", () => {
    expect(
      growthEntitySchema.safeParse(entity).success,
    ).toBe(true);
  });

  it("rejects unknown entity fields", () => {
    expect(
      growthEntitySchema.safeParse({
        ...entity,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("requires ownership", () => {
    expect(
      growthEntitySchema.safeParse({
        ...entity,
        userId: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects updates preceding creation", () => {
    expect(
      growthEntitySchema.safeParse({
        ...entity,
        updatedAt: "2026-12-10T10:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("accepts equal creation and update timestamps", () => {
    expect(
      growthEntitySchema.safeParse({
        ...entity,
        updatedAt: entity.createdAt,
      }).success,
    ).toBe(true);
  });

  it.each([
    "domain",
    "category",
    "subcategory",
  ])("accepts organization kind %s", (kind) => {
    expect(
      growthOrganizationReferenceSchema.safeParse({
        kind,
        id: "organization-1",
      }).success,
    ).toBe(true);
  });

  it("rejects unsupported organization kinds", () => {
    expect(
      growthOrganizationReferenceSchema.safeParse({
        kind: "folder",
        id: "folder-1",
      }).success,
    ).toBe(false);
  });

  it("validates regional dates", () => {
    expect(
      growthRegionalDateSchema.safeParse({
        dateKey: "2026-12-11",
        timezone: "Europe/Tirane",
      }).success,
    ).toBe(true);
  });

  it("requires valid expected versions", () => {
    expect(
      growthVersionExpectationSchema.safeParse({
        expectedVersion: 0,
      }).success,
    ).toBe(false);
  });
});

describe("Growth association validation", () => {
  it.each([
    ["growth", "skill"],
    ["growth", "resource"],
    ["goals", "goal"],
    ["goals", "value"],
    ["goals", "vision"],
    ["goals", "aspiration"],
    ["habits", "habit"],
    ["journal", "entry"],
  ])(
    "accepts %s/%s references",
    (module, entityType) => {
      expect(
        growthEntityReferenceSchema.safeParse({
          module,
          entityType,
          entityId: "reference-1",
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    ["goals", "skill"],
    ["growth", "goal"],
    ["habits", "entry"],
    ["journal", "habit"],
    ["schedule", "activity"],
    ["unknown", "skill"],
  ])(
    "rejects %s/%s references",
    (module, entityType) => {
      expect(
        growthEntityReferenceSchema.safeParse({
          module,
          entityType,
          entityId: "reference-1",
        }).success,
      ).toBe(false);
    },
  );

  it("rejects caller-supplied reference ownership", () => {
    expect(
      growthEntityReferenceSchema.safeParse({
        module: "growth",
        entityType: "skill",
        entityId: "skill-1",
        userId: "different-user",
      }).success,
    ).toBe(false);
  });

  it("requires historical display context", () => {
    expect(
      growthHistoricalAssociationSchema.safeParse({
        reference: {
          module: "growth",
          entityType: "skill",
          entityId: "skill-1",
        },
        titleAtRecording: "",
      }).success,
    ).toBe(false);
  });
});

describe("Growth historical validation", () => {
  it("supports retrospective historical events", () => {
    expect(
      growthHistoricalEventSchema.safeParse({
        id: "event-1",
        userId: "user-1",
        schemaVersion: 1,
        entityId: "entity-1",
        sequence: 1,
        operationId: "operation-1",
        occurredAt: "2026-12-01T10:00:00.000Z",
        recordedAt: "2026-12-11T10:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("accepts initial revision chains", () => {
    expect(
      growthRevisionChainSchema.safeParse({
        action: "created",
        revisionNumber: 1,
      }).success,
    ).toBe(true);
  });

  it("rejects incorrect initial revision numbers", () => {
    expect(
      growthRevisionChainSchema.safeParse({
        action: "created",
        revisionNumber: 2,
      }).success,
    ).toBe(false);
  });

  it("rejects previous identifiers on initial revisions", () => {
    expect(
      growthRevisionChainSchema.safeParse({
        action: "created",
        revisionNumber: 1,
        previousRevisionId: "revision-0",
      }).success,
    ).toBe(false);
  });

  it.each([
    "corrected",
    "voided",
    "restored",
  ])("accepts subsequent %s revisions", (action) => {
    expect(
      growthRevisionChainSchema.safeParse({
        action,
        revisionNumber: 2,
        previousRevisionId: "revision-1",
      }).success,
    ).toBe(true);
  });

  it("rejects subsequent revisions without predecessors", () => {
    expect(
      growthRevisionChainSchema.safeParse({
        action: "corrected",
        revisionNumber: 2,
      }).success,
    ).toBe(false);
  });

  it("rejects subsequent revisions numbered one", () => {
    expect(
      growthRevisionChainSchema.safeParse({
        action: "corrected",
        revisionNumber: 1,
        previousRevisionId: "revision-1",
      }).success,
    ).toBe(false);
  });

  it("validates current revision pointers", () => {
    expect(
      growthRevisionPointerSchema.safeParse({
        currentRevisionId: "revision-1",
        revisionNumber: 1,
      }).success,
    ).toBe(true);
  });
});

describe("Growth operation validation", () => {
  const requestSchema =
    createGrowthMutationRequestSchema(
      "skill.create",
      z.strictObject({
        title: z.string().trim().min(1),
      }),
    );

  const request = {
    operationId: "operation-1",
    operationType: "skill.create",
    payload: {
      title: "Guitar",
    },
  };

  it("accepts valid operation requests", () => {
    expect(
      requestSchema.safeParse(request).success,
    ).toBe(true);
  });

  it("rejects mismatched operation types", () => {
    expect(
      requestSchema.safeParse({
        ...request,
        operationType: "skill.update",
      }).success,
    ).toBe(false);
  });

  it("rejects ownership in operation envelopes", () => {
    expect(
      requestSchema.safeParse({
        ...request,
        userId: "different-user",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected payload fields", () => {
    expect(
      requestSchema.safeParse({
        ...request,
        payload: {
          title: "Guitar",
          version: 100,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "unknown.create",
    "skill.",
    "skill.create.extra",
    "skill.Create",
    "skill",
  ])("rejects operation name %s", (value) => {
    expect(
      growthOperationTypeSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("rejects invalid operation schema definitions", () => {
    expect(() =>
      createGrowthMutationRequestSchema(
        "unknown.create",
        z.strictObject({}),
      ),
    ).toThrow();
  });

  it("validates mutation results", () => {
    expect(
      growthEntityMutationResultSchema.safeParse({
        entityId: "entity-1",
        version: 2,
        changed: true,
      }).success,
    ).toBe(true);
  });

  it("validates structured failures", () => {
    expect(
      growthMutationFailureSchema.safeParse({
        success: false,
        error: {
          code: "VERSION_CONFLICT",
          message: "Record changed.",
        },
      }).success,
    ).toBe(true);
  });

  it("rejects unsupported error codes", () => {
    expect(
      growthMutationFailureSchema.safeParse({
        success: false,
        error: {
          code: "UNKNOWN_ERROR",
          message: "Unexpected error.",
        },
      }).success,
    ).toBe(false);
  });
});

describe("Growth query validation", () => {
  it("accepts chronological date ranges", () => {
    expect(
      growthDateRangeFilterSchema.safeParse({
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      }).success,
    ).toBe(true);
  });

  it("supports single-day date ranges", () => {
    expect(
      growthDateRangeFilterSchema.safeParse({
        startDate: "2026-12-11",
        endDate: "2026-12-11",
      }).success,
    ).toBe(true);
  });

  it("rejects reversed date ranges", () => {
    expect(
      growthDateRangeFilterSchema.safeParse({
        startDate: "2026-12-31",
        endDate: "2026-12-01",
      }).success,
    ).toBe(false);
  });

  it("rejects empty search queries", () => {
    expect(
      growthSearchQuerySchema.safeParse({
        text: " ",
        mode: "prefix",
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported search modes", () => {
    expect(
      growthSearchQuerySchema.safeParse({
        text: "guitar",
        mode: "fuzzy",
      }).success,
    ).toBe(false);
  });

  it("supports default pagination requests", () => {
    expect(
      growthPaginationRequestSchema.safeParse({})
        .success,
    ).toBe(true);
  });

  it("rejects oversized pagination requests", () => {
    expect(
      growthPaginationRequestSchema.safeParse({
        pageSize: 101,
      }).success,
    ).toBe(false);
  });

  it("validates continuation cursors", () => {
    expect(
      growthPaginationCursorSchema.safeParse({
        values: ["guitar"],
        documentId: "skill-1",
        queryFingerprint: "query-1",
      }).success,
    ).toBe(true);
  });

  it("rejects nonfinite cursor values", () => {
    expect(
      growthPaginationCursorSchema.safeParse({
        values: [Infinity],
        documentId: "skill-1",
        queryFingerprint: "query-1",
      }).success,
    ).toBe(false);
  });

  it("rejects empty cursor value arrays", () => {
    expect(
      growthPaginationCursorSchema.safeParse({
        values: [],
        documentId: "skill-1",
        queryFingerprint: "query-1",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected pagination fields", () => {
    expect(
      growthPaginationRequestSchema.safeParse({
        pageSize: 20,
        offset: 100,
      }).success,
    ).toBe(false);
  });
});


/* =========================================================
   Canonical persistence timestamps
========================================================= */

describe("Growth canonical persistence timestamps", () => {
  const canonical = "2026-12-11T10:00:00.000Z";

  const noncanonical = [
    "2026-12-11T11:00:00.000+01:00",
    "2026-12-11T05:00:00.000-05:00",
    "2026-12-11T10:00:00.000+00:00",
    "2026-12-11T10:00:00Z",
    "2026-12-11T10:00:00.0000Z",
    "2026-12-11T10:00:00.000",
    "2026-02-30T10:00:00.000Z",
    "0000-01-01T10:00:00.000Z",
  ];

  const historicalEvent = {
    id: "event-1",
    userId: "user-1",
    schemaVersion: 1,
    entityId: "entity-1",
    sequence: 1,
    operationId: "operation-1",
    occurredAt: canonical,
    recordedAt: canonical,
  };

  it("accepts canonical entity timestamps", () => {
    expect(
      growthEntitySchema.safeParse({
        ...entity,
        createdAt: canonical,
        updatedAt: canonical,
      }).success,
    ).toBe(true);
  });

  it.each(noncanonical)(
    "rejects noncanonical creation timestamp %s",
    (timestamp) => {
      expect(
        growthEntitySchema.safeParse({
          ...entity,
          createdAt: timestamp,
        }).success,
      ).toBe(false);
    },
  );

  it.each(noncanonical)(
    "rejects noncanonical update timestamp %s",
    (timestamp) => {
      expect(
        growthEntitySchema.safeParse({
          ...entity,
          updatedAt: timestamp,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts canonical historical timestamps", () => {
    expect(
      growthHistoricalEventSchema.safeParse(
        historicalEvent,
      ).success,
    ).toBe(true);
  });

  it.each(noncanonical)(
    "rejects noncanonical occurrence timestamp %s",
    (timestamp) => {
      expect(
        growthHistoricalEventSchema.safeParse({
          ...historicalEvent,
          occurredAt: timestamp,
        }).success,
      ).toBe(false);
    },
  );

  it.each(noncanonical)(
    "rejects noncanonical recording timestamp %s",
    (timestamp) => {
      expect(
        growthHistoricalEventSchema.safeParse({
          ...historicalEvent,
          recordedAt: timestamp,
        }).success,
      ).toBe(false);
    },
  );

  it("preserves retrospective historical recording", () => {
    expect(
      growthHistoricalEventSchema.safeParse({
        ...historicalEvent,
        occurredAt: "2026-01-01T10:00:00.000Z",
      }).success,
    ).toBe(true);
  });
});

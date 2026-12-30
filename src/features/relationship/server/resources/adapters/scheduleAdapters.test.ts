import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { Transaction } from "firebase-admin/firestore";

const mocks = vi.hoisted(() => ({
  collection: vi.fn(),
  get: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    collection: mocks.collection,
  }),
}));

import { COLLECTIONS } from "@/config/database";

import {
  createTestScheduleActivity,
  createTestScheduleTemplate,
  createTestScheduleAssignment,
  createTestScheduleOverride,
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

import {
  sharedScheduleTemplateContentSchema,
} from "@/lib/validation/relationship/projections/schedule";

import type {
  RelationshipResourceAdapter,
} from "../resourceAdapter";

import {
  scheduleTemplateAdapter,
  scheduleAssignmentAdapter,
  dailyScheduleRecordAdapter,
} from "./scheduleAdapters";

const ownerUserId = "owner-a";
const templateId = "template-a";

const ownerPath =
  `${COLLECTIONS.USERS}/${ownerUserId}`;

const templatePath =
  `${ownerPath}/${COLLECTIONS.SCHEDULE_TEMPLATES}/${templateId}`;

const assignmentPath =
  `${ownerPath}/${COLLECTIONS.SCHEDULE_ASSIGNMENTS}`;

const overridePath =
  `${ownerPath}/${COLLECTIONS.SCHEDULE_OVERRIDES}`;

type StoredDocument = {
  id: string;
  userId: string;
};

type MockReadTarget = {
  path: string;
  field?: string;
  operator?: string;
  value?: unknown;
  maximum?: number;
};

function documentSnapshot(
  data: StoredDocument | null,
  id = data?.id ?? templateId,
) {
  return {
    id,
    exists: data !== null,
    data: () => data,
  };
}

function querySnapshot(
  documents: StoredDocument[],
) {
  return {
    size: documents.length,
    empty: documents.length === 0,
    docs: documents.map((document) =>
      documentSnapshot(document),
    ),
  };
}

function collection(path: string) {
  return {
    doc: (id: string) => ({
      path: `${path}/${id}`,
      collection: (name: string) =>
        collection(`${path}/${id}/${name}`),
    }),

    where: (
      field: string,
      operator: string,
      value: unknown,
    ) => ({
      limit: (maximum: number): MockReadTarget => ({
        path,
        field,
        operator,
        value,
        maximum,
      }),
    }),
  };
}

function createTemplate(
  overrides: Parameters<
    typeof createTestScheduleTemplate
  >[0] = {},
) {
  return createTestScheduleTemplate({
    id: templateId,
    userId: ownerUserId,
    ...overrides,
  });
}

function createAssignment(
  overrides: Parameters<
    typeof createTestScheduleAssignment
  >[0] = {},
) {
  return createTestScheduleAssignment({
    id: "private-assignment-a",
    userId: ownerUserId,
    templateId,
    ...overrides,
  });
}

function createOverride(
  overrides: Parameters<
    typeof createTestScheduleOverride
  >[0] = {},
) {
  return createTestScheduleOverride({
    userId: ownerUserId,
    mode: "replace-template",
    replacementTemplateId: templateId,
    activityOverrides: [],
    addedActivities: [],
    ...overrides,
  });
}

function reference(
  adapter: RelationshipResourceAdapter,
  resourceId: string,
) {
  return {
    module: adapter.definition.module,
    resourceType: adapter.definition.resourceType,
    ownerUserId,
    resourceId,
  };
}

const transaction = {
  get: mocks.get,
} as unknown as Transaction;

let storedTemplate: StoredDocument | null;
let assignments: StoredDocument[];
let overrides: StoredDocument[];

function readTemplate() {
  return scheduleTemplateAdapter.readSharedContent(
    transaction,
    reference(scheduleTemplateAdapter, templateId),
  );
}

function expectDependencyQueries() {
  expect(mocks.get).toHaveBeenCalledWith({
    path: assignmentPath,
    field: "templateId",
    operator: "==",
    value: templateId,
    maximum: 201,
  });

  expect(mocks.get).toHaveBeenCalledWith({
    path: overridePath,
    field: "replacementTemplateId",
    operator: "==",
    value: templateId,
    maximum: 101,
  });
}

async function expectEligibility(
  structuralEditable: boolean,
) {
  const result = await readTemplate();

  expect(result).not.toBeNull();

  const content =
    sharedScheduleTemplateContentSchema.parse(
      result?.content,
    );

  expect(content.collaboration).toEqual({
    structuralEditable,
  });

  expect(content.activities[0].collaboration).toEqual({
    editable: structuralEditable,
    removable: structuralEditable,
  });

  return content;
}

beforeEach(() => {
  mocks.collection.mockReset();
  mocks.get.mockReset();

  storedTemplate = createTemplate();
  assignments = [];
  overrides = [];

  mocks.collection.mockImplementation(collection);

  mocks.get.mockImplementation(
    async (target: MockReadTarget) => {
      if (target.path === templatePath) {
        return documentSnapshot(storedTemplate);
      }

      if (target.path === assignmentPath) {
        return querySnapshot(assignments);
      }

      if (target.path === overridePath) {
        return querySnapshot(overrides);
      }

      throw new Error(
        `Unexpected Firestore read: ${target.path}`,
      );
    },
  );
});

describe("Schedule template transactional eligibility", () => {
  it("reads the template and both dependencies in the supplied transaction", async () => {
    await expectEligibility(true);

    expect(mocks.get).toHaveBeenCalledTimes(3);

    expect(mocks.get).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: templatePath,
      }),
    );

    expectDependencyQueries();

    expect(mocks.collection.mock.calls).toEqual([
      [COLLECTIONS.USERS],
      [COLLECTIONS.USERS],
    ]);
  });

  it("blocks structural editing for an enabled assignment", async () => {
    assignments = [createAssignment()];

    await expectEligibility(false);

    expectDependencyQueries();
  });

  it("allows structural editing with disabled assignments", async () => {
    assignments = [
      createAssignment({ enabled: false }),
    ];

    await expectEligibility(true);
  });

  it("blocks structural editing when any assignment is enabled", async () => {
    assignments = [
      createAssignment({
        id: "disabled-assignment",
        enabled: false,
      }),
      createAssignment({
        id: "enabled-assignment",
        enabled: true,
      }),
    ];

    await expectEligibility(false);
  });

  it("blocks structural editing for a replacement override", async () => {
    overrides = [createOverride()];

    await expectEligibility(false);
  });

  it("blocks structural editing for both dependency types", async () => {
    assignments = [createAssignment()];
    overrides = [createOverride()];

    await expectEligibility(false);
  });

  it("recalculates eligibility without requiring a template version change", async () => {
    const initial = await expectEligibility(true);

    assignments = [createAssignment()];

    const blocked = await expectEligibility(false);

    assignments = [
      createAssignment({ enabled: false }),
    ];

    const restored = await expectEligibility(true);

    overrides = [createOverride()];

    const overrideBlocked =
      await expectEligibility(false);

    overrides = [];

    const final = await expectEligibility(true);

    for (const content of [
      blocked,
      restored,
      overrideBlocked,
      final,
    ]) {
      expect(content.version).toBe(initial.version);
    }

    expect(mocks.get).toHaveBeenCalledTimes(15);
  });

  it("allows exactly 200 disabled assignment dependencies", async () => {
    assignments = Array.from(
      { length: 200 },
      (_, index) =>
        createAssignment({
          id: `assignment-${index}`,
          enabled: false,
        }),
    );

    await expectEligibility(true);
  });

  it("rejects assignment dependency overflow", async () => {
    assignments = Array.from(
      { length: 201 },
      (_, index) =>
        createAssignment({
          id: `assignment-${index}`,
          enabled: false,
        }),
    );

    await expect(readTemplate()).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expectDependencyQueries();
  });

  it("accepts exactly 100 override dependency documents", async () => {
    overrides = Array.from(
      { length: 100 },
      (_, index) =>
        createOverride({
          dateKey: new Date(
            Date.UTC(2027, 0, index + 1),
          ).toISOString().slice(0, 10),
        }),
    );

    await expectEligibility(false);
  });

  it("rejects override dependency overflow", async () => {
    overrides = Array.from(
      { length: 101 },
      (_, index) =>
        createOverride({
          dateKey: new Date(
            Date.UTC(2027, 0, index + 1),
          ).toISOString().slice(0, 10),
        }),
    );

    await expect(readTemplate()).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects a dependency owned by another user", async () => {
    assignments = [
      createAssignment({
        userId: "another-owner",
      }),
    ];

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an override owned by another user", async () => {
    overrides = [
      createOverride({
        userId: "another-owner",
      }),
    ];

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an assignment referencing a different template", async () => {
    assignments = [
      createAssignment({
        templateId: "different-template",
      }),
    ];

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an override referencing a different template", async () => {
    overrides = [
      createOverride({
        replacementTemplateId: "different-template",
      }),
    ];

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects malformed assignment documents", async () => {
    assignments = [
      {
        id: "malformed-assignment",
        userId: ownerUserId,
      },
    ];

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects malformed override documents", async () => {
    overrides = [
      {
        id: "malformed-override",
        userId: ownerUserId,
      },
    ];

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it.each([
    assignmentPath,
    overridePath,
  ])("propagates database failures from %s", async (path) => {
    const failure = new Error(
      "Dependency query unavailable",
    );

    const original = mocks.get.getMockImplementation()!;

    mocks.get.mockImplementation(
      async (target: MockReadTarget) => {
        if (target.path === path) {
          throw failure;
        }

        return original(target);
      },
    );

    await expect(readTemplate()).rejects.toBe(failure);
  });

  it("does not disclose dependency identifiers or protected activity data", async () => {
    storedTemplate = createTemplate({
      activities: [
        createTestScheduleActivity({
          notes: "private-owner-notes",
          reminder: {
            enabled: true,
            minutesBefore: 15,
          },
        }),
      ],
    });

    assignments = [createAssignment()];
    overrides = [createOverride()];

    const result = await readTemplate();

    const content =
      sharedScheduleTemplateContentSchema.parse(
        result?.content,
      );

    expect(content.collaboration).toEqual({
      structuralEditable: false,
    });

    expect(content.activities[0].collaboration).toEqual({
      editable: false,
      removable: false,
    });

    const serialized = JSON.stringify(content);

    for (const value of [
      "private-owner-notes",
      "private-assignment-a",
      overrides[0].id,
      '"notes":',
      '"reminder":',
      '"assignmentIds":',
      '"overrideIds":',
      '"dependencyCount":',
      '"replacementTemplateId":',
    ]) {
      expect(serialized).not.toContain(value);
    }
  });
});

describe("Schedule dependency query boundaries", () => {
  it("does not query dependencies for a missing template", async () => {
    storedTemplate = null;

    expect(await readTemplate()).toBeNull();

    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("does not query dependencies for an archived template", async () => {
    storedTemplate = createTemplate({
      archived: true,
    });

    expect(await readTemplate()).toBeNull();

    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("does not query dependencies at the version limit", async () => {
    storedTemplate = createTemplate({
      version: Number.MAX_SAFE_INTEGER,
    });

    await expectEligibility(false);

    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("does not query dependencies when retrieving an owned summary", async () => {
    const summary =
      await scheduleTemplateAdapter.readOwnedSummary(
        transaction,
        reference(scheduleTemplateAdapter, templateId),
      );

    expect(summary?.reference.resourceId).toBe(
      templateId,
    );

    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("rejects incorrect template ownership before querying dependencies", async () => {
    storedTemplate = createTemplate({
      userId: "another-owner",
    });

    await expect(readTemplate()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("does not query template dependencies for assignment retrieval", async () => {
    const assignment = createAssignment();

    mocks.get
      .mockResolvedValueOnce(documentSnapshot(assignment))
      .mockResolvedValueOnce({
        exists: false,
        data: () => undefined,
      });

    const result =
      await scheduleAssignmentAdapter.readSharedContent(
        transaction,
        reference(
          scheduleAssignmentAdapter,
          assignment.id,
        ),
      );

    expect(result?.content).toMatchObject({
      enabled: true,
      priority: assignment.priority,
    });

    expect(mocks.get).toHaveBeenCalledTimes(2);

    expect(mocks.get).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: `${ownerPath}/preferences/general`,
      }),
    );

    expect(mocks.get).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: assignmentPath }),
    );

    expect(mocks.get).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: overridePath }),
    );

    expect(result?.content).toMatchObject({
      collaboration: {
        detailsEditable: false,
        priorityEditable: false,
        recurrenceEditable: false,
        referenceDate: null,
      },
    });

    expect(mocks.get).toHaveBeenCalledWith(
      expect.objectContaining({
        path: `${assignmentPath}/${assignment.id}`,
      }),
    );
  });

  it("does not query template dependencies for daily record retrieval", async () => {
    const record = createTestDailyScheduleRecord({
      userId: ownerUserId,
    });

    mocks.get.mockResolvedValueOnce(
      documentSnapshot(record),
    );

    const result =
      await dailyScheduleRecordAdapter.readSharedContent(
        transaction,
        reference(
          dailyScheduleRecordAdapter,
          record.id,
        ),
      );

    expect(result?.content).toMatchObject({
      dateKey: record.dateKey,
    });

    expect(mocks.get).toHaveBeenCalledTimes(1);

    expect(mocks.get).toHaveBeenCalledWith(
      expect.objectContaining({
        path:
          `${ownerPath}/${COLLECTIONS.DAILY_RECORDS}/${record.id}`,
      }),
    );
  });
});

describe("Schedule assignment owner calendar eligibility", () => {
  const regional = {
    timezone: "Europe/Tirane",
    locale: "en-US",
    timeFormat: "24-hour",
    measurementSystem: "metric",
    weekStartsOn: "monday",
  };

  async function readAssignment(
    startDate: string,
    preferences: unknown,
  ) {
    const assignment = createAssignment({
      enabled: true,
      recurrence: {
        type: "daily",
        startDate,
      },
    });

    mocks.get
      .mockResolvedValueOnce(documentSnapshot(assignment))
      .mockResolvedValueOnce({
        exists: true,
        data: () => preferences,
      });

    return scheduleAssignmentAdapter.readSharedContent(
      transaction,
      reference(scheduleAssignmentAdapter, assignment.id),
    );
  }

  it.each([
    [
      "Europe/Tirane",
      "2026-12-31",
      false,
    ],
    [
      "America/Los_Angeles",
      "2026-12-30",
      true,
    ],
  ] as const)(
    "uses the owner timezone %s for assignment eligibility",
    async (timezone, referenceDate, futureEditable) => {
      vi.useFakeTimers();

      try {
        vi.setSystemTime(
          new Date("2026-12-30T23:30:00.000Z"),
        );

        const result = await readAssignment(
          "2026-12-31",
          {
            regional: {
              ...regional,
              timezone,
            },
          },
        );

        expect(result?.content).toMatchObject({
          collaboration: {
            detailsEditable: true,
            priorityEditable: futureEditable,
            recurrenceEditable: futureEditable,
            referenceDate,
          },
        });

        expect(mocks.get).toHaveBeenCalledTimes(2);

        expect(mocks.get).toHaveBeenNthCalledWith(
          2,
          expect.objectContaining({
            path: `${ownerPath}/preferences/general`,
          }),
        );
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("fails closed for malformed regional preferences", async () => {
    const result = await readAssignment(
      "2027-01-01",
      {
        regional: {
          timezone: "invalid-timezone",
        },
      },
    );

    expect(result?.content).toMatchObject({
      collaboration: {
        detailsEditable: false,
        priorityEditable: false,
        recurrenceEditable: false,
        referenceDate: null,
      },
    });
  });

  it("propagates unexpected database failures", async () => {
    const assignment = createAssignment();
    const failure = new Error("Preferences read failed");

    mocks.get
      .mockResolvedValueOnce(documentSnapshot(assignment))
      .mockRejectedValueOnce(failure);

    await expect(
      scheduleAssignmentAdapter.readSharedContent(
        transaction,
        reference(scheduleAssignmentAdapter, assignment.id),
      ),
    ).rejects.toBe(failure);
  });
});

import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import type {
  GrowthCareerHistory,
  GrowthCareerHistorySnapshot,
} from "@/types/growth/career";

import {
  GROWTH_CAREER_EXPERIENCE_TYPES,
} from "@/types/growth/career";

import type {
  GrowthCareerHistoryChanges,
} from "@/lib/validation/growth/careerMutations";

import {
  growthCareerHistorySchema,
  growthCareerHistorySnapshotSchema,
} from "@/lib/validation/growth/career";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthCareerHistoryRecorded,
  assertGrowthCareerHistoryVoided,
  applyGrowthCareerHistoryChanges,
  voidGrowthCareerHistory,
  restoreGrowthCareerHistory,
  createGrowthCareerHistorySnapshot,
} from "./careerHistoryLogic";

/* =========================================================
   Test fixtures
========================================================= */

const CREATED_AT = "2026-12-17T08:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";

function snapshot(
  overrides: Partial<GrowthCareerHistorySnapshot> = {},
): GrowthCareerHistorySnapshot {
  return {
    title: "Full-Stack Developer",
    organizationName: "Example Company",
    experienceType: "employment",
    location: "Remote",
    startDate: {
      precision: "month",
      value: "2022-05",
    },
    endDate: {
      precision: "day",
      value: "2025-09-01",
    },
    isCurrent: false,
    description: "Professional software development.",
    responsibilities: "Build and maintain applications.",
    accomplishments: "Delivered production systems.",
    notes: "Professional experience.",
    organization: {
      kind: "domain",
      id: "domain-1",
    },
    directionIds: ["direction-1", "direction-2"],
    roleIds: ["role-1", "role-2"],
    skillIds: ["skill-1", "skill-2"],
    tagIds: ["tag-1", "tag-2"],
    status: "recorded",
    ...overrides,
  };
}

function history(
  overrides: Partial<GrowthCareerHistory> = {},
): GrowthCareerHistory {
  return {
    ...snapshot(),
    id: "history-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 3,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    currentRevisionId: "revision-3",
    revisionNumber: 3,
    ...overrides,
  };
}

function minimalHistory(): GrowthCareerHistory {
  return {
    id: "history-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    currentRevisionId: "revision-1",
    revisionNumber: 1,
    title: "Developer",
    experienceType: "employment",
    isCurrent: false,
    directionIds: [],
    roleIds: [],
    skillIds: [],
    tagIds: [],
    status: "recorded",
  };
}

function expectTransitionError(
  execute: () => unknown,
): void {
  expect(execute).toThrow(GrowthDomainError);

  expect(execute).toThrow(
    expect.objectContaining({
      code: "INVALID_TRANSITION",
    }),
  );
}

function deepFreeze<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object"
  ) {
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Historical lifecycle eligibility
========================================================= */

describe("Career history lifecycle eligibility", () => {
  it("accepts recorded history as recorded", () => {
    expect(() =>
      assertGrowthCareerHistoryRecorded(history()),
    ).not.toThrow();
  });

  it("rejects voided history as recorded", () => {
    expectTransitionError(() =>
      assertGrowthCareerHistoryRecorded(
        history({ status: "voided" }),
      ),
    );
  });

  it("accepts voided history as voided", () => {
    expect(() =>
      assertGrowthCareerHistoryVoided(
        history({ status: "voided" }),
      ),
    ).not.toThrow();
  });

  it("rejects recorded history as voided", () => {
    expectTransitionError(() =>
      assertGrowthCareerHistoryVoided(history()),
    );
  });
});

/* =========================================================
   Individual correction fields
========================================================= */

const fieldChanges = [
  ["title", "Senior Developer"],
  ["organizationName", "New Company"],
  ["experienceType", "contract"],
  ["location", "Albania"],
  ["startDate", {
    precision: "year",
    value: "2021",
  }],
  ["endDate", {
    precision: "month",
    value: "2026-01",
  }],
  ["isCurrent", true],
  ["description", "Updated description."],
  ["responsibilities", "Updated responsibilities."],
  ["accomplishments", "Updated accomplishments."],
  ["notes", "Updated notes."],
  ["organization", {
    kind: "category",
    id: "category-2",
  }],
  ["directionIds", ["direction-3"]],
  ["roleIds", ["role-3"]],
  ["skillIds", ["skill-3"]],
  ["tagIds", ["tag-3"]],
] as const;

describe("Career history individual corrections", () => {
  it.each(fieldChanges)(
    "applies a change to %s",
    (field, value) => {
      const stored = history();
      const original = structuredClone(stored);

      const changes = {
        [field]: structuredClone(value),
      } as GrowthCareerHistoryChanges;

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          changes,
        );

      expect(result.changed).toBe(true);

      expect(result.candidate).toEqual({
        ...original,
        [field]: value,
      });

      expect(stored).toEqual(original);
      expect(result.candidate).not.toBe(stored);
    },
  );

  it.each(fieldChanges)(
    "rejects correction of %s on voided history",
    (field, value) => {
      const stored = history({
        status: "voided",
      });

      const original = structuredClone(stored);

      expectTransitionError(() =>
        applyGrowthCareerHistoryChanges(
          stored,
          {
            [field]: structuredClone(value),
          } as GrowthCareerHistoryChanges,
        ),
      );

      expect(stored).toEqual(original);
    },
  );

  it.each(GROWTH_CAREER_EXPERIENCE_TYPES)(
    "supports experience classification %s",
    (experienceType) => {
      const stored = history();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { experienceType },
        );

      expect(result.candidate.experienceType)
        .toBe(experienceType);

      expect(result.changed).toBe(
        stored.experienceType !== experienceType,
      );
    },
  );
});

/* =========================================================
   Optional field clearing
========================================================= */

const optionalFields = [
  "organizationName",
  "location",
  "startDate",
  "endDate",
  "description",
  "responsibilities",
  "accomplishments",
  "notes",
  "organization",
] as const;

describe("Career history optional field clearing", () => {
  it.each(optionalFields)(
    "removes %s when explicitly cleared",
    (field) => {
      const stored = history();
      const original = structuredClone(stored);

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: null },
        );

      const expected = structuredClone(stored);

      delete expected[field];

      expect(result.changed).toBe(true);
      expect(result.candidate).toEqual(expected);

      expect(result.candidate)
        .not.toHaveProperty(field);

      expect(stored).toEqual(original);
    },
  );

  it.each(optionalFields)(
    "treats clearing absent %s as a no-op",
    (field) => {
      const stored = minimalHistory();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: null },
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(stored);
      expect(result.candidate)
        .not.toHaveProperty(field);
    },
  );

  it.each(optionalFields)(
    "preserves %s when explicitly undefined",
    (field) => {
      const stored = history();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: undefined },
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(stored);
    },
  );

  it("clears every optional field together", () => {
    const stored = history();

    const changes =
      Object.fromEntries(
        optionalFields.map(
          (field) => [field, null],
        ),
      ) as GrowthCareerHistoryChanges;

    const result =
      applyGrowthCareerHistoryChanges(
        stored,
        changes,
      );

    expect(result.changed).toBe(true);

    for (const field of optionalFields) {
      expect(result.candidate)
        .not.toHaveProperty(field);
    }

    expect(
      growthCareerHistorySchema.safeParse(
        result.candidate,
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Association replacement semantics
========================================================= */

const associationFields = [
  "directionIds",
  "roleIds",
  "skillIds",
  "tagIds",
] as const;

describe("Career history association corrections", () => {
  it.each(associationFields)(
    "replaces the complete %s array",
    (field) => {
      const stored = history();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: ["replacement-1"] },
        );

      expect(result.changed).toBe(true);

      expect(result.candidate[field]).toEqual([
        "replacement-1",
      ]);

      expect(stored[field]).toHaveLength(2);
    },
  );

  it.each(associationFields)(
    "clears %s with an empty array",
    (field) => {
      const stored = history();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: [] },
        );

      expect(result.changed).toBe(true);
      expect(result.candidate[field]).toEqual([]);
      expect(stored[field]).toHaveLength(2);
    },
  );

  it.each(associationFields)(
    "recognizes identical %s as a no-op",
    (field) => {
      const stored = history();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: [...stored[field]] },
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(stored);
    },
  );

  it.each(associationFields)(
    "recognizes reordered %s as a change",
    (field) => {
      const stored = history();

      const reordered = [
        ...stored[field],
      ].reverse();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: reordered },
        );

      expect(result.changed).toBe(true);

      expect(result.candidate[field])
        .toEqual(reordered);
    },
  );

  it.each(associationFields)(
    "isolates supplied %s arrays",
    (field) => {
      const stored = history();
      const replacement = ["replacement-1"];

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          { [field]: replacement },
        );

      expect(result.candidate[field])
        .not.toBe(replacement);

      replacement.push("replacement-2");

      expect(result.candidate[field]).toEqual([
        "replacement-1",
      ]);
    },
  );
});

/* =========================================================
   Meaningful change detection
========================================================= */

describe("Career history meaningful changes", () => {
  it.each(fieldChanges)(
    "recognizes identical %s values as no-ops",
    (field) => {
      const stored = history();

      const result =
        applyGrowthCareerHistoryChanges(
          stored,
          {
            [field]: structuredClone(stored[field]),
          } as GrowthCareerHistoryChanges,
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(stored);
      expect(result.candidate).not.toBe(stored);
    },
  );

  it("recognizes an entirely identical correction", () => {
    const stored = history();

    const changes = Object.fromEntries(
      fieldChanges.map(([field]) => [
        field,
        structuredClone(stored[field]),
      ]),
    ) as GrowthCareerHistoryChanges;

    const result =
      applyGrowthCareerHistoryChanges(
        stored,
        changes,
      );

    expect(result.changed).toBe(false);
    expect(result.candidate).toEqual(stored);
  });

  it("detects one changed field among identical fields", () => {
    const stored = history();

    const result =
      applyGrowthCareerHistoryChanges(
        stored,
        {
          title: stored.title,
          notes: "New historical information.",
          skillIds: [...stored.skillIds],
          isCurrent: stored.isCurrent,
        },
      );

    expect(result.changed).toBe(true);

    expect(result.candidate).toEqual({
      ...stored,
      notes: "New historical information.",
    });
  });

  it("applies an explicit false boolean", () => {
    const stored = history({
      isCurrent: true,
    });

    delete stored.endDate;

    const result =
      applyGrowthCareerHistoryChanges(
        stored,
        { isCurrent: false },
      );

    expect(result.changed).toBe(true);
    expect(result.candidate.isCurrent).toBe(false);
  });

  it("treats an empty internal changes object as a no-op", () => {
    const stored = history();

    const result =
      applyGrowthCareerHistoryChanges(
        stored,
        {},
      );

    expect(result.changed).toBe(false);
    expect(result.candidate).toEqual(stored);
  });

  it("detects a change in date precision", () => {
    const stored = history({
      startDate: {
        precision: "year",
        value: "2022",
      },
    });

    const result =
      applyGrowthCareerHistoryChanges(
        stored,
        {
          startDate: {
            precision: "month",
            value: "2022-01",
          },
        },
      );

    expect(result.changed).toBe(true);
  });
});

/* =========================================================
   Complete candidate validation boundaries
========================================================= */

describe("Career history merged candidate validation", () => {
  it("does not silently clear an existing end date", () => {
    const stored = history();

    const { candidate } =
      applyGrowthCareerHistoryChanges(
        stored,
        { isCurrent: true },
      );

    expect(candidate.isCurrent).toBe(true);

    expect(candidate.endDate)
      .toEqual(stored.endDate);

    expect(
      growthCareerHistorySchema.safeParse(
        candidate,
      ).success,
    ).toBe(false);
  });

  it("accepts a coordinated current-state correction", () => {
    const { candidate } =
      applyGrowthCareerHistoryChanges(
        history(),
        {
          isCurrent: true,
          endDate: null,
        },
      );

    expect(candidate.isCurrent).toBe(true);
    expect(candidate).not.toHaveProperty("endDate");

    expect(
      growthCareerHistorySchema.safeParse(
        candidate,
      ).success,
    ).toBe(true);
  });

  it("does not silently adjust reversed dates", () => {
    const stored = history();

    const { candidate } =
      applyGrowthCareerHistoryChanges(
        stored,
        {
          startDate: {
            precision: "year",
            value: "2027",
          },
        },
      );

    expect(candidate.endDate)
      .toEqual(stored.endDate);

    expect(
      growthCareerHistorySchema.safeParse(
        candidate,
      ).success,
    ).toBe(false);
  });

  it("accepts a coordinated date range correction", () => {
    const { candidate } =
      applyGrowthCareerHistoryChanges(
        history(),
        {
          startDate: {
            precision: "year",
            value: "2027",
          },
          endDate: {
            precision: "year",
            value: "2028",
          },
        },
      );

    expect(
      growthCareerHistorySchema.safeParse(
        candidate,
      ).success,
    ).toBe(true);
  });

  it("preserves uncertainty in overlapping date ranges", () => {
    const { candidate } =
      applyGrowthCareerHistoryChanges(
        history(),
        {
          startDate: {
            precision: "year",
            value: "2025",
          },
          endDate: {
            precision: "month",
            value: "2025-01",
          },
        },
      );

    expect(
      growthCareerHistorySchema.safeParse(
        candidate,
      ).success,
    ).toBe(true);
  });

  it("allows both date boundaries to be cleared", () => {
    const { candidate } =
      applyGrowthCareerHistoryChanges(
        history(),
        {
          startDate: null,
          endDate: null,
        },
      );

    expect(candidate)
      .not.toHaveProperty("startDate");

    expect(candidate)
      .not.toHaveProperty("endDate");

    expect(
      growthCareerHistorySchema.safeParse(
        candidate,
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Controlled metadata preservation
========================================================= */

const controlledFields = [
  "id",
  "userId",
  "schemaVersion",
  "version",
  "createdAt",
  "updatedAt",
  "currentRevisionId",
  "revisionNumber",
] as const;

describe("Career history controlled metadata", () => {
  it.each(controlledFields)(
    "preserves %s during correction",
    (field) => {
      const stored = history();

      const { candidate } =
        applyGrowthCareerHistoryChanges(
          stored,
          { title: "Corrected title" },
        );

      expect(candidate[field]).toBe(stored[field]);
    },
  );

  it.each(controlledFields)(
    "preserves %s during voiding",
    (field) => {
      const stored = history();

      const candidate =
        voidGrowthCareerHistory(stored);

      expect(candidate[field]).toBe(stored[field]);
    },
  );

  it.each(controlledFields)(
    "preserves %s during restoration",
    (field) => {
      const stored = history({
        status: "voided",
      });

      const candidate =
        restoreGrowthCareerHistory(stored);

      expect(candidate[field]).toBe(stored[field]);
    },
  );
});

/* =========================================================
   Historical lifecycle candidates
========================================================= */

describe("Career history void and restoration", () => {
  it("voids recorded history without altering domain data", () => {
    const stored = history();
    const original = structuredClone(stored);

    const candidate =
      voidGrowthCareerHistory(stored);

    expect(candidate).toEqual({
      ...original,
      status: "voided",
    });

    expect(stored).toEqual(original);
    expect(candidate).not.toBe(stored);
  });

  it("restores voided history without altering domain data", () => {
    const stored = history({
      status: "voided",
    });

    const original = structuredClone(stored);

    const candidate =
      restoreGrowthCareerHistory(stored);

    expect(candidate).toEqual({
      ...original,
      status: "recorded",
    });

    expect(stored).toEqual(original);
  });

  it("rejects repeated voiding", () => {
    expectTransitionError(() =>
      voidGrowthCareerHistory(
        history({ status: "voided" }),
      ),
    );
  });

  it("rejects restoration of recorded history", () => {
    expectTransitionError(() =>
      restoreGrowthCareerHistory(history()),
    );
  });

  it("rejects even identical corrections to voided history", () => {
    const stored = history({
      status: "voided",
    });

    expectTransitionError(() =>
      applyGrowthCareerHistoryChanges(
        stored,
        { title: stored.title },
      ),
    );
  });

  it.each(GROWTH_CAREER_EXPERIENCE_TYPES)(
    "preserves %s through a void/restore cycle",
    (experienceType) => {
      const stored = history({ experienceType });

      const voided =
        voidGrowthCareerHistory(stored);

      const restored =
        restoreGrowthCareerHistory(voided);

      expect(voided.status).toBe("voided");
      expect(restored).toEqual(stored);
      expect(restored).not.toBe(stored);
    },
  );

  it("allows correction after restoration", () => {
    const stored = history({
      status: "voided",
    });

    const restored =
      restoreGrowthCareerHistory(stored);

    const result =
      applyGrowthCareerHistoryChanges(
        restored,
        { title: "Corrected title" },
      );

    expect(result.changed).toBe(true);
    expect(result.candidate.status).toBe("recorded");
    expect(stored.status).toBe("voided");
  });
});

/* =========================================================
   Candidate isolation
========================================================= */

const nestedFields = [
  "organization",
  "startDate",
  "endDate",
  "directionIds",
  "roleIds",
  "skillIds",
  "tagIds",
] as const;

describe("Career history candidate isolation", () => {
  const operations = [
    {
      name: "correction",
      execute: (stored: GrowthCareerHistory) =>
        applyGrowthCareerHistoryChanges(
          stored,
          { title: "New title" },
        ).candidate,
      status: "recorded",
    },
    {
      name: "void",
      execute: voidGrowthCareerHistory,
      status: "recorded",
    },
    {
      name: "restore",
      execute: restoreGrowthCareerHistory,
      status: "voided",
    },
  ] as const;

  const cases = operations.flatMap(
    (operation) =>
      nestedFields.map((field) => ({
        ...operation,
        field,
      })),
  );

  it.each(cases)(
    "isolates $field during $name",
    ({ execute, status, field }) => {
      const stored = history({ status });

      const candidate = execute(stored);

      expect(candidate[field])
        .toEqual(stored[field]);

      expect(candidate[field])
        .not.toBe(stored[field]);
    },
  );

  it.each(operations)(
    "supports deeply frozen input during $name",
    ({ execute, status }) => {
      const stored = deepFreeze(
        history({ status }),
      );

      const original = structuredClone(stored);

      expect(() => execute(stored)).not.toThrow();
      expect(stored).toEqual(original);
    },
  );

  it("isolates supplied nested correction objects", () => {
    const changes: GrowthCareerHistoryChanges = {
      startDate: {
        precision: "year",
        value: "2020",
      },
      endDate: {
        precision: "year",
        value: "2026",
      },
      organization: {
        kind: "domain",
        id: "domain-2",
      },
    };

    const { candidate } =
      applyGrowthCareerHistoryChanges(
        history(),
        changes,
      );

    expect(candidate.startDate)
      .not.toBe(changes.startDate);

    expect(candidate.endDate)
      .not.toBe(changes.endDate);

    expect(candidate.organization)
      .not.toBe(changes.organization);
  });

  it("supports deeply frozen correction input", () => {
    const changes = deepFreeze({
      title: "Updated title",
      skillIds: ["skill-3"],
      startDate: {
        precision: "year" as const,
        value: "2020",
      },
    });

    const original = structuredClone(changes);

    expect(() =>
      applyGrowthCareerHistoryChanges(
        history(),
        changes,
      ),
    ).not.toThrow();

    expect(changes).toEqual(original);
  });
});

/* =========================================================
   Revision snapshot construction
========================================================= */

describe("Career history revision snapshots", () => {
  it.each(["recorded", "voided"] as const)(
    "extracts a complete %s snapshot",
    (status) => {
      const stored = history({ status });

      const result =
        createGrowthCareerHistorySnapshot(stored);

      expect(result).toEqual(snapshot({ status }));

      expect(
        growthCareerHistorySnapshotSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    },
  );

  it.each(controlledFields)(
    "excludes controlled metadata %s",
    (field) => {
      const result =
        createGrowthCareerHistorySnapshot(
          history(),
        );

      expect(result).not.toHaveProperty(field);
    },
  );

  it.each(optionalFields)(
    "omits absent optional field %s",
    (field) => {
      const result =
        createGrowthCareerHistorySnapshot(
          minimalHistory(),
        );

      expect(result).not.toHaveProperty(field);
    },
  );

  it.each(optionalFields)(
    "omits explicitly undefined field %s",
    (field) => {
      const stored = history({
        [field]: undefined,
      });

      const result =
        createGrowthCareerHistorySnapshot(stored);

      expect(result).not.toHaveProperty(field);
    },
  );

  it.each(nestedFields)(
    "isolates snapshot field %s",
    (field) => {
      const stored = history();

      const result =
        createGrowthCareerHistorySnapshot(stored);

      expect(result[field]).toEqual(stored[field]);
      expect(result[field]).not.toBe(stored[field]);
    },
  );

  it("excludes unexpected runtime metadata", () => {
    const stored = {
      ...history(),
      operationId: "operation-1",
      reason: "Correction reason",
      recordedAt: UPDATED_AT,
      action: "corrected",
      previousRevisionId: "revision-2",
      futureMetadata: {
        internal: true,
      },
    };

    const result =
      createGrowthCareerHistorySnapshot(stored);

    expect(result).toEqual(snapshot());
  });

  it("extracts a valid minimal snapshot", () => {
    const result =
      createGrowthCareerHistorySnapshot(
        minimalHistory(),
      );

    expect(result).toEqual({
      title: "Developer",
      experienceType: "employment",
      isCurrent: false,
      directionIds: [],
      roleIds: [],
      skillIds: [],
      tagIds: [],
      status: "recorded",
    });

    expect(
      growthCareerHistorySnapshotSchema.safeParse(
        result,
      ).success,
    ).toBe(true);
  });

  it("preserves previous snapshots after later corrections", () => {
    const stored = history();

    const previous =
      createGrowthCareerHistorySnapshot(stored);

    const { candidate } =
      applyGrowthCareerHistoryChanges(
        stored,
        {
          title: "Senior Developer",
          skillIds: ["skill-3"],
          notes: null,
        },
      );

    const next =
      createGrowthCareerHistorySnapshot(candidate);

    expect(previous).toEqual(snapshot());

    expect(next.title).toBe("Senior Developer");
    expect(next.skillIds).toEqual(["skill-3"]);
    expect(next).not.toHaveProperty("notes");

    expect(previous.skillIds).toEqual([
      "skill-1",
      "skill-2",
    ]);
  });

  it("preserves historical snapshots across lifecycle transitions", () => {
    const recorded = history();

    const originalSnapshot =
      createGrowthCareerHistorySnapshot(recorded);

    const voided =
      voidGrowthCareerHistory(recorded);

    const voidedSnapshot =
      createGrowthCareerHistorySnapshot(voided);

    const restored =
      restoreGrowthCareerHistory(voided);

    const restoredSnapshot =
      createGrowthCareerHistorySnapshot(restored);

    expect(originalSnapshot.status).toBe("recorded");
    expect(voidedSnapshot.status).toBe("voided");
    expect(restoredSnapshot).toEqual(originalSnapshot);

    expect(restoredSnapshot)
      .not.toBe(originalSnapshot);
  });

  it("supports deeply frozen source records", () => {
    const stored = deepFreeze(history());

    expect(
      createGrowthCareerHistorySnapshot(stored),
    ).toEqual(snapshot());
  });
});

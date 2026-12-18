import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  GROWTH_INITIAL_STATUSES,
} from "@/types/growth/lifecycle";

import {
  growthCreateCareerDirectionPayloadSchema,
  growthCareerDirectionChangesSchema,
  growthCreateCareerRolePayloadSchema,
  growthCareerRoleChangesSchema,
  growthCreateCareerHistoryPayloadSchema,
} from "@/lib/validation/growth/careerMutations";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "@/lib/validation/growth/career";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCareerDirectionCandidate,
  createGrowthCareerDirectionUpdateCandidate,
  createGrowthCareerRoleCandidate,
  createGrowthCareerRoleUpdateCandidate,
  createGrowthCareerHistoryCandidates,
} from "./careerCandidates";

/* =========================================================
   Test fixtures
========================================================= */

const USER_ID = "user-001";

const TIMESTAMP =
  "2026-12-17T12:00:00.000Z";

const UPDATED_AT =
  "2026-12-17T13:00:00.000Z";

const context = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

const commonFields = {
  description: "Professional development.",
  notes: "Long-term planning.",
  favorite: true,
  organization: {
    kind: "domain",
    id: "domain-001",
  },
  tagIds: ["tag-002", "tag-001"],
};

function metadata(id: string) {
  return {
    id,
    userId: USER_ID,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: GROWTH_INITIAL_ENTITY_VERSION,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
}

function directionPayload(
  overrides: Record<string, unknown> = {},
) {
  return growthCreateCareerDirectionPayloadSchema.parse({
    title: "Software Engineering",
    ...commonFields,
    motivation: "Develop technical expertise.",
    desiredOutcome: "Become a senior engineer.",
    skillIds: ["skill-002", "skill-001"],
    pathIds: ["path-002", "path-001"],
    targetDate: "2028-12-31",
    ...overrides,
  });
}

function rolePayload(
  overrides: Record<string, unknown> = {},
) {
  return growthCreateCareerRolePayloadSchema.parse({
    title: "Full-Stack Developer",
    ...commonFields,
    responsibilities: "Build reliable applications.",
    qualifications: "Engineering experience.",
    directionIds: ["direction-002", "direction-001"],
    skillRequirements: [
      {
        skillId: "skill-002",
        requiredProficiency: 4,
        notes: "Core requirement.",
      },
      {
        skillId: "skill-001",
        requiredProficiency: 3,
      },
    ],
    ...overrides,
  });
}

function historyPayload(
  overrides: Record<string, unknown> = {},
) {
  return growthCreateCareerHistoryPayloadSchema.parse({
    title: "Software Developer",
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
    description: "Professional experience.",
    responsibilities: "Build applications.",
    accomplishments: "Delivered production systems.",
    notes: "Career development.",
    organization: {
      kind: "domain",
      id: "domain-001",
    },
    directionIds: ["direction-002", "direction-001"],
    roleIds: ["role-002", "role-001"],
    skillIds: ["skill-002", "skill-001"],
    tagIds: ["tag-002", "tag-001"],
    reason: "Initial historical record.",
    ...overrides,
  });
}

function direction() {
  return createGrowthCareerDirectionCandidate(
    context,
    {
      entityId: "direction-001",
      payload: directionPayload(),
    },
  );
}

function role() {
  return createGrowthCareerRoleCandidate(
    context,
    {
      entityId: "role-001",
      payload: rolePayload(),
    },
  );
}

function history(
  payload = historyPayload(),
) {
  return createGrowthCareerHistoryCandidates(
    context,
    {
      entityId: "history-001",
      revisionId: "revision-001",
      operationId: "operation-001",
      payload,
    },
  );
}

/* =========================================================
   Career direction creation
========================================================= */

describe("Career direction creation candidates", () => {
  it("constructs a minimal canonical direction", () => {
    const payload =
      growthCreateCareerDirectionPayloadSchema.parse({
        title: "Software Engineering",
      });

    const candidate =
      createGrowthCareerDirectionCandidate(context, {
        entityId: "direction-001",
        payload,
      });

    expect(candidate).toStrictEqual({
      ...metadata("direction-001"),
      title: "Software Engineering",
      normalizedTitle: "software engineering",
      favorite: false,
      tagIds: [],
      skillIds: [],
      pathIds: [],
      status: GROWTH_INITIAL_STATUSES.careerDirection,
    });

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthCareerDirectionSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("constructs a fully populated direction", () => {
    const payload = directionPayload();

    const candidate =
      createGrowthCareerDirectionCandidate(context, {
        entityId: "direction-001",
        payload,
      });

    expect(candidate).toStrictEqual({
      ...metadata("direction-001"),
      ...payload,
      normalizedTitle: "software engineering",
      status: GROWTH_INITIAL_STATUSES.careerDirection,
    });

    expect(candidate).not.toHaveProperty("archivedAt");

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthCareerDirectionSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("preserves supplied association ordering", () => {
    const candidate = direction();

    expect(candidate.tagIds).toEqual([
      "tag-002",
      "tag-001",
    ]);

    expect(candidate.skillIds).toEqual([
      "skill-002",
      "skill-001",
    ]);

    expect(candidate.pathIds).toEqual([
      "path-002",
      "path-001",
    ]);
  });

  it("isolates mutable payload references", () => {
    const payload = directionPayload();
    const before = structuredClone(payload);

    const candidate =
      createGrowthCareerDirectionCandidate(context, {
        entityId: "direction-001",
        payload,
      });

    candidate.tagIds.push("tag-new");
    candidate.skillIds.push("skill-new");
    candidate.pathIds.push("path-new");

    if (candidate.organization) {
      candidate.organization.id = "domain-new";
    }

    expect(payload).toStrictEqual(before);
  });

  it("constructs deterministic independent candidates", () => {
    const first = direction();
    const second = direction();

    expect(first).toStrictEqual(second);
    expect(first).not.toBe(second);

    expect(first.tagIds).not.toBe(second.tagIds);
    expect(first.skillIds).not.toBe(second.skillIds);
    expect(first.pathIds).not.toBe(second.pathIds);

    expect(first.organization).not.toBe(
      second.organization,
    );
  });
});

/* =========================================================
   Career direction updates
========================================================= */

describe("Career direction update candidates", () => {
  it.each([
    ["title", "Technical Leadership"],
    ["description", "Updated description."],
    ["notes", "Updated notes."],
    ["motivation", "Updated motivation."],
    ["desiredOutcome", "Updated outcome."],
    ["targetDate", "2029-01-01"],
    ["favorite", false],
    ["tagIds", ["tag-new"]],
    ["skillIds", ["skill-new"]],
    ["pathIds", ["path-new"]],
    [
      "organization",
      {
        kind: "category",
        id: "category-new",
      },
    ],
  ] as const)(
    "updates %s without changing unrelated fields",
    (field, value) => {
      const stored = direction();
      const before = structuredClone(stored);

      const changes =
        growthCareerDirectionChangesSchema.parse({
          [field]: value,
        });

      const candidate =
        createGrowthCareerDirectionUpdateCandidate(
          stored,
          changes,
        );

      expect(candidate).toStrictEqual({
        ...before,
        [field]: value,
        ...(field === "title"
          ? {
              normalizedTitle: "technical leadership",
            }
          : {}),
      });

      expect(stored).toStrictEqual(before);

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthCareerDirectionSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it.each([
    "description",
    "notes",
    "organization",
    "motivation",
    "desiredOutcome",
    "targetDate",
  ] as const)(
    "removes optional field %s when explicitly cleared",
    (field) => {
      const stored = direction();

      const changes =
        growthCareerDirectionChangesSchema.parse({
          [field]: null,
        });

      const candidate =
        createGrowthCareerDirectionUpdateCandidate(
          stored,
          changes,
        );

      expect(candidate).not.toHaveProperty(field);
      expect(stored).toHaveProperty(field);

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthCareerDirectionSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it("supports combined clearing and replacement", () => {
    const stored = direction();

    const changes =
      growthCareerDirectionChangesSchema.parse({
        description: null,
        notes: null,
        organization: null,
        motivation: null,
        desiredOutcome: null,
        targetDate: null,
        favorite: false,
        tagIds: [],
        skillIds: [],
        pathIds: [],
      });

    const candidate =
      createGrowthCareerDirectionUpdateCandidate(
        stored,
        changes,
      );

    expect(candidate).toStrictEqual({
      ...metadata("direction-001"),
      title: stored.title,
      normalizedTitle: stored.normalizedTitle,
      status: stored.status,
      favorite: false,
      tagIds: [],
      skillIds: [],
      pathIds: [],
    });
  });

  it("preserves existing metadata and lifecycle status", () => {
    const stored = {
      ...direction(),
      version: 7,
      updatedAt: UPDATED_AT,
      status: "pursuing" as const,
    };

    const candidate =
      createGrowthCareerDirectionUpdateCandidate(
        stored,
        growthCareerDirectionChangesSchema.parse({
          title: "New Direction",
        }),
      );

    expect(candidate).toStrictEqual({
      ...stored,
      title: "New Direction",
      normalizedTitle: "new direction",
    });
  });

  it("preserves explicitly undefined optional fields", () => {
    const stored = direction();

    const candidate =
      createGrowthCareerDirectionUpdateCandidate(
        stored,
        growthCareerDirectionChangesSchema.parse({
          favorite: false,
          description: undefined,
          motivation: undefined,
          organization: undefined,
          targetDate: undefined,
        }),
      );

    expect(candidate).toStrictEqual({
      ...stored,
      favorite: false,
    });
  });

  it("rejects ordinary updates to archived directions", () => {
    const stored = {
      ...direction(),
      updatedAt: UPDATED_AT,
      archivedAt: UPDATED_AT,
    };

    const execute = () =>
      createGrowthCareerDirectionUpdateCandidate(
        stored,
        growthCareerDirectionChangesSchema.parse({
          title: "New Direction",
        }),
      );

    expect(execute).toThrow(GrowthDomainError);

    expect(execute).toThrow(
      expect.objectContaining({
        code: "INVALID_TRANSITION",
      }),
    );
  });

  it("isolates stored and replacement references", () => {
    const stored = direction();

    const changes =
      growthCareerDirectionChangesSchema.parse({
        organization: {
          kind: "category",
          id: "category-new",
        },
        skillIds: ["skill-new"],
      });

    const storedBefore = structuredClone(stored);
    const changesBefore = structuredClone(changes);

    const candidate =
      createGrowthCareerDirectionUpdateCandidate(
        stored,
        changes,
      );

    candidate.tagIds.push("tag-extra");
    candidate.pathIds.push("path-extra");
    candidate.skillIds.push("skill-extra");

    if (candidate.organization) {
      candidate.organization.id = "changed";
    }

    expect(stored).toStrictEqual(storedBefore);
    expect(changes).toStrictEqual(changesBefore);
  });
});

/* =========================================================
   Career role creation
========================================================= */

describe("Career role creation candidates", () => {
  it("constructs a minimal canonical role", () => {
    const payload =
      growthCreateCareerRolePayloadSchema.parse({
        title: "Full-Stack Developer",
      });

    const candidate =
      createGrowthCareerRoleCandidate(context, {
        entityId: "role-001",
        payload,
      });

    expect(candidate).toStrictEqual({
      ...metadata("role-001"),
      title: "Full-Stack Developer",
      normalizedTitle: "full-stack developer",
      favorite: false,
      tagIds: [],
      directionIds: [],
      skillRequirements: [],
    });

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthCareerRoleSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("constructs a fully populated canonical role", () => {
    const payload = rolePayload();

    const candidate =
      createGrowthCareerRoleCandidate(context, {
        entityId: "role-001",
        payload,
      });

    expect(candidate).toStrictEqual({
      ...metadata("role-001"),
      ...payload,
      normalizedTitle: "full-stack developer",
    });

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthCareerRoleSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("preserves requirement ordering and optional notes", () => {
    const candidate = role();

    expect(candidate.skillRequirements).toStrictEqual([
      {
        skillId: "skill-002",
        requiredProficiency: 4,
        notes: "Core requirement.",
      },
      {
        skillId: "skill-001",
        requiredProficiency: 3,
      },
    ]);

    expect(
      candidate.skillRequirements[1],
    ).not.toHaveProperty("notes");
  });

  it("excludes derived readiness information", () => {
    const candidate = role();

    for (const field of [
      "readiness",
      "readinessScore",
      "skillGaps",
      "assessedProficiency",
      "status",
      "archivedAt",
    ]) {
      expect(candidate).not.toHaveProperty(field);
    }

    for (const requirement of candidate.skillRequirements) {
      expect(requirement).not.toHaveProperty(
        "assessedProficiency",
      );

      expect(requirement).not.toHaveProperty("gap");
      expect(requirement).not.toHaveProperty("readiness");
    }
  });

  it("isolates nested payload references", () => {
    const payload = rolePayload();
    const before = structuredClone(payload);

    const candidate =
      createGrowthCareerRoleCandidate(context, {
        entityId: "role-001",
        payload,
      });

    candidate.tagIds.push("tag-new");
    candidate.directionIds.push("direction-new");

    candidate.skillRequirements[0].notes =
      "Changed requirement.";

    candidate.skillRequirements.push({
      skillId: "skill-new",
      requiredProficiency: 2,
    });

    if (candidate.organization) {
      candidate.organization.id = "changed";
    }

    expect(payload).toStrictEqual(before);
  });

  it("constructs deterministic independent candidates", () => {
    const first = role();
    const second = role();

    expect(first).toStrictEqual(second);
    expect(first).not.toBe(second);

    expect(first.skillRequirements).not.toBe(
      second.skillRequirements,
    );

    expect(first.skillRequirements[0]).not.toBe(
      second.skillRequirements[0],
    );
  });
});

/* =========================================================
   Career role updates
========================================================= */

describe("Career role update candidates", () => {
  it.each([
    ["title", "Senior Developer"],
    ["description", "Updated description."],
    ["notes", "Updated notes."],
    ["responsibilities", "Lead development."],
    ["qualifications", "Senior experience."],
    ["favorite", false],
    ["tagIds", ["tag-new"]],
    ["directionIds", ["direction-new"]],
    [
      "organization",
      {
        kind: "category",
        id: "category-new",
      },
    ],
    [
      "skillRequirements",
      [
        {
          skillId: "skill-new",
          requiredProficiency: 5,
        },
      ],
    ],
  ] as const)(
    "updates %s without changing unrelated fields",
    (field, value) => {
      const stored = role();
      const before = structuredClone(stored);

      const candidate =
        createGrowthCareerRoleUpdateCandidate(
          stored,
          growthCareerRoleChangesSchema.parse({
            [field]: value,
          }),
        );

      expect(candidate).toStrictEqual({
        ...before,
        [field]: value,
        ...(field === "title"
          ? {
              normalizedTitle: "senior developer",
            }
          : {}),
      });

      expect(stored).toStrictEqual(before);

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthCareerRoleSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it.each([
    "description",
    "notes",
    "organization",
    "responsibilities",
    "qualifications",
  ] as const)(
    "removes optional field %s when explicitly cleared",
    (field) => {
      const stored = role();

      const candidate =
        createGrowthCareerRoleUpdateCandidate(
          stored,
          growthCareerRoleChangesSchema.parse({
            [field]: null,
          }),
        );

      expect(candidate).not.toHaveProperty(field);
      expect(stored).toHaveProperty(field);

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthCareerRoleSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it("supports combined clearing and replacement", () => {
    const stored = role();

    const candidate =
      createGrowthCareerRoleUpdateCandidate(
        stored,
        growthCareerRoleChangesSchema.parse({
          description: null,
          notes: null,
          organization: null,
          responsibilities: null,
          qualifications: null,
          favorite: false,
          tagIds: [],
          directionIds: [],
          skillRequirements: [],
        }),
      );

    expect(candidate).toStrictEqual({
      ...metadata("role-001"),
      title: stored.title,
      normalizedTitle: stored.normalizedTitle,
      favorite: false,
      tagIds: [],
      directionIds: [],
      skillRequirements: [],
    });
  });

  it("preserves controlled metadata", () => {
    const stored = {
      ...role(),
      version: 9,
      updatedAt: UPDATED_AT,
    };

    const candidate =
      createGrowthCareerRoleUpdateCandidate(
        stored,
        growthCareerRoleChangesSchema.parse({
          favorite: false,
        }),
      );

    expect(candidate).toStrictEqual({
      ...stored,
      favorite: false,
    });
  });

  it("preserves explicitly undefined optional fields", () => {
    const stored = role();

    const candidate =
      createGrowthCareerRoleUpdateCandidate(
        stored,
        growthCareerRoleChangesSchema.parse({
          favorite: false,
          description: undefined,
          responsibilities: undefined,
          qualifications: undefined,
          organization: undefined,
        }),
      );

    expect(candidate).toStrictEqual({
      ...stored,
      favorite: false,
    });
  });

  it("rejects ordinary updates to archived roles", () => {
    const stored = {
      ...role(),
      updatedAt: UPDATED_AT,
      archivedAt: UPDATED_AT,
    };

    const execute = () =>
      createGrowthCareerRoleUpdateCandidate(
        stored,
        growthCareerRoleChangesSchema.parse({
          title: "New Role",
        }),
      );

    expect(execute).toThrow(GrowthDomainError);

    expect(execute).toThrow(
      expect.objectContaining({
        code: "INVALID_TRANSITION",
      }),
    );
  });

  it("isolates stored and replacement references", () => {
    const stored = role();

    const changes =
      growthCareerRoleChangesSchema.parse({
        skillRequirements: [
          {
            skillId: "skill-new",
            requiredProficiency: 3,
            notes: "New requirement.",
          },
        ],
      });

    const storedBefore = structuredClone(stored);
    const changesBefore = structuredClone(changes);

    const candidate =
      createGrowthCareerRoleUpdateCandidate(
        stored,
        changes,
      );

    candidate.tagIds.push("tag-extra");
    candidate.directionIds.push("direction-extra");

    candidate.skillRequirements[0].notes = "Changed.";

    candidate.skillRequirements.push({
      skillId: "skill-extra",
      requiredProficiency: 2,
    });

    if (candidate.organization) {
      candidate.organization.id = "changed";
    }

    expect(stored).toStrictEqual(storedBefore);
    expect(changes).toStrictEqual(changesBefore);
  });
});

/* =========================================================
   Career history creation
========================================================= */

describe("Career history creation candidates", () => {
  it("constructs minimal canonical historical documents", () => {
    const payload =
      growthCreateCareerHistoryPayloadSchema.parse({
        title: "Software Developer",
        experienceType: "employment",
      });

    const { entity, revision } = history(payload);

    const snapshot = {
      title: "Software Developer",
      experienceType: "employment",
      isCurrent: false,
      directionIds: [],
      roleIds: [],
      skillIds: [],
      tagIds: [],
      status: "recorded",
    };

    expect(entity).toStrictEqual({
      ...metadata("history-001"),
      ...snapshot,
      currentRevisionId: "revision-001",
      revisionNumber: 1,
    });

    expect(revision).toMatchObject({
      id: "revision-001",
      userId: USER_ID,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      entityType: "career-history",
      entityId: "history-001",
      operationId: "operation-001",
      recordedAt: TIMESTAMP,
      action: "created",
      revisionNumber: 1,
    });

    expect(revision.snapshot).toStrictEqual(snapshot);

    expect(revision).not.toHaveProperty(
      "previousRevisionId",
    );

    expect(
      parseCanonicalGrowthDocument(
        entity,
        growthCareerHistorySchema,
      ),
    ).toStrictEqual(entity);

    expect(
      parseCanonicalGrowthDocument(
        revision,
        growthCareerHistoryRevisionSchema,
      ),
    ).toStrictEqual(revision);
  });

  it("constructs fully populated canonical documents", () => {
    const payload = historyPayload();
    const { entity, revision } = history(payload);

    const { reason, ...fields } = payload;

    const expectedSnapshot = {
      ...fields,
      status: "recorded",
    };

    expect(entity).toStrictEqual({
      ...metadata("history-001"),
      ...expectedSnapshot,
      currentRevisionId: "revision-001",
      revisionNumber: 1,
    });

    expect(revision.snapshot).toStrictEqual(
      expectedSnapshot,
    );

    expect(revision.reason).toBe(reason);

    expect(entity).not.toHaveProperty("reason");

    expect(revision.snapshot).not.toHaveProperty(
      "reason",
    );

    expect(
      parseCanonicalGrowthDocument(
        entity,
        growthCareerHistorySchema,
      ),
    ).toStrictEqual(entity);

    expect(
      parseCanonicalGrowthDocument(
        revision,
        growthCareerHistoryRevisionSchema,
      ),
    ).toStrictEqual(revision);
  });

  it("preserves supported date precision", () => {
    const { entity, revision } = history();

    expect(entity.startDate).toStrictEqual({
      precision: "month",
      value: "2022-05",
    });

    expect(entity.endDate).toStrictEqual({
      precision: "day",
      value: "2025-09-01",
    });

    expect(revision.snapshot.startDate).toStrictEqual(
      entity.startDate,
    );

    expect(revision.snapshot.endDate).toStrictEqual(
      entity.endDate,
    );
  });

  it("omits unknown dates", () => {
    const { entity, revision } = history(
      historyPayload({
        startDate: undefined,
        endDate: undefined,
      }),
    );

    for (const document of [
      entity,
      revision.snapshot,
    ]) {
      expect(document).not.toHaveProperty("startDate");
      expect(document).not.toHaveProperty("endDate");
    }
  });

  it("supports current employment without an end date", () => {
    const { entity, revision } = history(
      historyPayload({
        isCurrent: true,
        endDate: undefined,
      }),
    );

    expect(entity.isCurrent).toBe(true);
    expect(revision.snapshot.isCurrent).toBe(true);

    expect(entity).not.toHaveProperty("endDate");

    expect(revision.snapshot).not.toHaveProperty(
      "endDate",
    );
  });

  it("isolates the entity, revision and creation payload", () => {
    const payload = historyPayload();
    const before = structuredClone(payload);

    const { entity, revision } = history(payload);

    const revisionBefore = structuredClone(revision);

    entity.directionIds.push("direction-new");
    entity.roleIds.push("role-new");
    entity.skillIds.push("skill-new");
    entity.tagIds.push("tag-new");

    if (entity.organization) {
      entity.organization.id = "changed";
    }

    if (entity.startDate) {
      entity.startDate.value = "2023-06";
    }

    expect(payload).toStrictEqual(before);
    expect(revision).toStrictEqual(revisionBefore);

    const entityBefore = structuredClone(entity);

    revision.snapshot.directionIds.push("direction-extra");
    revision.snapshot.roleIds.push("role-extra");
    revision.snapshot.skillIds.push("skill-extra");
    revision.snapshot.tagIds.push("tag-extra");

    expect(payload).toStrictEqual(before);
    expect(entity).toStrictEqual(entityBefore);
  });

  it("constructs deterministic independent documents", () => {
    const first = history();
    const second = history();

    expect(first).toStrictEqual(second);

    expect(first.entity).not.toBe(second.entity);
    expect(first.revision).not.toBe(second.revision);

    expect(first.revision.snapshot).not.toBe(
      second.revision.snapshot,
    );

    expect(first.entity.directionIds).not.toBe(
      first.revision.snapshot.directionIds,
    );

    expect(first.entity.organization).not.toBe(
      first.revision.snapshot.organization,
    );

    expect(first.entity.startDate).not.toBe(
      first.revision.snapshot.startDate,
    );
  });
});

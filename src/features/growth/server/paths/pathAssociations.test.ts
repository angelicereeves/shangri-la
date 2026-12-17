import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("../associationValidation", () => ({
  assertGrowthOrganizationAssociations: vi.fn(),
  assertGrowthAssociatedSkills: vi.fn(),
}));

vi.mock("../entityPersistence", () => ({
  loadGrowthEntity: vi.fn(),
}));

import { COLLECTIONS } from "@/config/database";

import {
  growthLearningItemSchema,
} from "@/lib/validation/growth/learning";

import {
  growthPracticeSessionSchema,
} from "@/lib/validation/growth/practice";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthOrganizationAssociations,
  assertGrowthAssociatedSkills,
} from "../associationValidation";

import {
  loadGrowthEntity,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  assertGrowthPathAssociations,
  assertGrowthPathStepAssociations,
} from "./pathAssociations";

import type {
  GrowthPathAssociationFields,
  GrowthPathStepAssociationFields,
} from "./pathAssociations";

/* =========================================================
   Test fixtures
========================================================= */

const context = {
  userId: "user-1",
  timestamp: "2026-12-17T10:00:00.000Z",
  database: {},
  transaction: {},
} as GrowthPersistenceContext;

const organizationMock = vi.mocked(
  assertGrowthOrganizationAssociations,
);

const skillsMock = vi.mocked(
  assertGrowthAssociatedSkills,
);

const loadMock = vi.mocked(loadGrowthEntity);

function createPathAssociations(
  overrides: Partial<GrowthPathAssociationFields> = {},
): GrowthPathAssociationFields {
  return {
    tagIds: [],
    skillIds: [],
    ...overrides,
  };
}

function createStepAssociations(
  overrides: Partial<GrowthPathStepAssociationFields> = {},
): GrowthPathStepAssociationFields {
  return {
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  };
}

function mockLoadedEntity(
  status = "recorded",
) {
  return {
    reference: {},
    entity: {
      status,
    },
  } as unknown as Awaited<
    ReturnType<typeof loadGrowthEntity>
  >;
}

beforeEach(() => {
  vi.resetAllMocks();

  organizationMock.mockResolvedValue(undefined);
  skillsMock.mockResolvedValue(undefined);
  loadMock.mockResolvedValue(mockLoadedEntity());
});

/* =========================================================
   Path association orchestration
========================================================= */

describe("Development path association validation", () => {
  it("delegates organization and skill validation", async () => {
    const candidate = createPathAssociations({
      organization: {
        kind: "domain",
        id: "domain-1",
      },
      tagIds: ["tag-1"],
      skillIds: ["skill-1"],
    });

    await assertGrowthPathAssociations(
      context,
      candidate,
    );

    expect(organizationMock).toHaveBeenCalledExactlyOnceWith(
      context,
      candidate,
      undefined,
    );

    expect(skillsMock).toHaveBeenCalledExactlyOnceWith(
      context,
      candidate.skillIds,
      undefined,
    );

    expect(loadMock).not.toHaveBeenCalled();
  });

  it("forwards authoritative previous associations", async () => {
    const previous = createPathAssociations({
      tagIds: ["tag-1"],
      skillIds: ["skill-1"],
    });

    const candidate = createPathAssociations({
      tagIds: ["tag-1", "tag-2"],
      skillIds: ["skill-1", "skill-2"],
    });

    await assertGrowthPathAssociations(
      context,
      candidate,
      previous,
    );

    expect(organizationMock).toHaveBeenCalledExactlyOnceWith(
      context,
      candidate,
      previous,
    );

    expect(skillsMock).toHaveBeenCalledExactlyOnceWith(
      context,
      candidate.skillIds,
      previous.skillIds,
    );
  });

  it("validates organization before skills", async () => {
    await assertGrowthPathAssociations(
      context,
      createPathAssociations(),
    );

    expect(
      organizationMock.mock.invocationCallOrder[0],
    ).toBeLessThan(
      skillsMock.mock.invocationCallOrder[0],
    );
  });

  it("stops when organization validation fails", async () => {
    const error = new GrowthDomainError(
      "REFERENCE_ARCHIVED",
      "Organization is archived.",
    );

    organizationMock.mockRejectedValueOnce(error);

    await expect(
      assertGrowthPathAssociations(
        context,
        createPathAssociations(),
      ),
    ).rejects.toBe(error);

    expect(skillsMock).not.toHaveBeenCalled();
    expect(loadMock).not.toHaveBeenCalled();
  });

  it("preserves skill validation errors", async () => {
    const error = new GrowthDomainError(
      "REFERENCE_NOT_FOUND",
      "Skill does not exist.",
    );

    skillsMock.mockRejectedValueOnce(error);

    await expect(
      assertGrowthPathAssociations(
        context,
        createPathAssociations(),
      ),
    ).rejects.toBe(error);
  });
});

/* =========================================================
   Step association orchestration
========================================================= */

describe("Development path step association validation", () => {
  it("accepts empty associations without entity reads", async () => {
    await assertGrowthPathStepAssociations(
      context,
      createStepAssociations(),
    );

    expect(skillsMock).toHaveBeenCalledExactlyOnceWith(
      context,
      [],
      undefined,
    );

    expect(organizationMock).not.toHaveBeenCalled();
    expect(loadMock).not.toHaveBeenCalled();
  });

  it("validates all newly introduced association types", async () => {
    const candidate = createStepAssociations({
      skillIds: ["skill-1"],
      learningItemIds: ["learning-1"],
      practiceSessionIds: ["practice-1"],
    });

    await assertGrowthPathStepAssociations(
      context,
      candidate,
    );

    expect(skillsMock).toHaveBeenCalledExactlyOnceWith(
      context,
      ["skill-1"],
      undefined,
    );

    expect(loadMock).toHaveBeenCalledTimes(2);

    expect(loadMock).toHaveBeenNthCalledWith(
      1,
      context,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      "learning-1",
      growthLearningItemSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );

    expect(loadMock).toHaveBeenNthCalledWith(
      2,
      context,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      "practice-1",
      growthPracticeSessionSchema,
      {
        purpose: "reference",
        archive: "any",
      },
    );

    expect(
      skillsMock.mock.invocationCallOrder[0],
    ).toBeLessThan(
      loadMock.mock.invocationCallOrder[0],
    );

    expect(organizationMock).not.toHaveBeenCalled();
  });

  it("forwards previous skill associations", async () => {
    await assertGrowthPathStepAssociations(
      context,
      createStepAssociations({
        skillIds: ["skill-1", "skill-2"],
      }),
      createStepAssociations({
        skillIds: ["skill-1"],
      }),
    );

    expect(skillsMock).toHaveBeenCalledExactlyOnceWith(
      context,
      ["skill-1", "skill-2"],
      ["skill-1"],
    );
  });

  it("stops before reference reads when skills fail", async () => {
    const error = new GrowthDomainError(
      "REFERENCE_NOT_FOUND",
      "Skill does not exist.",
    );

    skillsMock.mockRejectedValueOnce(error);

    await expect(
      assertGrowthPathStepAssociations(
        context,
        createStepAssociations({
          learningItemIds: ["learning-1"],
          practiceSessionIds: ["practice-1"],
        }),
      ),
    ).rejects.toBe(error);

    expect(loadMock).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Association delta semantics
========================================================= */

describe("Development path step association deltas", () => {
  it.each([
    {
      name: "unchanged",
      previous: ["entity-1", "entity-2"],
      candidate: ["entity-1", "entity-2"],
    },
    {
      name: "reordered",
      previous: ["entity-1", "entity-2"],
      candidate: ["entity-2", "entity-1"],
    },
    {
      name: "partially removed",
      previous: ["entity-1", "entity-2"],
      candidate: ["entity-2"],
    },
    {
      name: "completely removed",
      previous: ["entity-1", "entity-2"],
      candidate: [],
    },
    {
      name: "empty",
      previous: [],
      candidate: [],
    },
  ])(
    "does not resolve $name learning or practice associations",
    async ({ previous, candidate }) => {
      await assertGrowthPathStepAssociations(
        context,
        createStepAssociations({
          learningItemIds: candidate,
          practiceSessionIds: candidate,
        }),
        createStepAssociations({
          learningItemIds: previous,
          practiceSessionIds: previous,
        }),
      );

      expect(loadMock).not.toHaveBeenCalled();
    },
  );

  it("resolves only newly introduced references", async () => {
    await assertGrowthPathStepAssociations(
      context,
      createStepAssociations({
        learningItemIds: [
          "learning-2",
          "learning-3",
        ],
        practiceSessionIds: [
          "practice-2",
          "practice-3",
        ],
      }),
      createStepAssociations({
        learningItemIds: [
          "learning-1",
          "learning-2",
        ],
        practiceSessionIds: [
          "practice-1",
          "practice-2",
        ],
      }),
    );

    expect(loadMock).toHaveBeenCalledTimes(2);

    expect(loadMock.mock.calls.map(
      (call) => call[2],
    )).toEqual([
      "learning-3",
      "practice-3",
    ]);
  });

  it("keeps learning and practice identities independent", async () => {
    await assertGrowthPathStepAssociations(
      context,
      createStepAssociations({
        learningItemIds: ["shared-id"],
        practiceSessionIds: ["shared-id"],
      }),
      createStepAssociations({
        learningItemIds: ["shared-id"],
      }),
    );

    expect(loadMock).toHaveBeenCalledExactlyOnceWith(
      context,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      "shared-id",
      growthPracticeSessionSchema,
      {
        purpose: "reference",
        archive: "any",
      },
    );
  });

  it("resolves references in deterministic candidate order", async () => {
    await assertGrowthPathStepAssociations(
      context,
      createStepAssociations({
        learningItemIds: ["learning-2", "learning-1"],
        practiceSessionIds: ["practice-2", "practice-1"],
      }),
    );

    expect(loadMock.mock.calls.map(
      (call) => call[2],
    )).toEqual([
      "learning-2",
      "learning-1",
      "practice-2",
      "practice-1",
    ]);
  });
});

/* =========================================================
   Practice lifecycle eligibility
========================================================= */

describe("Development path practice association eligibility", () => {
  it("rejects newly associated voided practice sessions", async () => {
    loadMock.mockResolvedValueOnce(
      mockLoadedEntity("voided"),
    );

    await expect(
      assertGrowthPathStepAssociations(
        context,
        createStepAssociations({
          practiceSessionIds: ["practice-1"],
        }),
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
  });

  it("preserves retained practice associations without resolving them", async () => {
    loadMock.mockResolvedValue(
      mockLoadedEntity("voided"),
    );

    const associations = createStepAssociations({
      practiceSessionIds: ["practice-1"],
    });

    await assertGrowthPathStepAssociations(
      context,
      associations,
      associations,
    );

    expect(loadMock).not.toHaveBeenCalled();
  });

  it("rejects reintroduction of a previously removed voided session", async () => {
    loadMock.mockResolvedValueOnce(
      mockLoadedEntity("voided"),
    );

    await expect(
      assertGrowthPathStepAssociations(
        context,
        createStepAssociations({
          practiceSessionIds: ["practice-1"],
        }),
        createStepAssociations(),
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
  });

  it("stops after encountering a voided session", async () => {
    loadMock
      .mockResolvedValueOnce(mockLoadedEntity())
      .mockResolvedValueOnce(mockLoadedEntity("voided"));

    await expect(
      assertGrowthPathStepAssociations(
        context,
        createStepAssociations({
          practiceSessionIds: [
            "practice-1",
            "practice-2",
            "practice-3",
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(loadMock).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Reference failure propagation
========================================================= */

describe("Development path association failure propagation", () => {
  it.each([
    "REFERENCE_NOT_FOUND",
    "REFERENCE_ARCHIVED",
    "INTEGRITY_ERROR",
    "TEMPORARILY_UNAVAILABLE",
  ] as const)(
    "preserves learning reference error %s",
    async (code) => {
      const error = new GrowthDomainError(
        code,
        "Reference validation failed.",
      );

      loadMock.mockRejectedValueOnce(error);

      await expect(
        assertGrowthPathStepAssociations(
          context,
          createStepAssociations({
            learningItemIds: [
              "learning-1",
              "learning-2",
            ],
            practiceSessionIds: ["practice-1"],
          }),
        ),
      ).rejects.toBe(error);

      expect(loadMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    "REFERENCE_NOT_FOUND",
    "INTEGRITY_ERROR",
    "TEMPORARILY_UNAVAILABLE",
  ] as const)(
    "preserves practice reference error %s",
    async (code) => {
      const error = new GrowthDomainError(
        code,
        "Reference validation failed.",
      );

      loadMock.mockRejectedValueOnce(error);

      await expect(
        assertGrowthPathStepAssociations(
          context,
          createStepAssociations({
            practiceSessionIds: [
              "practice-1",
              "practice-2",
            ],
          }),
        ),
      ).rejects.toBe(error);

      expect(loadMock).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves unexpected persistence failures", async () => {
    const error = new Error(
      "Transaction read failed.",
    );

    loadMock.mockRejectedValueOnce(error);

    await expect(
      assertGrowthPathStepAssociations(
        context,
        createStepAssociations({
          learningItemIds: ["learning-1"],
        }),
      ),
    ).rejects.toBe(error);
  });
});

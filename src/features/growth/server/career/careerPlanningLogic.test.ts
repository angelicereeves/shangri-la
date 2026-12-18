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
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
} from "@/types/growth/lifecycle";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthCareerPlanningActive,
  assertGrowthCareerPlanningArchived,
  applyGrowthCareerDirectionStatus,
  createGrowthCareerPlanningLifecycleCandidate,
} from "./careerPlanningLogic";

import type {
  GrowthCareerPlanningTransition,
} from "./careerPlanningLogic";

/* =========================================================
   Test fixtures
========================================================= */

const CREATED_AT = "2026-12-17T08:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";
const ARCHIVED_AT = "2026-12-17T09:00:00.000Z";
const MUTATION_AT = "2026-12-17T12:00:00.000Z";

const statuses = GROWTH_CAREER_DIRECTION_STATUSES;

function direction(
  overrides: Partial<GrowthCareerDirection> = {},
): GrowthCareerDirection {
  return {
    id: "direction-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 3,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Software Engineering",
    normalizedTitle: "software engineering",
    description: "Professional development direction.",
    motivation: "Develop technical expertise.",
    desiredOutcome: "Become a senior engineer.",
    notes: "Long-term planning.",
    favorite: true,
    organization: {
      kind: "domain",
      id: "domain-1",
    },
    tagIds: ["tag-1", "tag-2"],
    skillIds: ["skill-1", "skill-2"],
    pathIds: ["path-1"],
    targetDate: "2028-12-31",
    status: "exploring",
    ...overrides,
  };
}

function role(
  overrides: Partial<GrowthCareerRole> = {},
): GrowthCareerRole {
  return {
    id: "role-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 5,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Full-Stack Developer",
    normalizedTitle: "full-stack developer",
    description: "Full-stack engineering role.",
    responsibilities: "Build reliable applications.",
    qualifications: "Software engineering experience.",
    notes: "Target role.",
    favorite: false,
    organization: {
      kind: "category",
      id: "category-1",
    },
    tagIds: ["tag-1"],
    directionIds: ["direction-1"],
    skillRequirements: [
      {
        skillId: "skill-1",
        requiredProficiency: 4,
        notes: "Core technical requirement.",
      },
      {
        skillId: "skill-2",
        requiredProficiency: 3,
      },
    ],
    ...overrides,
  };
}

function expectDomainError(
  execute: () => unknown,
  code: "INVALID_TRANSITION" | "INTEGRITY_ERROR",
): void {
  expect(execute).toThrow(GrowthDomainError);

  expect(execute).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Planning entity restrictions
========================================================= */

describe("Career planning entity restrictions", () => {
  const fixtures = [
    ["direction", direction()],
    ["role", role()],
  ] as const;

  it.each(fixtures)(
    "accepts active %s entities",
    (_, entity) => {
      expect(() =>
        assertGrowthCareerPlanningActive(entity),
      ).not.toThrow();
    },
  );

  it.each(fixtures)(
    "rejects archived %s entities as active",
    (_, entity) => {
      expectDomainError(
        () =>
          assertGrowthCareerPlanningActive({
            ...entity,
            archivedAt: ARCHIVED_AT,
          }),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each(fixtures)(
    "accepts archived %s entities",
    (_, entity) => {
      expect(() =>
        assertGrowthCareerPlanningArchived({
          ...entity,
          archivedAt: ARCHIVED_AT,
        }),
      ).not.toThrow();
    },
  );

  it.each(fixtures)(
    "rejects active %s entities as archived",
    (_, entity) => {
      expectDomainError(
        () =>
          assertGrowthCareerPlanningArchived(entity),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each(statuses)(
    "treats direction status %s independently of archive state",
    (status) => {
      expect(() =>
        assertGrowthCareerPlanningActive(
          direction({ status }),
        ),
      ).not.toThrow();

      expect(() =>
        assertGrowthCareerPlanningArchived(
          direction({
            status,
            archivedAt: ARCHIVED_AT,
          }),
        ),
      ).not.toThrow();
    },
  );
});

/* =========================================================
   Complete direction status transition matrix
========================================================= */

describe("Career direction status transitions", () => {
  const transitions = statuses.flatMap((from) =>
    statuses.map((to) => ({ from, to })),
  );

  it.each(transitions)(
    "allows $from to $to on an active direction",
    ({ from, to }) => {
      const stored = direction({ status: from });
      const original = structuredClone(stored);

      const result =
        applyGrowthCareerDirectionStatus(
          stored,
          to,
        );

      expect(result.changed).toBe(from !== to);

      expect(result.candidate).toEqual({
        ...original,
        status: to,
      });

      expect(stored).toEqual(original);

      expect(result.candidate).not.toBe(stored);
    },
  );

  it.each(transitions)(
    "rejects $from to $to on an archived direction",
    ({ from, to }) => {
      const stored = direction({
        status: from,
        archivedAt: ARCHIVED_AT,
      });

      const original = structuredClone(stored);

      expectDomainError(
        () =>
          applyGrowthCareerDirectionStatus(
            stored,
            to,
          ),
        "INVALID_TRANSITION",
      );

      expect(stored).toEqual(original);
    },
  );

  it.each(transitions)(
    "preserves controlled metadata for $from to $to",
    ({ from, to }) => {
      const stored = direction({ status: from });

      const { candidate } =
        applyGrowthCareerDirectionStatus(
          stored,
          to,
        );

      expect(candidate.id).toBe(stored.id);
      expect(candidate.userId).toBe(stored.userId);

      expect(candidate.schemaVersion).toBe(
        stored.schemaVersion,
      );

      expect(candidate.version).toBe(stored.version);

      expect(candidate.createdAt).toBe(
        stored.createdAt,
      );

      expect(candidate.updatedAt).toBe(
        stored.updatedAt,
      );
    },
  );

  it.each(statuses)(
    "isolates nested candidate data for status %s",
    (status) => {
      const stored = direction();

      const { candidate } =
        applyGrowthCareerDirectionStatus(
          stored,
          status,
        );

      expect(candidate.tagIds).not.toBe(
        stored.tagIds,
      );

      expect(candidate.skillIds).not.toBe(
        stored.skillIds,
      );

      expect(candidate.pathIds).not.toBe(
        stored.pathIds,
      );

      expect(candidate.organization).not.toBe(
        stored.organization,
      );

      candidate.tagIds.push("new-tag");
      candidate.skillIds.push("new-skill");
      candidate.pathIds.push("new-path");

      expect(stored.tagIds).toEqual([
        "tag-1",
        "tag-2",
      ]);

      expect(stored.skillIds).toEqual([
        "skill-1",
        "skill-2",
      ]);

      expect(stored.pathIds).toEqual([
        "path-1",
      ]);
    },
  );

  it("supports frozen authoritative input", () => {
    const stored = direction();

    Object.freeze(stored.tagIds);
    Object.freeze(stored.skillIds);
    Object.freeze(stored.pathIds);
    Object.freeze(stored.organization);
    Object.freeze(stored);

    const result =
      applyGrowthCareerDirectionStatus(
        stored,
        "achieved",
      );

    expect(result.changed).toBe(true);
    expect(result.candidate.status).toBe("achieved");
    expect(stored.status).toBe("exploring");
  });
});

/* =========================================================
   Direction archive and restoration
========================================================= */

describe("Career direction lifecycle candidates", () => {
  it.each(statuses)(
    "archives a direction with status %s",
    (status) => {
      const stored = direction({ status });
      const original = structuredClone(stored);

      const candidate =
        createGrowthCareerPlanningLifecycleCandidate(
          stored,
          "archive",
          MUTATION_AT,
        );

      expect(candidate).toEqual({
        ...original,
        archivedAt: MUTATION_AT,
      });

      expect(stored).toEqual(original);
      expect(candidate).not.toBe(stored);
    },
  );

  it.each(statuses)(
    "restores a direction with status %s",
    (status) => {
      const stored = direction({
        status,
        archivedAt: ARCHIVED_AT,
      });

      const original = structuredClone(stored);

      const candidate =
        createGrowthCareerPlanningLifecycleCandidate(
          stored,
          "restore",
          MUTATION_AT,
        );

      expect(candidate).toEqual(
        direction({ status }),
      );

      expect(candidate).not.toHaveProperty(
        "archivedAt",
      );

      expect(stored).toEqual(original);
    },
  );

  it.each(statuses)(
    "rejects repeated archive for status %s",
    (status) => {
      const stored = direction({
        status,
        archivedAt: ARCHIVED_AT,
      });

      expectDomainError(
        () =>
          createGrowthCareerPlanningLifecycleCandidate(
            stored,
            "archive",
            MUTATION_AT,
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each(statuses)(
    "rejects restoration of an active direction with status %s",
    (status) => {
      expectDomainError(
        () =>
          createGrowthCareerPlanningLifecycleCandidate(
            direction({ status }),
            "restore",
            MUTATION_AT,
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each(statuses)(
    "preserves all domain fields through an archive/restore cycle for %s",
    (status) => {
      const stored = direction({ status });

      const archived =
        createGrowthCareerPlanningLifecycleCandidate(
          stored,
          "archive",
          MUTATION_AT,
        );

      const restored =
        createGrowthCareerPlanningLifecycleCandidate(
          archived,
          "restore",
          MUTATION_AT,
        );

      expect(restored).toEqual(stored);
      expect(restored).not.toBe(stored);

      expect(archived.archivedAt).toBe(
        MUTATION_AT,
      );
    },
  );
});

/* =========================================================
   Role archive and restoration
========================================================= */

describe("Career role lifecycle candidates", () => {
  it("archives a role without changing its domain fields", () => {
    const stored = role();
    const original = structuredClone(stored);

    const candidate =
      createGrowthCareerPlanningLifecycleCandidate(
        stored,
        "archive",
        MUTATION_AT,
      );

    expect(candidate).toEqual({
      ...original,
      archivedAt: MUTATION_AT,
    });

    expect(stored).toEqual(original);
  });

  it("restores a role without resetting skill requirements", () => {
    const stored = role({
      archivedAt: ARCHIVED_AT,
    });

    const candidate =
      createGrowthCareerPlanningLifecycleCandidate(
        stored,
        "restore",
        MUTATION_AT,
      );

    expect(candidate).toEqual(role());

    expect(candidate).not.toHaveProperty(
      "archivedAt",
    );

    expect(stored.archivedAt).toBe(ARCHIVED_AT);
  });

  it("rejects repeated role archive", () => {
    expectDomainError(
      () =>
        createGrowthCareerPlanningLifecycleCandidate(
          role({ archivedAt: ARCHIVED_AT }),
          "archive",
          MUTATION_AT,
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects restoration of an active role", () => {
    expectDomainError(
      () =>
        createGrowthCareerPlanningLifecycleCandidate(
          role(),
          "restore",
          MUTATION_AT,
        ),
      "INVALID_TRANSITION",
    );
  });

  it("preserves all role fields through an archive/restore cycle", () => {
    const stored = role();

    const archived =
      createGrowthCareerPlanningLifecycleCandidate(
        stored,
        "archive",
        MUTATION_AT,
      );

    const restored =
      createGrowthCareerPlanningLifecycleCandidate(
        archived,
        "restore",
        MUTATION_AT,
      );

    expect(restored).toEqual(stored);
    expect(restored).not.toBe(stored);
  });

  it.each(["archive", "restore"] as const)(
    "isolates nested role data during %s",
    (transition) => {
      const stored =
        transition === "archive"
          ? role()
          : role({ archivedAt: ARCHIVED_AT });

      const original = structuredClone(stored);

      const candidate =
        createGrowthCareerPlanningLifecycleCandidate(
          stored,
          transition,
          MUTATION_AT,
        );

      expect(candidate.skillRequirements).not.toBe(
        stored.skillRequirements,
      );

      expect(candidate.skillRequirements[0]).not.toBe(
        stored.skillRequirements[0],
      );

      expect(candidate.directionIds).not.toBe(
        stored.directionIds,
      );

      expect(candidate.tagIds).not.toBe(
        stored.tagIds,
      );

      expect(candidate.organization).not.toBe(
        stored.organization,
      );

      candidate.skillRequirements[0]!
        .requiredProficiency = 1;

      candidate.directionIds.push("new-direction");
      candidate.tagIds.push("new-tag");

      expect(stored).toEqual(original);
    },
  );

  it.each(["archive", "restore"] as const)(
    "supports frozen role input during %s",
    (transition) => {
      const stored =
        transition === "archive"
          ? role()
          : role({ archivedAt: ARCHIVED_AT });

      for (const requirement of stored.skillRequirements) {
        Object.freeze(requirement);
      }

      Object.freeze(stored.skillRequirements);
      Object.freeze(stored.directionIds);
      Object.freeze(stored.tagIds);
      Object.freeze(stored.organization);
      Object.freeze(stored);

      expect(() =>
        createGrowthCareerPlanningLifecycleCandidate(
          stored,
          transition,
          MUTATION_AT,
        ),
      ).not.toThrow();
    },
  );
});

/* =========================================================
   Lifecycle operation integrity
========================================================= */

describe("Career planning lifecycle operation integrity", () => {
  const invalidTransitions = [
    undefined,
    null,
    true,
    false,
    0,
    1,
    "",
    "ARCHIVE",
    "RESTORE",
    "delete",
    "update",
    "void",
    "constructor",
    "__proto__",
    {},
    [],
  ];

  const fixtures = [
    ["active direction", direction()],
    [
      "archived direction",
      direction({ archivedAt: ARCHIVED_AT }),
    ],
    ["active role", role()],
    [
      "archived role",
      role({ archivedAt: ARCHIVED_AT }),
    ],
  ] as const;

  const cases = fixtures.flatMap(
    ([label, entity]) =>
      invalidTransitions.map((transition, index) => ({
        label,
        entity,
        transition,
        index,
      })),
  );

  it.each(cases)(
    "rejects invalid transition $index for $label",
    ({ entity, transition }) => {
      const original = structuredClone(entity);

      expectDomainError(
        () =>
          createGrowthCareerPlanningLifecycleCandidate(
            entity,
            transition as GrowthCareerPlanningTransition,
            MUTATION_AT,
          ),
        "INTEGRITY_ERROR",
      );

      expect(entity).toEqual(original);
    },
  );
});

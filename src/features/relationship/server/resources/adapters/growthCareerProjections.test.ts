import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
} from "@/types/growth/lifecycle";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  projectGrowthCareerDirection,
  projectGrowthCareerRole,
} from "./growthCareerProjections";

const timestamp = "2026-12-28T12:00:00.000Z";

const assessedLevel =
  GROWTH_ASSESSED_PROFICIENCY_LEVELS[0];

function makeDirection(
  overrides: Partial<GrowthCareerDirection> = {},
): GrowthCareerDirection {
  return growthCareerDirectionSchema.parse({
    id: "direction-development",
    userId: "private-owner",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 4,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Software development",
    normalizedTitle:
      normalizeGrowthText("Software development"),

    description: "Build a technical career",

    notes: "private-direction-notes",
    motivation: "private-direction-motivation",
    desiredOutcome: "private-desired-outcome",

    favorite: true,

    organization: {
      kind: "domain",
      id: "private-domain",
    },

    tagIds: ["private-tag"],

    status: "pursuing",

    skillIds: ["private-skill"],
    pathIds: ["private-path"],

    targetDate: "2027-06-01",

    ...overrides,
  });
}

function makeRole(
  overrides: Partial<GrowthCareerRole> = {},
): GrowthCareerRole {
  return growthCareerRoleSchema.parse({
    id: "role-developer",
    userId: "private-owner",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 6,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Full-stack developer",
    normalizedTitle:
      normalizeGrowthText("Full-stack developer"),

    description: "Develop web applications",

    notes: "private-role-notes",
    responsibilities: "private-responsibilities",
    qualifications: "private-qualifications",

    favorite: true,

    organization: {
      kind: "category",
      id: "private-category",
    },

    tagIds: ["private-tag"],

    directionIds: ["private-direction"],

    skillRequirements: [
      {
        skillId: "private-required-skill",
        requiredProficiency: assessedLevel,
        notes: "private-requirement-notes",
      },
    ],

    ...overrides,
  });
}

describe("shared Growth Career Direction projections", () => {
  it("returns exactly the permitted Direction fields", () => {
    expect(
      projectGrowthCareerDirection(makeDirection()),
    ).toEqual({
      title: "Software development",
      description: "Build a technical career",
      version: 4,
      status: "pursuing",
      targetDate: "2027-06-01",
    });
  });

  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "preserves canonical lifecycle status %s",
    (status) => {
      expect(
        projectGrowthCareerDirection(
          makeDirection({ status }),
        ).status,
      ).toBe(status);
    },
  );

  it.each([1, 2, 10, 100])(
    "preserves concurrency version %i",
    (version) => {
      expect(
        projectGrowthCareerDirection(
          makeDirection({ version }),
        ).version,
      ).toBe(version);
    },
  );

  it("normalizes an absent description", () => {
    expect(
      projectGrowthCareerDirection(
        makeDirection({
          description: undefined,
        }),
      ).description,
    ).toBeNull();
  });

  it("preserves an explicitly empty description", () => {
    expect(
      projectGrowthCareerDirection(
        makeDirection({
          description: "",
        }),
      ).description,
    ).toBe("");
  });

  it("normalizes an absent target date", () => {
    expect(
      projectGrowthCareerDirection(
        makeDirection({
          targetDate: undefined,
        }),
      ).targetDate,
    ).toBeNull();
  });

  it.each([
    "2027-01-01",
    "2028-02-29",
    "2030-12-31",
  ])(
    "preserves calendar date %s",
    (targetDate) => {
      expect(
        projectGrowthCareerDirection(
          makeDirection({ targetDate }),
        ).targetDate,
      ).toBe(targetDate);
    },
  );

  it("rejects archived Career Directions", () => {
    expect(() =>
      projectGrowthCareerDirection(
        makeDirection({
          archivedAt: timestamp,
        }),
      ),
    ).toThrow(
      "Archived career resources cannot be shared.",
    );
  });

  it("does not expose private canonical metadata", () => {
    const result = projectGrowthCareerDirection(
      makeDirection(),
    );

    for (const field of [
      "id",
      "userId",
      "schemaVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
      "normalizedTitle",
      "favorite",
      "organization",
      "tagIds",
      "notes",
      "motivation",
      "desiredOutcome",
      "skillIds",
      "pathIds",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not expose associated Skill or Path identifiers", () => {
    const result = projectGrowthCareerDirection(
      makeDirection({
        skillIds: [
          "private-skill-one",
          "private-skill-two",
        ],
        pathIds: [
          "private-path-one",
          "private-path-two",
        ],
      }),
    );

    expect(result).not.toHaveProperty("skillIds");
    expect(result).not.toHaveProperty("pathIds");

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not expose unexpected career records", () => {
    const direction = {
      ...makeDirection(),

      history: [
        {
          id: "private-history",
        },
      ],

      revisions: [
        {
          id: "private-revision",
        },
      ],

      jobApplications: [
        {
          id: "private-application",
        },
      ],

      interviews: [
        {
          id: "private-interview",
        },
      ],

      offers: [
        {
          id: "private-offer",
        },
      ],
    };

    const result =
      projectGrowthCareerDirection(direction);

    for (const field of [
      "history",
      "revisions",
      "jobApplications",
      "interviews",
      "offers",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not mutate canonical input", () => {
    const direction = Object.freeze(
      makeDirection(),
    );

    const before = JSON.stringify(direction);

    projectGrowthCareerDirection(direction);

    expect(JSON.stringify(direction))
      .toBe(before);
  });

  it("produces deterministic shared content", () => {
    const direction = makeDirection();

    expect(
      projectGrowthCareerDirection(direction),
    ).toEqual(
      projectGrowthCareerDirection(direction),
    );
  });
});

describe("shared Growth Career Role projections", () => {
  it("returns exactly the permitted Role fields", () => {
    expect(
      projectGrowthCareerRole(makeRole()),
    ).toEqual({
      title: "Full-stack developer",
      description: "Develop web applications",
      version: 6,
    });
  });

  it.each([1, 2, 10, 100])(
    "preserves concurrency version %i",
    (version) => {
      expect(
        projectGrowthCareerRole(
          makeRole({ version }),
        ).version,
      ).toBe(version);
    },
  );

  it("normalizes an absent description", () => {
    expect(
      projectGrowthCareerRole(
        makeRole({
          description: undefined,
        }),
      ).description,
    ).toBeNull();
  });

  it("preserves an explicitly empty description", () => {
    expect(
      projectGrowthCareerRole(
        makeRole({
          description: "",
        }),
      ).description,
    ).toBe("");
  });

  it("rejects archived Career Roles", () => {
    expect(() =>
      projectGrowthCareerRole(
        makeRole({
          archivedAt: timestamp,
        }),
      ),
    ).toThrow(
      "Archived career resources cannot be shared.",
    );
  });

  it("does not expose private canonical metadata", () => {
    const result = projectGrowthCareerRole(
      makeRole(),
    );

    for (const field of [
      "id",
      "userId",
      "schemaVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
      "normalizedTitle",
      "favorite",
      "organization",
      "tagIds",
      "notes",
      "responsibilities",
      "qualifications",
      "directionIds",
      "skillRequirements",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("keeps skill requirements and proficiency targets private", () => {
    const result = projectGrowthCareerRole(
      makeRole({
        skillRequirements:
          GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
            (requiredProficiency, index) => ({
              skillId: `private-skill-${index}`,
              requiredProficiency,
              notes: `private-notes-${index}`,
            }),
          ),
      }),
    );

    expect(result)
      .not.toHaveProperty("skillRequirements");

    expect(JSON.stringify(result))
      .not.toContain("requiredProficiency");

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("keeps associated Career Directions private", () => {
    const result = projectGrowthCareerRole(
      makeRole({
        directionIds: [
          "private-direction-one",
          "private-direction-two",
        ],
      }),
    );

    expect(result)
      .not.toHaveProperty("directionIds");

    expect(JSON.stringify(result))
      .not.toContain("private-direction");
  });

  it("supports Roles without associations", () => {
    expect(
      projectGrowthCareerRole(
        makeRole({
          directionIds: [],
          skillRequirements: [],
        }),
      ),
    ).toEqual({
      title: "Full-stack developer",
      description: "Develop web applications",
      version: 6,
    });
  });

  it("does not expose unexpected historical records", () => {
    const role = {
      ...makeRole(),

      history: [
        {
          id: "private-history",
        },
      ],

      revisions: [
        {
          id: "private-revision",
        },
      ],

      skillGaps: [
        {
          skillId: "private-gap-skill",
          requiredProficiency: assessedLevel,
        },
      ],

      jobApplications: [
        {
          id: "private-application",
        },
      ],
    };

    const result =
      projectGrowthCareerRole(role);

    for (const field of [
      "history",
      "revisions",
      "skillGaps",
      "jobApplications",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not mutate canonical input", () => {
    const role = Object.freeze(makeRole());

    const before = JSON.stringify(role);

    projectGrowthCareerRole(role);

    expect(JSON.stringify(role)).toBe(before);
  });

  it("produces deterministic shared content", () => {
    const role = makeRole();

    expect(
      projectGrowthCareerRole(role),
    ).toEqual(
      projectGrowthCareerRole(role),
    );
  });
});

describe("canonical Career fixture integrity", () => {
  it("rejects inconsistent normalized Direction titles", () => {
    expect(() =>
      makeDirection({
        normalizedTitle: "incorrect-title",
      }),
    ).toThrow();
  });

  it("rejects inconsistent normalized Role titles", () => {
    expect(() =>
      makeRole({
        normalizedTitle: "incorrect-title",
      }),
    ).toThrow();
  });

  it("rejects invalid calendar dates", () => {
    expect(() =>
      makeDirection({
        targetDate: "2027-02-29",
      }),
    ).toThrow();
  });

  it("rejects duplicate associated Skills", () => {
    expect(() =>
      makeDirection({
        skillIds: [
          "private-skill",
          "private-skill",
        ],
      }),
    ).toThrow();
  });

  it("rejects duplicate associated Paths", () => {
    expect(() =>
      makeDirection({
        pathIds: [
          "private-path",
          "private-path",
        ],
      }),
    ).toThrow();
  });

  it("rejects duplicate associated Directions", () => {
    expect(() =>
      makeRole({
        directionIds: [
          "private-direction",
          "private-direction",
        ],
      }),
    ).toThrow();
  });

  it("rejects duplicate skill requirements", () => {
    expect(() =>
      makeRole({
        skillRequirements: [
          {
            skillId: "private-skill",
            requiredProficiency: assessedLevel,
          },
          {
            skillId: "private-skill",
            requiredProficiency: assessedLevel,
          },
        ],
      }),
    ).toThrow();
  });

  it("rejects invalid Direction archive timestamps", () => {
    expect(() =>
      makeDirection({
        archivedAt: "2026-12-27T12:00:00.000Z",
      }),
    ).toThrow();
  });

  it("rejects invalid Role archive timestamps", () => {
    expect(() =>
      makeRole({
        archivedAt: "2026-12-29T12:00:00.000Z",
      }),
    ).toThrow();
  });
});

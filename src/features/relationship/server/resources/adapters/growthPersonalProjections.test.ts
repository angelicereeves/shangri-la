import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  projectGrowthInterest,
  projectGrowthDevelopmentArea,
} from "./growthPersonalProjections";

const timestamp = "2026-12-28T12:00:00.000Z";

function makeInterest(
  overrides: Partial<GrowthInterest> = {},
): GrowthInterest {
  return growthInterestSchema.parse({
    id: "interest-guitar",
    userId: "private-owner",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Playing guitar",
    normalizedTitle:
      normalizeGrowthText("Playing guitar"),

    description: "Explore music and creativity",
    motivation: "private-interest-motivation",
    notes: "private-interest-notes",

    favorite: true,

    organization: {
      kind: "domain",
      id: "private-domain",
    },

    tagIds: ["private-tag"],

    ...overrides,
  });
}

function makeDevelopmentArea(
  overrides: Partial<GrowthDevelopmentArea> = {},
): GrowthDevelopmentArea {
  return growthDevelopmentAreaSchema.parse({
    id: "development-confidence",
    userId: "private-owner",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 5,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Build confidence",
    normalizedTitle:
      normalizeGrowthText("Build confidence"),

    description: "Develop personal confidence",
    motivation: "private-development-motivation",
    notes: "private-development-notes",
    desiredOutcome: "private-desired-outcome",

    favorite: true,

    organization: {
      kind: "category",
      id: "private-category",
    },

    tagIds: ["private-tag"],

    ...overrides,
  });
}

describe("shared Growth Interest projections", () => {
  it("returns exactly the permitted Interest fields", () => {
    expect(
      projectGrowthInterest(makeInterest()),
    ).toEqual({
      title: "Playing guitar",
      description: "Explore music and creativity",
      version: 3,
    });
  });

  it("normalizes an absent description", () => {
    expect(
      projectGrowthInterest(
        makeInterest({
          description: undefined,
        }),
      ).description,
    ).toBeNull();
  });

  it("preserves an explicitly empty description", () => {
    expect(
      projectGrowthInterest(
        makeInterest({
          description: "",
        }),
      ).description,
    ).toBe("");
  });

  it.each([1, 2, 10, 100])(
    "preserves concurrency version %i",
    (version) => {
      expect(
        projectGrowthInterest(
          makeInterest({ version }),
        ).version,
      ).toBe(version);
    },
  );

  it("rejects archived Interests", () => {
    expect(() =>
      projectGrowthInterest(
        makeInterest({
          archivedAt: timestamp,
        }),
      ),
    ).toThrow(
      "Archived personal growth resources cannot be shared.",
    );
  });

  it("does not expose private canonical metadata", () => {
    const result = projectGrowthInterest(
      makeInterest(),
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
      "motivation",
      "notes",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not expose unexpected historical data", () => {
    const interest = {
      ...makeInterest(),
      revisions: [
        {
          id: "private-revision",
          notes: "private-historical-notes",
        },
      ],
      associations: [
        {
          id: "private-association",
        },
      ],
    };

    const result =
      projectGrowthInterest(interest);

    expect(result).not.toHaveProperty("revisions");
    expect(result).not.toHaveProperty("associations");

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not mutate canonical input", () => {
    const interest = Object.freeze(
      makeInterest(),
    );

    const before = JSON.stringify(interest);

    projectGrowthInterest(interest);

    expect(JSON.stringify(interest)).toBe(before);
  });

  it("produces deterministic shared content", () => {
    const interest = makeInterest();

    expect(
      projectGrowthInterest(interest),
    ).toEqual(
      projectGrowthInterest(interest),
    );
  });
});

describe("shared Growth Development Area projections", () => {
  it("returns exactly the permitted Development Area fields", () => {
    expect(
      projectGrowthDevelopmentArea(
        makeDevelopmentArea(),
      ),
    ).toEqual({
      title: "Build confidence",
      description: "Develop personal confidence",
      version: 5,
    });
  });

  it("normalizes an absent description", () => {
    expect(
      projectGrowthDevelopmentArea(
        makeDevelopmentArea({
          description: undefined,
        }),
      ).description,
    ).toBeNull();
  });

  it("preserves an explicitly empty description", () => {
    expect(
      projectGrowthDevelopmentArea(
        makeDevelopmentArea({
          description: "",
        }),
      ).description,
    ).toBe("");
  });

  it.each([1, 2, 10, 100])(
    "preserves concurrency version %i",
    (version) => {
      expect(
        projectGrowthDevelopmentArea(
          makeDevelopmentArea({ version }),
        ).version,
      ).toBe(version);
    },
  );

  it("rejects archived Development Areas", () => {
    expect(() =>
      projectGrowthDevelopmentArea(
        makeDevelopmentArea({
          archivedAt: timestamp,
        }),
      ),
    ).toThrow(
      "Archived personal growth resources cannot be shared.",
    );
  });

  it("does not expose private canonical metadata", () => {
    const result = projectGrowthDevelopmentArea(
      makeDevelopmentArea(),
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
      "motivation",
      "notes",
      "desiredOutcome",
    ]) {
      expect(result).not.toHaveProperty(field);
    }

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("keeps desired outcomes private", () => {
    const result = projectGrowthDevelopmentArea(
      makeDevelopmentArea({
        desiredOutcome: "private-sensitive-outcome",
      }),
    );

    expect(result)
      .not.toHaveProperty("desiredOutcome");

    expect(JSON.stringify(result))
      .not.toContain("private-sensitive-outcome");
  });

  it("does not expose absent private fields", () => {
    const result = projectGrowthDevelopmentArea(
      makeDevelopmentArea({
        motivation: undefined,
        notes: undefined,
        desiredOutcome: undefined,
      }),
    );

    expect(result).not.toHaveProperty("motivation");
    expect(result).not.toHaveProperty("notes");
    expect(result).not.toHaveProperty("desiredOutcome");
  });

  it("does not expose unexpected historical data", () => {
    const area = {
      ...makeDevelopmentArea(),
      revisions: [
        {
          id: "private-revision",
        },
      ],
      associations: [
        {
          id: "private-association",
        },
      ],
      reflections: [
        {
          content: "private-reflection",
        },
      ],
    };

    const result =
      projectGrowthDevelopmentArea(area);

    expect(result).not.toHaveProperty("revisions");
    expect(result).not.toHaveProperty("associations");
    expect(result).not.toHaveProperty("reflections");

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it("does not mutate canonical input", () => {
    const area = Object.freeze(
      makeDevelopmentArea(),
    );

    const before = JSON.stringify(area);

    projectGrowthDevelopmentArea(area);

    expect(JSON.stringify(area)).toBe(before);
  });

  it("produces deterministic shared content", () => {
    const area = makeDevelopmentArea();

    expect(
      projectGrowthDevelopmentArea(area),
    ).toEqual(
      projectGrowthDevelopmentArea(area),
    );
  });
});

describe("canonical Personal Growth fixture integrity", () => {
  it("rejects inconsistent normalized Interest titles", () => {
    expect(() =>
      makeInterest({
        normalizedTitle: "incorrect-title",
      }),
    ).toThrow();
  });

  it("rejects inconsistent normalized Development Area titles", () => {
    expect(() =>
      makeDevelopmentArea({
        normalizedTitle: "incorrect-title",
      }),
    ).toThrow();
  });

  it("rejects invalid Interest archive timestamps", () => {
    expect(() =>
      makeInterest({
        archivedAt: "2026-12-27T12:00:00.000Z",
      }),
    ).toThrow();
  });

  it("rejects invalid Development Area archive timestamps", () => {
    expect(() =>
      makeDevelopmentArea({
        archivedAt: "2026-12-29T12:00:00.000Z",
      }),
    ).toThrow();
  });

  it("rejects Interest documents containing Development Area fields", () => {
    expect(() =>
      growthInterestSchema.parse({
        ...makeInterest(),
        desiredOutcome: "private-outcome",
      }),
    ).toThrow();
  });

  it("accepts canonical Development Area desired outcomes", () => {
    expect(
      makeDevelopmentArea().desiredOutcome,
    ).toBe("private-desired-outcome");
  });
});

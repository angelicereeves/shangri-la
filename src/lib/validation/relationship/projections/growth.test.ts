import { describe, expect, it } from "vitest";

import {
  GROWTH_LEARNING_ITEM_TYPES,
  GROWTH_LEARNING_PROGRESS_MODES,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
  GROWTH_LEARNING_UNIT_STATUSES,
} from "@/types/growth/lifecycle";

import {
  GROWTH_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  growthCareerDirectionStatusSchema,
} from "@/lib/validation/growth/career";

import {
  growthPathStatusSchema,
  growthPathStepStatusSchema,
} from "@/lib/validation/growth/paths";

import {
  sharedGrowthSkillContentSchema,
  sharedGrowthInterestContentSchema,
  sharedGrowthDevelopmentAreaContentSchema,
  sharedGrowthCareerDirectionContentSchema,
  sharedGrowthCareerRoleContentSchema,
  sharedGrowthLearningContentSchema,
  sharedGrowthLearningUnitSchema,
  sharedGrowthLearningUnitsSchema,
  sharedGrowthLearningProgressSchema,
  sharedGrowthPathContentSchema,
  sharedGrowthPathStepSchema,
  sharedGrowthPathStepsSchema,
  sharedGrowthPathProgressSchema,
} from "./growth";

const presentation = {
  title: "Shared Growth resource",
  description: null,
  version: 1,
};

const skill = {
  ...presentation,
  currentProficiency: GROWTH_PROFICIENCY_LEVELS[0],
  targetProficiency: null,
};

const careerDirection = {
  ...presentation,
  status: growthCareerDirectionStatusSchema.options[0],
  targetDate: null,
};

const unit = {
  ...presentation,
  id: "unit-001",
  status: GROWTH_LEARNING_UNIT_STATUSES[0],
  order: 0,
  completedAt: null,
  estimatedDurationMs: null,
};

const step = {
  ...presentation,
  id: "step-001",
  status: growthPathStepStatusSchema.options[0],
  order: 0,
  completedAt: null,
  targetCompletionDate: null,
};

const emptyChildren = {
  items: [],
  hasMore: false,
  limit: 100,
};

const learning = {
  ...presentation,
  type: GROWTH_LEARNING_ITEM_TYPES[0],
  status: GROWTH_LEARNING_ITEM_STATUSES[0],
  targetCompletionDate: null,
  startedAt: null,
  completedAt: null,
  progress: {
    progressMode: GROWTH_LEARNING_PROGRESS_MODES[0],
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
  },
  units: emptyChildren,
};

const path = {
  ...presentation,
  status: growthPathStatusSchema.options[0],
  targetCompletionDate: null,
  startedAt: null,
  completedAt: null,
  progress: {
    totalSteps: 0,
    completedSteps: 0,
    progressBasisPoints: 0,
  },
  steps: emptyChildren,
};

const resources = [
  ["skill", sharedGrowthSkillContentSchema, skill],
  [
    "interest",
    sharedGrowthInterestContentSchema,
    presentation,
  ],
  [
    "development area",
    sharedGrowthDevelopmentAreaContentSchema,
    presentation,
  ],
  [
    "career direction",
    sharedGrowthCareerDirectionContentSchema,
    careerDirection,
  ],
  [
    "career role",
    sharedGrowthCareerRoleContentSchema,
    presentation,
  ],
  ["learning", sharedGrowthLearningContentSchema, learning],
  ["path", sharedGrowthPathContentSchema, path],
] as const;

describe.each(resources)(
  "shared Growth %s content",
  (_name, schema, fixture) => {
    it("accepts and preserves valid content", () => {
      expect(schema.parse(fixture)).toEqual(fixture);
    });

    it.each([
      "id",
      "userId",
      "ownerUserId",
      "privateNotes",
      "notes",
      "archivedAt",
      "createdAt",
      "updatedAt",
      "normalizedTitle",
      "tagIds",
      "categoryId",
    ])("rejects private field %s", (field) => {
      expect(
        schema.safeParse({
          ...fixture,
          [field]: "private",
        }).success,
      ).toBe(false);
    });

    it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
      "rejects invalid version %s",
      (version) => {
        expect(
          schema.safeParse({
            ...fixture,
            version,
          }).success,
        ).toBe(false);
      },
    );

    it("rejects an empty title", () => {
      expect(
        schema.safeParse({
          ...fixture,
          title: "",
        }).success,
      ).toBe(false);
    });

    it("requires an explicit description field", () => {
      const value: Record<string, unknown> = {
        ...fixture,
      };

      delete value.description;

      expect(schema.safeParse(value).success).toBe(false);
    });
  },
);

describe("Growth skill proficiency", () => {
  it.each(GROWTH_PROFICIENCY_LEVELS)(
    "preserves proficiency %s",
    (currentProficiency) => {
      const value = {
        ...skill,
        currentProficiency,
      };

      expect(
        sharedGrowthSkillContentSchema.parse(value),
      ).toEqual(value);
    },
  );

  it("rejects unsupported proficiency", () => {
    expect(
      sharedGrowthSkillContentSchema.safeParse({
        ...skill,
        currentProficiency: "invalid",
      }).success,
    ).toBe(false);
  });
});

describe("Growth lifecycle projections", () => {
  it.each(GROWTH_LEARNING_ITEM_STATUSES)(
    "preserves learning status %s",
    (status) => {
      const value = { ...learning, status };

      expect(
        sharedGrowthLearningContentSchema.parse(value),
      ).toEqual(value);
    },
  );

  it.each(GROWTH_LEARNING_UNIT_STATUSES)(
    "preserves learning unit status %s",
    (status) => {
      const value = { ...unit, status };

      expect(
        sharedGrowthLearningUnitSchema.parse(value),
      ).toEqual(value);
    },
  );

  it.each(growthPathStatusSchema.options)(
    "preserves path status %s",
    (status) => {
      const value = { ...path, status };

      expect(
        sharedGrowthPathContentSchema.parse(value),
      ).toEqual(value);
    },
  );

  it.each(growthPathStepStatusSchema.options)(
    "preserves path step status %s",
    (status) => {
      const value = { ...step, status };

      expect(
        sharedGrowthPathStepSchema.parse(value),
      ).toEqual(value);
    },
  );

  it.each(growthCareerDirectionStatusSchema.options)(
    "preserves career direction status %s",
    (status) => {
      const value = { ...careerDirection, status };

      expect(
        sharedGrowthCareerDirectionContentSchema.parse(value),
      ).toEqual(value);
    },
  );
});

const childCollections = [
  [
    "learning units",
    sharedGrowthLearningUnitsSchema,
    unit,
  ],
  [
    "path steps",
    sharedGrowthPathStepsSchema,
    step,
  ],
] as const;

describe.each(childCollections)(
  "shared Growth %s",
  (_name, schema, fixture) => {
    it("accepts an empty collection", () => {
      expect(
        schema.parse(emptyChildren),
      ).toEqual(emptyChildren);
    });

    it("accepts a populated collection", () => {
      const page = {
        items: [fixture],
        hasMore: false,
        limit: 100,
      };

      expect(schema.parse(page)).toEqual(page);
    });

    it("rejects duplicate identifiers", () => {
      expect(
        schema.safeParse({
          items: [fixture, fixture],
          hasMore: false,
          limit: 100,
        }).success,
      ).toBe(false);
    });

    it("rejects descending order", () => {
      expect(
        schema.safeParse({
          items: [
            { ...fixture, order: 2 },
            {
              ...fixture,
              id: "child-002",
              order: 1,
            },
          ],
          hasMore: false,
          limit: 100,
        }).success,
      ).toBe(false);
    });

    it("accepts a full truncated collection", () => {
      const page = {
        items: Array.from(
          { length: 100 },
          (_, index) => ({
            ...fixture,
            id: `child-${index}`,
            order: index,
          }),
        ),
        hasMore: true,
        limit: 100,
      };

      expect(schema.parse(page)).toEqual(page);
    });

    it("rejects an incomplete truncated collection", () => {
      expect(
        schema.safeParse({
          items: [fixture],
          hasMore: true,
          limit: 100,
        }).success,
      ).toBe(false);
    });

    it("rejects an oversized collection", () => {
      expect(
        schema.safeParse({
          items: Array.from(
            { length: 101 },
            (_, index) => ({
              ...fixture,
              id: `child-${index}`,
              order: index,
            }),
          ),
          hasMore: false,
          limit: 100,
        }).success,
      ).toBe(false);
    });

    it("rejects an unsupported collection limit", () => {
      expect(
        schema.safeParse({
          ...emptyChildren,
          limit: 50,
        }).success,
      ).toBe(false);
    });

    it.each([
      "userId",
      "notes",
      "archivedAt",
      "learningItemId",
      "pathId",
    ])("rejects private child field %s", (field) => {
      expect(
        schema.safeParse({
          items: [
            {
              ...fixture,
              [field]: "private",
            },
          ],
          hasMore: false,
          limit: 100,
        }).success,
      ).toBe(false);
    });
  },
);

describe("Growth progress projections", () => {
  it("preserves learning progress", () => {
    const value = {
      ...learning.progress,
      totalUnits: 4,
      completedUnits: 2,
      progressBasisPoints: 5000,
    };

    expect(
      sharedGrowthLearningProgressSchema.parse(value),
    ).toEqual(value);
  });

  it("preserves path progress", () => {
    const value = {
      totalSteps: 4,
      completedSteps: 2,
      progressBasisPoints: 5000,
    };

    expect(
      sharedGrowthPathProgressSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects excess completed units", () => {
    expect(
      sharedGrowthLearningProgressSchema.safeParse({
        ...learning.progress,
        totalUnits: 2,
        completedUnits: 3,
      }).success,
    ).toBe(false);
  });

  it("rejects excess completed steps", () => {
    expect(
      sharedGrowthPathProgressSchema.safeParse({
        ...path.progress,
        totalSteps: 2,
        completedSteps: 3,
      }).success,
    ).toBe(false);
  });

  it.each([-1, 10001, 1.5])(
    "rejects invalid progress basis points %s",
    (progressBasisPoints) => {
      expect(
        sharedGrowthLearningProgressSchema.safeParse({
          ...learning.progress,
          progressBasisPoints,
        }).success,
      ).toBe(false);

      expect(
        sharedGrowthPathProgressSchema.safeParse({
          ...path.progress,
          progressBasisPoints,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects private progress metadata", () => {
    expect(
      sharedGrowthLearningProgressSchema.safeParse({
        ...learning.progress,
        internalRevision: 1,
      }).success,
    ).toBe(false);

    expect(
      sharedGrowthPathProgressSchema.safeParse({
        ...path.progress,
        internalRevision: 1,
      }).success,
    ).toBe(false);
  });
});

describe("Growth resource-specific boundaries", () => {
  it("rejects Learning content as Path content", () => {
    expect(
      sharedGrowthPathContentSchema.safeParse(learning).success,
    ).toBe(false);
  });

  it("rejects Path content as Learning content", () => {
    expect(
      sharedGrowthLearningContentSchema.safeParse(path).success,
    ).toBe(false);
  });

  it("rejects invalid target dates", () => {
    expect(
      sharedGrowthCareerDirectionContentSchema.safeParse({
        ...careerDirection,
        targetDate: "2026-02-30",
      }).success,
    ).toBe(false);
  });

  it("rejects negative estimated durations", () => {
    expect(
      sharedGrowthLearningUnitSchema.safeParse({
        ...unit,
        estimatedDurationMs: -1,
      }).success,
    ).toBe(false);
  });
});

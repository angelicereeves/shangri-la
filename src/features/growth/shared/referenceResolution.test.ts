import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthInternalReference,
} from "@/types/growth/associations";

import type {
  GrowthReferenceResolution,
} from "@/types/growth/referenceResolution";

import {
  hasGrowthResolvedReference,
  canSelectGrowthReference,
} from "./referenceResolution";

type Skill = {
  id: string;
  title: string;
};

type SkillReference = GrowthInternalReference<"skill">;

type Resolution =
  GrowthReferenceResolution<Skill, SkillReference>;

const reference: SkillReference = {
  module: "growth",
  entityType: "skill",
  entityId: "skill-1",
};

const entity: Skill = {
  id: "skill-1",
  title: "Guitar",
};

const cases: {
  resolution: Resolution;
  resolved: boolean;
  selectable: boolean;
}[] = [
  {
    resolution: {
      state: "available",
      reference,
      entity,
    },
    resolved: true,
    selectable: true,
  },
  {
    resolution: {
      state: "archived",
      reference,
      entity,
    },
    resolved: true,
    selectable: false,
  },
  {
    resolution: {
      state: "missing",
      reference,
    },
    resolved: false,
    selectable: false,
  },
  {
    resolution: {
      state: "unavailable",
      reference,
      reason: "module-disabled",
    },
    resolved: false,
    selectable: false,
  },
  {
    resolution: {
      state: "unavailable",
      reference,
      reason: "integration-unavailable",
    },
    resolved: false,
    selectable: false,
  },
  {
    resolution: {
      state: "error",
      reference,
      retryable: true,
    },
    resolved: false,
    selectable: false,
  },
  {
    resolution: {
      state: "error",
      reference,
      retryable: false,
    },
    resolved: false,
    selectable: false,
  },
];

describe("Growth reference resolution", () => {
  it.each(cases)(
    "handles resolution $resolution.state correctly",
    ({ resolution, resolved, selectable }) => {
      expect(
        hasGrowthResolvedReference(resolution),
      ).toBe(resolved);

      expect(
        canSelectGrowthReference(resolution),
      ).toBe(selectable);
    },
  );

  it("narrows successfully resolved references", () => {
    const verify = (resolution: Resolution) => {
      if (hasGrowthResolvedReference(resolution)) {
        expectTypeOf(resolution.entity)
          .toEqualTypeOf<Skill>();

        expectTypeOf(resolution.state)
          .toEqualTypeOf<"available" | "archived">();
      }
    };

    expect(typeof verify).toBe("function");
  });

  it("does not mutate reference resolutions", () => {
    const resolution = Object.freeze({
      state: "available",
      reference: Object.freeze({ ...reference }),
      entity: Object.freeze({ ...entity }),
    } as const);

    const before = JSON.stringify(resolution);

    hasGrowthResolvedReference(resolution);
    canSelectGrowthReference(resolution);

    expect(JSON.stringify(resolution)).toBe(before);
  });
});

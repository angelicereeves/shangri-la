import { describe, expect, it } from "vitest";

import type {
  GrowthPracticeSession,
} from "@/types/growth/practice";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  calculateOverviewPercentage,
  getOverviewSkillAnalytics,
  getOverviewPracticeActivity,
  getOverviewPracticedSkills,
  getOverviewCareerReadiness,
} from "./overviewAnalytics";

function skill(
  overrides: Partial<GrowthSkill> = {},
): GrowthSkill {
  return {
    id: "skill-a",
    title: "Programming",
    currentProficiency: 0,
    favorite: false,
    ...overrides,
  } as GrowthSkill;
}

function session(
  overrides: Partial<GrowthPracticeSession> = {},
): GrowthPracticeSession {
  return {
    id: "session-a",
    status: "recorded",
    startedAt: new Date(
      2026, 11, 18, 10,
    ).toISOString(),
    durationMs: 3600000,
    skillIds: ["skill-a"],
    ...overrides,
  } as GrowthPracticeSession;
}

describe("Growth overview analytics", () => {
  it("distinguishes an empty denominator from zero progress", () => {
    expect(
      calculateOverviewPercentage(0, 0),
    ).toBeNull();

    expect(
      calculateOverviewPercentage(0, 4),
    ).toBe(0);

    expect(
      calculateOverviewPercentage(3, 4),
    ).toBe(75);
  });

  it("excludes archived skills from proficiency distribution", () => {
    const result = getOverviewSkillAnalytics([
      skill(),
      skill({
        id: "skill-b",
        currentProficiency: 1,
      }),
      skill({
        id: "skill-c",
        archivedAt: "2026-12-01T00:00:00Z",
      }),
    ]);

    expect(result.active).toBe(2);
    expect(result.assessed).toBe(1);
    expect(result.assessmentCoverage).toBe(50);

    expect(
      result.distribution.reduce(
        (total, item) => total + item.count,
        0,
      ),
    ).toBe(2);
  });

  it("prioritizes favorite skills needing development", () => {
    const result = getOverviewSkillAnalytics([
      skill(),
      skill({
        id: "skill-b",
        favorite: true,
      }),
    ]);

    expect(result.prioritySkills[0]?.id)
      .toBe("skill-b");
  });

  it("returns seven calendar days of practice activity", () => {
    const result = getOverviewPracticeActivity(
      [],
      new Date(2026, 11, 18, 12),
    );

    expect(result).toHaveLength(7);

    expect(
      result.every(day => day.durationMs === 0),
    ).toBe(true);
  });

  it("excludes voided and future practice sessions", () => {
    const result = getOverviewPracticeActivity(
      [
        session(),
        session({
          id: "voided",
          status: "voided",
        }),
        session({
          id: "future",
          startedAt: new Date(
            2026, 11, 18, 18,
          ).toISOString(),
        }),
      ],
      new Date(2026, 11, 18, 12),
    );

    expect(result[6]?.sessions).toBe(1);
    expect(result[6]?.durationMs).toBe(3600000);
  });

  it("does not count duplicate skill associations twice", () => {
    const result = getOverviewPracticedSkills(
      [
        session({
          skillIds: ["skill-a", "skill-a"],
        }),
      ],
      [skill()],
    );

    expect(result[0]?.durationMs).toBe(3600000);
    expect(result[0]?.sessions).toBe(1);
  });

  it("excludes archived and unavailable practiced skills", () => {
    const result = getOverviewPracticedSkills(
      [
        session({
          skillIds: [
            "skill-a",
            "skill-b",
            "missing",
          ],
        }),
      ],
      [
        skill(),
        skill({
          id: "skill-b",
          archivedAt: "2026-12-01T00:00:00Z",
        }),
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.skillId).toBe("skill-a");
  });

  it("supports an empty career library", () => {
    expect(
      getOverviewCareerReadiness([], []),
    ).toEqual([]);
  });
});

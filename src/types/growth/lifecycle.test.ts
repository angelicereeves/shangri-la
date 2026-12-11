import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_ARCHIVE_STATES,
  GROWTH_RECORD_STATUSES,
  GROWTH_LEARNING_ITEM_STATUSES,
  GROWTH_LEARNING_UNIT_STATUSES,
  GROWTH_PATH_STATUSES,
  GROWTH_PRACTICE_TIMER_STATUSES,
  GROWTH_CAREER_DIRECTION_STATUSES,
  GROWTH_JOB_APPLICATION_STATUSES,
  GROWTH_INTERVIEW_STATUSES,
  GROWTH_APPLICATION_TASK_STATUSES,
  GROWTH_OFFER_STATUSES,
  GROWTH_CREDENTIAL_VALIDITY_STATUSES,
  GROWTH_PROJECT_STATUSES,
  GROWTH_INITIAL_STATUSES,
} from "./lifecycle";

import type {
  GrowthArchiveState,
  GrowthRecordStatus,
  GrowthSkillAssessmentStatus,
  GrowthPracticeSessionStatus,
  GrowthLearningItemStatus,
  GrowthPracticeTimerStatus,
  GrowthCredentialValidityStatus,
} from "./lifecycle";

const lifecycleDefinitions = {
  archive: GROWTH_ARCHIVE_STATES,
  record: GROWTH_RECORD_STATUSES,
  learningItem: GROWTH_LEARNING_ITEM_STATUSES,
  learningUnit: GROWTH_LEARNING_UNIT_STATUSES,
  path: GROWTH_PATH_STATUSES,
  practiceTimer: GROWTH_PRACTICE_TIMER_STATUSES,
  careerDirection: GROWTH_CAREER_DIRECTION_STATUSES,
  jobApplication: GROWTH_JOB_APPLICATION_STATUSES,
  interview: GROWTH_INTERVIEW_STATUSES,
  applicationTask: GROWTH_APPLICATION_TASK_STATUSES,
  offer: GROWTH_OFFER_STATUSES,
  credentialValidity: GROWTH_CREDENTIAL_VALIDITY_STATUSES,
  project: GROWTH_PROJECT_STATUSES,
};

describe("Growth lifecycle definitions", () => {
  it.each(Object.entries(lifecycleDefinitions))(
    "%s defines unique nonempty statuses",
    (_name, statuses) => {
      expect(statuses.length).toBeGreaterThan(0);

      expect(new Set(statuses).size).toBe(
        statuses.length,
      );

      for (const status of statuses) {
        expect(status.length).toBeGreaterThan(0);
        expect(status).toBe(status.trim());
      }
    },
  );

  it("defines independent archive visibility", () => {
    expect(GROWTH_ARCHIVE_STATES).toEqual([
      "active",
      "archived",
    ]);

    expectTypeOf<GrowthArchiveState>()
      .toEqualTypeOf<"active" | "archived">();
  });

  it("shares historical record semantics", () => {
    expectTypeOf<GrowthSkillAssessmentStatus>()
      .toEqualTypeOf<GrowthRecordStatus>();

    expectTypeOf<GrowthPracticeSessionStatus>()
      .toEqualTypeOf<GrowthRecordStatus>();

    expect(GROWTH_RECORD_STATUSES).toEqual([
      "recorded",
      "voided",
    ]);
  });

  it("keeps learning status independent of archiving", () => {
    expect(GROWTH_LEARNING_ITEM_STATUSES)
      .not.toContain("archived");

    expectTypeOf<
      Extract<GrowthLearningItemStatus, "archived">
    >().toBeNever();
  });

  it("keeps timer status limited to active timers", () => {
    expect(GROWTH_PRACTICE_TIMER_STATUSES).toEqual([
      "running",
      "paused",
    ]);

    expectTypeOf<GrowthPracticeTimerStatus>()
      .toEqualTypeOf<"running" | "paused">();
  });

  it("defines the complete application lifecycle", () => {
    expect(GROWTH_JOB_APPLICATION_STATUSES).toEqual([
      "saved",
      "preparing",
      "applied",
      "screening",
      "interviewing",
      "assessment",
      "offer-received",
      "offer-accepted",
      "offer-declined",
      "rejected",
      "withdrawn",
      "closed",
    ]);
  });

  it("defines derived credential validity states", () => {
    expectTypeOf<GrowthCredentialValidityStatus>()
      .toEqualTypeOf<
        "not-yet-valid" |
        "valid" |
        "expired" |
        "revoked"
      >();
  });

  it("defines valid initial lifecycle states", () => {
    expect(GROWTH_RECORD_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.skillAssessment,
    );

    expect(GROWTH_LEARNING_ITEM_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.learningItem,
    );

    expect(GROWTH_LEARNING_UNIT_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.learningUnit,
    );

    expect(GROWTH_PATH_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.path,
    );

    expect(GROWTH_PRACTICE_TIMER_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.practiceTimer,
    );

    expect(GROWTH_RECORD_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.practiceSession,
    );

    expect(GROWTH_CAREER_DIRECTION_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.careerDirection,
    );

    expect(GROWTH_JOB_APPLICATION_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.jobApplication,
    );

    expect(GROWTH_INTERVIEW_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.interview,
    );

    expect(GROWTH_APPLICATION_TASK_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.applicationTask,
    );

    expect(GROWTH_OFFER_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.offer,
    );

    expect(GROWTH_PROJECT_STATUSES).toContain(
      GROWTH_INITIAL_STATUSES.project,
    );
  });

  it("protects the initial status configuration", () => {
    expect(
      Object.isFrozen(GROWTH_INITIAL_STATUSES),
    ).toBe(true);
  });
});

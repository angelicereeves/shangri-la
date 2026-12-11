/* =========================================================
   Archive visibility
========================================================= */

export const GROWTH_ARCHIVE_STATES = [
  "active",
  "archived",
] as const;

export type GrowthArchiveState =
  (typeof GROWTH_ARCHIVE_STATES)[number];

/* =========================================================
   Historical record status
========================================================= */

export const GROWTH_RECORD_STATUSES = [
  "recorded",
  "voided",
] as const;

export type GrowthRecordStatus =
  (typeof GROWTH_RECORD_STATUSES)[number];

export type GrowthSkillAssessmentStatus =
  GrowthRecordStatus;

export type GrowthPracticeSessionStatus =
  GrowthRecordStatus;

/* =========================================================
   Learning lifecycle
========================================================= */

export const GROWTH_LEARNING_ITEM_STATUSES = [
  "planned",
  "in-progress",
  "paused",
  "completed",
  "abandoned",
] as const;

export type GrowthLearningItemStatus =
  (typeof GROWTH_LEARNING_ITEM_STATUSES)[number];

export const GROWTH_LEARNING_UNIT_STATUSES = [
  "not-started",
  "in-progress",
  "completed",
] as const;

export type GrowthLearningUnitStatus =
  (typeof GROWTH_LEARNING_UNIT_STATUSES)[number];

/* =========================================================
   Development path lifecycle
========================================================= */

export const GROWTH_PATH_STATUSES = [
  "planned",
  "active",
  "paused",
  "completed",
  "abandoned",
] as const;

export type GrowthPathStatus =
  (typeof GROWTH_PATH_STATUSES)[number];

/* =========================================================
   Practice timer lifecycle
========================================================= */

export const GROWTH_PRACTICE_TIMER_STATUSES = [
  "running",
  "paused",
] as const;

export type GrowthPracticeTimerStatus =
  (typeof GROWTH_PRACTICE_TIMER_STATUSES)[number];

/* =========================================================
   Career direction lifecycle
========================================================= */

export const GROWTH_CAREER_DIRECTION_STATUSES = [
  "exploring",
  "pursuing",
  "achieved",
  "discontinued",
] as const;

export type GrowthCareerDirectionStatus =
  (typeof GROWTH_CAREER_DIRECTION_STATUSES)[number];

/* =========================================================
   Job application lifecycle
========================================================= */

export const GROWTH_JOB_APPLICATION_STATUSES = [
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
] as const;

export type GrowthJobApplicationStatus =
  (typeof GROWTH_JOB_APPLICATION_STATUSES)[number];

/* =========================================================
   Interview lifecycle
========================================================= */

export const GROWTH_INTERVIEW_STATUSES = [
  "scheduled",
  "completed",
  "canceled",
  "missed",
] as const;

export type GrowthInterviewStatus =
  (typeof GROWTH_INTERVIEW_STATUSES)[number];

/* =========================================================
   Application task lifecycle
========================================================= */

export const GROWTH_APPLICATION_TASK_STATUSES = [
  "pending",
  "in-progress",
  "completed",
  "canceled",
] as const;

export type GrowthApplicationTaskStatus =
  (typeof GROWTH_APPLICATION_TASK_STATUSES)[number];

/* =========================================================
   Employment offer lifecycle
========================================================= */

export const GROWTH_OFFER_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
] as const;

export type GrowthOfferStatus =
  (typeof GROWTH_OFFER_STATUSES)[number];

/* =========================================================
   Derived credential validity
========================================================= */

export const GROWTH_CREDENTIAL_VALIDITY_STATUSES = [
  "not-yet-valid",
  "valid",
  "expired",
  "revoked",
] as const;

export type GrowthCredentialValidityStatus =
  (typeof GROWTH_CREDENTIAL_VALIDITY_STATUSES)[number];

/* =========================================================
   Project lifecycle
========================================================= */

export const GROWTH_PROJECT_STATUSES = [
  "planned",
  "active",
  "paused",
  "completed",
  "abandoned",
] as const;

export type GrowthProjectStatus =
  (typeof GROWTH_PROJECT_STATUSES)[number];

/* =========================================================
   Initial lifecycle states
========================================================= */

export const GROWTH_INITIAL_STATUSES = Object.freeze({
  skillAssessment: "recorded",
  learningItem: "planned",
  learningUnit: "not-started",
  path: "planned",
  practiceTimer: "running",
  practiceSession: "recorded",
  careerDirection: "exploring",
  jobApplication: "saved",
  interview: "scheduled",
  applicationTask: "pending",
  offer: "pending",
  project: "planned",
} as const satisfies {
  skillAssessment: GrowthSkillAssessmentStatus;
  learningItem: GrowthLearningItemStatus;
  learningUnit: GrowthLearningUnitStatus;
  path: GrowthPathStatus;
  practiceTimer: GrowthPracticeTimerStatus;
  practiceSession: GrowthPracticeSessionStatus;
  careerDirection: GrowthCareerDirectionStatus;
  jobApplication: GrowthJobApplicationStatus;
  interview: GrowthInterviewStatus;
  applicationTask: GrowthApplicationTaskStatus;
  offer: GrowthOfferStatus;
  project: GrowthProjectStatus;
});

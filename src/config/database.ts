export const COLLECTIONS = {
  USERS: "users",

  PREFERENCES: "preferences",

  ONBOARDING: "onboarding",

  PERSONALIZATION: "personalization",

  SCHEDULE_TEMPLATES: "scheduleTemplates",

  SCHEDULE_ASSIGNMENTS: "scheduleAssignments",

  SCHEDULE_OVERRIDES: "scheduleOverrides",

  DAILY_RECORDS: "dailyRecords",

  JOURNAL_ENTRIES: "journalEntries",

  MOOD_ENTRIES: "moodEntries",

  HYDRATION_RECORDS: "hydrationRecords",

  SLEEP_RECORDS: "sleepRecords",

  WORKOUT_PLANS: "workoutPlans",

  WORKOUT_SESSIONS: "workoutSessions",

  MENTAL_WELLNESS_PLANS: "mentalWellnessPlans",

  MENTAL_WELLNESS_SESSIONS:
    "mentalWellnessSessions",

  HABITS: "habits",

  HABIT_REVISIONS: "habitRevisions",

  HABIT_RECORDS: "habitRecords",

  HABIT_DELETION_LOCKS: "habitDeletionLocks",

  HABIT_METADATA: "habitMetadata",

  GOALS: "goals",

  MILESTONES: "milestones",

  PROJECTS: "projects",

  LEARNING_PATHS: "learningPaths",

  LEARNING_SESSIONS: "learningSessions",

  HOBBIES: "hobbies",

  BOOKS: "books",

  READING_SESSIONS: "readingSessions",

  JOB_APPLICATIONS: "jobApplications",

  WEEKLY_REVIEWS: "weeklyReviews",

  ACHIEVEMENTS: "achievements",

  CONNECTIONS: "connections",

  EXERCISES: "exercises",

  WORKOUT_TEMPLATES: "workoutTemplates",

  MENTAL_WELLNESS_LESSONS:
    "mentalWellnessLessons",

  CURRICULUM_TEMPLATES: "curriculumTemplates",

  JOURNAL_PROMPTS: "journalPrompts",

  RESOURCES: "resources",

  /* Growth module */
  GROWTH_METADATA: "growthMetadata",
  GROWTH_DOMAINS: "growthDomains",
  GROWTH_CATEGORIES: "growthCategories",
  GROWTH_TAGS: "growthTags",
  GROWTH_UNIQUE_KEYS: "growthUniqueKeys",
  GROWTH_OPERATION_RECEIPTS: "growthOperationReceipts",
  GROWTH_SKILLS: "growthSkills",
  GROWTH_SKILL_ASSESSMENTS: "growthSkillAssessments",
  GROWTH_LEARNING_ITEMS: "growthLearningItems",
  GROWTH_LEARNING_UNITS: "growthLearningUnits",
  GROWTH_LEARNING_PROGRESS_EVENTS: "growthLearningProgressEvents",
  GROWTH_PRACTICE_SESSIONS: "growthPracticeSessions",
  GROWTH_PRACTICE_TIMERS: "growthPracticeTimers",
  GROWTH_PATHS: "growthPaths",
  GROWTH_PATH_STEPS: "growthPathSteps",
  GROWTH_PATH_EVENTS: "growthPathEvents",
  GROWTH_INTERESTS: "growthInterests",
  GROWTH_DEVELOPMENT_AREAS: "growthDevelopmentAreas",
  GROWTH_CAREER_DIRECTIONS: "growthCareerDirections",
  GROWTH_CAREER_ROLES: "growthCareerRoles",
  GROWTH_CAREER_HISTORY: "growthCareerHistory",
  GROWTH_COMPANIES: "growthCompanies",
  GROWTH_JOB_APPLICATIONS: "growthJobApplications",
  GROWTH_APPLICATION_EVENTS: "growthApplicationEvents",
  GROWTH_INTERVIEWS: "growthInterviews",
  GROWTH_APPLICATION_TASKS: "growthApplicationTasks",
  GROWTH_OFFERS: "growthOffers",
  GROWTH_ACHIEVEMENTS: "growthAchievements",
  GROWTH_CREDENTIALS: "growthCredentials",
  GROWTH_CREDENTIAL_EVENTS: "growthCredentialEvents",
  GROWTH_PROJECTS: "growthProjects",
  GROWTH_RECORD_REVISIONS: "growthRecordRevisions",
  GROWTH_RESOURCES: "growthResources",
} as const;

export const DOCUMENTS = {
  GENERAL_PREFERENCES: "general",

  CURRENT_ONBOARDING: "current",

  GENERAL_PERSONALIZATION: "general",

  HABIT_CONSISTENCY: "consistency",
} as const;
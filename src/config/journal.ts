export const JOURNAL_CATEGORIES = [
  "free-writing",
  "daily-reflection",
  "gratitude",
  "personal-growth",
  "emotional-processing",
  "guided-journaling",
] as const;

export const JOURNAL_MOODS = [
  "happy",
  "excited",
  "grateful",
  "calm",
  "neutral",
  "tired",
  "sad",
  "anxious",
  "overwhelmed",
  "frustrated",
  "angry",
] as const;

export const JOURNAL_STATUSES = [
  "draft",
  "published",
] as const;

export const JOURNAL_CATEGORY_OPTIONS = [
  {
    value: "free-writing",
    label: "Free Writing",
    description: "Write freely about anything on your mind.",
  },
  {
    value: "daily-reflection",
    label: "Daily Reflection",
    description: "Reflect on your experiences throughout the day.",
  },
  {
    value: "gratitude",
    label: "Gratitude",
    description: "Appreciate the good things in your life.",
  },
  {
    value: "personal-growth",
    label: "Personal Growth",
    description: "Explore lessons, challenges, and achievements.",
  },
  {
    value: "emotional-processing",
    label: "Emotional Processing",
    description: "Explore and understand your thoughts and emotions.",
  },
  {
    value: "guided-journaling",
    label: "Guided Journaling",
    description: "Reflect using a structured writing prompt.",
  },
] as const;

export const JOURNAL_MOOD_OPTIONS = [
  { value: "happy", label: "Happy", emoji: "😊" },
  { value: "excited", label: "Excited", emoji: "🤩" },
  { value: "grateful", label: "Grateful", emoji: "🥰" },
  { value: "calm", label: "Calm", emoji: "😌" },
  { value: "neutral", label: "Neutral", emoji: "😐" },
  { value: "tired", label: "Tired", emoji: "😴" },
  { value: "sad", label: "Sad", emoji: "😢" },
  { value: "anxious", label: "Anxious", emoji: "😟" },
  { value: "overwhelmed", label: "Overwhelmed", emoji: "😵‍💫" },
  { value: "frustrated", label: "Frustrated", emoji: "😤" },
  { value: "angry", label: "Angry", emoji: "😠" },
] as const;

export const JOURNAL_LIMITS = {
  TITLE_LENGTH: 150,
  CONTENT_LENGTH: 50000,
  TAG_LENGTH: 30,
  MAX_TAGS: 10,
  PROMPT_ID_LENGTH: 150,
  PROMPT_TEXT_LENGTH: 1000,
  PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 50,
  AUTOSAVE_DELAY_MS: 1500,
} as const;
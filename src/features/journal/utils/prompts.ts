import type { DateKey } from "@/types/common";

import type {
  JournalCategory,
  JournalPrompt,
} from "@/types/journal";

/* =========================================================
   Guided journal prompt library
========================================================= */

export const JOURNAL_PROMPTS:
  readonly JournalPrompt[] = [

  // Daily Reflection

  {
    id: "reflection-01",
    category: "daily-reflection",
    text: "What was the most meaningful moment of your day, and why?",
  },
  {
    id: "reflection-02",
    category: "daily-reflection",
    text: "What gave you energy today, and what drained it?",
  },
  {
    id: "reflection-03",
    category: "daily-reflection",
    text: "What went better today than you expected?",
  },
  {
    id: "reflection-04",
    category: "daily-reflection",
    text: "What would you do differently if you could experience today again?",
  },
  {
    id: "reflection-05",
    category: "daily-reflection",
    text: "What did you learn about yourself today?",
  },
  {
    id: "reflection-06",
    category: "daily-reflection",
    text: "What is one thing you want to carry into tomorrow?",
  },

  // Gratitude

  {
    id: "gratitude-01",
    category: "gratitude",
    text: "What are three small things you are grateful for today?",
  },
  {
    id: "gratitude-02",
    category: "gratitude",
    text: "Who has made your life better recently, and how?",
  },
  {
    id: "gratitude-03",
    category: "gratitude",
    text: "What ordinary part of your life would you miss if it disappeared?",
  },
  {
    id: "gratitude-04",
    category: "gratitude",
    text: "What is something your past self worked hard to give you?",
  },
  {
    id: "gratitude-05",
    category: "gratitude",
    text: "What is something beautiful you noticed recently?",
  },
  {
    id: "gratitude-06",
    category: "gratitude",
    text: "What quality about yourself are you thankful for?",
  },

  // Personal Growth

  {
    id: "growth-01",
    category: "personal-growth",
    text: "What kind of person are you becoming through your daily choices?",
  },
  {
    id: "growth-02",
    category: "personal-growth",
    text: "What belief about yourself are you beginning to outgrow?",
  },
  {
    id: "growth-03",
    category: "personal-growth",
    text: "What is one challenge you are proud of yourself for facing?",
  },
  {
    id: "growth-04",
    category: "personal-growth",
    text: "Where in your life would greater consistency make the biggest difference?",
  },
  {
    id: "growth-05",
    category: "personal-growth",
    text: "What would progress look like if perfection were not the goal?",
  },
  {
    id: "growth-06",
    category: "personal-growth",
    text: "What is one small promise you want to make to yourself?",
  },

  // Emotional Processing

  {
    id: "emotion-01",
    category: "emotional-processing",
    text: "What emotions are present right now, and what might they be telling you?",
  },
  {
    id: "emotion-02",
    category: "emotional-processing",
    text: "What is occupying the most space in your mind today?",
  },
  {
    id: "emotion-03",
    category: "emotional-processing",
    text: "What is within your control right now, and what can you release?",
  },
  {
    id: "emotion-04",
    category: "emotional-processing",
    text: "What do you need more of in your life at this moment?",
  },
  {
    id: "emotion-05",
    category: "emotional-processing",
    text: "How would you respond to a loved one experiencing what you are feeling?",
  },
  {
    id: "emotion-06",
    category: "emotional-processing",
    text: "What has been difficult to express lately?",
  },

  // Guided Journaling

  {
    id: "guided-01",
    category: "guided-journaling",
    text: "Describe your ideal ordinary day. What parts of it could you begin creating now?",
  },
  {
    id: "guided-02",
    category: "guided-journaling",
    text: "Write a letter to your future self about where you are today.",
  },
  {
    id: "guided-03",
    category: "guided-journaling",
    text: "What does a meaningful life look like to you, independent of other people's expectations?",
  },
  {
    id: "guided-04",
    category: "guided-journaling",
    text: "What values matter most to you, and how are you living them?",
  },
  {
    id: "guided-05",
    category: "guided-journaling",
    text: "Imagine looking back on this year. What would make you proud?",
  },
  {
    id: "guided-06",
    category: "guided-journaling",
    text: "What does balance mean to you in this season of your life?",
  },

  // Free Writing

  {
    id: "free-01",
    category: "free-writing",
    text: "Write whatever comes to mind for five minutes without editing yourself.",
  },
  {
    id: "free-02",
    category: "free-writing",
    text: "Describe a memory that has been on your mind lately.",
  },
  {
    id: "free-03",
    category: "free-writing",
    text: "What are you curious about right now?",
  },
  {
    id: "free-04",
    category: "free-writing",
    text: "If you could ask your future self one question, what would it be?",
  },
  {
    id: "free-05",
    category: "free-writing",
    text: "Describe something you wish you had more time to explore.",
  },
  {
    id: "free-06",
    category: "free-writing",
    text: "Begin with the words 'Right now, I am thinking about...' and see where your writing takes you.",
  },
];

/* =========================================================
   Retrieve prompts
========================================================= */

export function getJournalPrompts(
  category?: JournalCategory
): JournalPrompt[] {
  if (!category) {
    return [...JOURNAL_PROMPTS];
  }

  return JOURNAL_PROMPTS.filter(
    (prompt) =>
      prompt.category === category
  );
}

export function getJournalPromptById(
  id: string
): JournalPrompt | null {
  return (
    JOURNAL_PROMPTS.find(
      (prompt) => prompt.id === id
    ) ?? null
  );
}

/* =========================================================
   Deterministic daily prompt
========================================================= */

export function getDailyJournalPrompt(
  dateKey: DateKey
): JournalPrompt {
  const date = new Date(
    `${dateKey}T00:00:00.000Z`
  );

  const dayNumber = Math.floor(
    date.getTime() / 86400000
  );

  const index =
    (
      (dayNumber % JOURNAL_PROMPTS.length) +
      JOURNAL_PROMPTS.length
    ) % JOURNAL_PROMPTS.length;

  return JOURNAL_PROMPTS[index];
}

/* =========================================================
   Random alternative prompt
========================================================= */

export function getRandomJournalPrompt(
  excludedId?: string,
  category?: JournalCategory
): JournalPrompt {
  const prompts = getJournalPrompts(
    category
  );

  const availablePrompts = prompts.filter(
    (prompt) =>
      prompt.id !== excludedId
  );

  const pool =
    availablePrompts.length > 0
      ? availablePrompts
      : prompts;

  if (pool.length === 0) {
    return JOURNAL_PROMPTS[0];
  }

  const index = Math.floor(
    Math.random() * pool.length
  );

  return pool[index];
}
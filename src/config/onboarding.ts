import type {
  OnboardingStepDefinition,
  IntentionDefinition,
} from "@/types/onboarding";

/* =========================================================
   Onboarding version
========================================================= */

export const CURRENT_ONBOARDING_VERSION = 1;

/* =========================================================
   Active onboarding flow
========================================================= */

export const onboardingSteps: OnboardingStepDefinition[] = [
  {
    id: "welcome",
    title: "Welcome",
    description:
      "Every meaningful journey begins somewhere.",
    optional: false,
  },
  {
    id: "theme",
    title: "Your sanctuary",
    description:
      "Create an environment that feels like you.",
    optional: true,
  },
  {
    id: "intentions",
    title: "Your intentions",
    description:
      "Discover what meaningful growth looks like for you.",
    optional: true,
  },
  {
    id: "features",
    title: "Your experience",
    description:
      "Choose the parts of Shangri-La that matter to you.",
    optional: true,
  },
  {
    id: "preferences",
    title: "Your preferences",
    description:
      "Make your daily experience feel natural.",
    optional: true,
  },
  {
    id: "completion",
    title: "Your journey begins",
    description:
      "Welcome to your personal sanctuary.",
    optional: false,
  },
];

/* =========================================================
   Personal intentions
========================================================= */

export const intentions: IntentionDefinition[] = [
  {
    id: "physical-health",
    title: "Physical health",
    description:
      "Build strength, mobility and healthier physical habits.",
  },
  {
    id: "mental-wellness",
    title: "Mental wellness",
    description:
      "Support my mental wellbeing and resilience.",
  },
  {
    id: "emotional-regulation",
    title: "Emotional regulation",
    description:
      "Better understand and manage my emotional responses.",
  },
  {
    id: "self-confidence",
    title: "Self-confidence",
    description:
      "Develop a stronger sense of self-worth and confidence.",
  },
  {
    id: "self-discovery",
    title: "Self-discovery",
    description:
      "Understand who I am and what matters to me.",
  },
  {
    id: "daily-structure",
    title: "Daily structure",
    description:
      "Create routines that support a more intentional life.",
  },
  {
    id: "healthy-habits",
    title: "Healthy habits",
    description:
      "Build beneficial habits and change unhelpful patterns.",
  },
  {
    id: "professional-growth",
    title: "Professional growth",
    description:
      "Develop my career, skills and professional opportunities.",
  },
  {
    id: "financial-stability",
    title: "Financial stability",
    description:
      "Work toward greater financial independence and security.",
  },
  {
    id: "knowledge-learning",
    title: "Knowledge and learning",
    description:
      "Expand my understanding of the world and learn new skills.",
  },
  {
    id: "creativity",
    title: "Creativity",
    description:
      "Explore creative interests and express myself.",
  },
  {
    id: "relationships",
    title: "Meaningful relationships",
    description:
      "Develop healthier communication and deeper connections.",
  },
  {
    id: "independence",
    title: "Independence",
    description:
      "Become more comfortable and fulfilled within myself.",
  },
  {
    id: "enjoyment",
    title: "Enjoyment",
    description:
      "Rediscover hobbies, curiosity and everyday enjoyment.",
  },
  {
    id: "balance",
    title: "Balance",
    description:
      "Make room for ambition, rest, responsibilities and joy.",
  },
];

/* =========================================================
   Onboarding step count
========================================================= */

export const TOTAL_ONBOARDING_STEPS =
  onboardingSteps.length;
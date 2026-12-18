import type { LucideIcon } from "lucide-react";

import {
  CalendarDays,
  Dumbbell,
  Brain,
  Sprout,
  Repeat2,
  Target,
  BookOpen,
  ChartNoAxesCombined,
  HeartHandshake,
} from "lucide-react";

import type { FeatureId } from "@/types/features";

export interface ModuleDefinition {
  id: FeatureId;
  title: string;
  eyebrow: string;
  description: string;
  philosophy: string;
  icon: LucideIcon;
  capabilities: {
    title: string;
    description: string;
  }[];
}

export const modules = {
  schedule: {
    id: "schedule",
    title: "Design your days.",
    eyebrow: "Daily schedule",
    description:
      "Create routines that support your priorities, responsibilities and wellbeing.",
    philosophy:
      "Structure should support your life, not restrict it.",
    icon: CalendarDays,
    capabilities: [
      {
        title: "Editable daily routines",
        description:
          "Create, organize and adjust your daily activities directly within Shangri-La.",
      },
      {
        title: "Schedule templates",
        description:
          "Build reusable routines for workdays, weekends, recovery days and changing seasons.",
      },
      {
        title: "Flexible adjustments",
        description:
          "Adapt individual days without permanently changing your regular routine.",
      },
      {
        title: "Activity tracking",
        description:
          "Record completed, modified and skipped activities while preserving your history.",
      },
    ],
  },

  "physical-wellness": {
    id: "physical-wellness",
    title: "Build a stronger foundation.",
    eyebrow: "Physical wellness",
    description:
      "Develop sustainable movement, recovery and physical wellbeing practices that suit your individual needs.",
    philosophy:
      "Consistency matters more than intensity.",
    icon: Dumbbell,
    capabilities: [
      {
        title: "Personal workout plans",
        description:
          "Create and customize movement routines around your abilities, preferences and goals.",
      },
      {
        title: "Guided exercises",
        description:
          "Follow individual exercises with instructions, repetitions, rest periods and modifications.",
      },
      {
        title: "Movement and recovery",
        description:
          "Record walking, mobility, recovery sessions and other physical activities.",
      },
      {
        title: "Physical wellness history",
        description:
          "Review completed sessions, difficulty, discomfort and personal observations.",
      },
    ],
  },

  "mental-wellness": {
    id: "mental-wellness",
    title: "Understand your inner world.",
    eyebrow: "Mental wellness",
    description:
      "Develop emotional awareness, practical coping skills and a healthier relationship with yourself.",
    philosophy:
      "Understanding yourself is a practice, not a destination.",
    icon: Brain,
    capabilities: [
      {
        title: "Structured learning paths",
        description:
          "Explore guided lessons on emotional awareness, identity, regulation and resilience.",
      },
      {
        title: "Interactive exercises",
        description:
          "Apply what you learn through reflection, practical activities and personal action steps.",
      },
      {
        title: "Personal wellness toolkit",
        description:
          "Access grounding exercises, breathing practices and tools for difficult moments.",
      },
      {
        title: "Emotional check-ins",
        description:
          "Record your experiences and recognize patterns in your emotional wellbeing.",
      },
    ],
  },

  growth: {
    id: "growth",
    eyebrow: "Personal and professional development",
    title: "Growth",
    description:
      "Build knowledge, develop skills, explore your interests and create meaningful opportunities for your future.",
    philosophy:
      "Growth is a lifelong process of curiosity, intentional learning and meaningful experience. Development should reflect your own interests, aspirations and values rather than external expectations.",
    icon: Sprout,
    capabilities: [
      {
        title: "Skills",
        description:
          "Develop competencies, assess proficiency and document your progress.",
      },
      {
        title: "Learning",
        description:
          "Organize courses, lessons and independent learning experiences.",
      },
      {
        title: "Development paths",
        description:
          "Create structured pathways toward new knowledge and capabilities.",
      },
      {
        title: "Practice",
        description:
          "Record practice sessions and understand how you invest your time.",
      },
      {
        title: "Personal development",
        description:
          "Explore interests, hobbies, values and personal aspirations.",
      },
      {
        title: "Career development",
        description:
          "Explore career directions, professional experience and skill gaps.",
      },
      {
        title: "Job search",
        description:
          "Organize applications, interviews, assessments and opportunities.",
      },
      {
        title: "Achievements",
        description:
          "Document accomplishments, credentials and portfolio projects.",
      },
      {
        title: "Growth analytics",
        description:
          "Understand your learning, practice and development over time.",
      },
    ],
  },



  habits: {
    id: "habits",
    title: "Small actions, meaningful change.",
    eyebrow: "Habits",
    description:
      "Build supportive habits and change unwanted patterns through awareness and consistent practice.",
    philosophy:
      "A setback is information, not a verdict.",
    icon: Repeat2,
    capabilities: [
      {
        title: "Build supportive habits",
        description:
          "Create personalized habits with flexible frequencies and achievable targets.",
      },
      {
        title: "Change unwanted habits",
        description:
          "Recognize triggers, track urges and develop healthier alternatives.",
      },
      {
        title: "Daily habit records",
        description:
          "Record your efforts without treating missed days as failures.",
      },
      {
        title: "Long-term patterns",
        description:
          "Understand consistency, challenges and meaningful changes over time.",
      },
    ],
  },

  goals: {
    id: "goals",
    title: "Give your growth direction.",
    eyebrow: "Goals and intentions",
    description:
      "Translate your values and aspirations into meaningful, achievable steps.",
    philosophy:
      "Direction matters more than speed.",
    icon: Target,
    capabilities: [
      {
        title: "Personal vision",
        description:
          "Define what matters to you and the kind of life you want to create.",
      },
      {
        title: "Flexible goal planning",
        description:
          "Organize long-term aspirations into annual, quarterly, monthly and weekly goals.",
      },
      {
        title: "Milestones and actions",
        description:
          "Break larger ambitions into manageable steps and meaningful achievements.",
      },
      {
        title: "Goal reflection",
        description:
          "Review, adjust and reconsider your goals as your circumstances evolve.",
      },
    ],
  },

  journal: {
    id: "journal",
    title: "Make space for your thoughts.",
    eyebrow: "Personal journal",
    description:
      "Reflect honestly, explore your experiences and develop a deeper understanding of yourself.",
    philosophy:
      "You do not need to have everything figured out to begin reflecting.",
    icon: BookOpen,
    capabilities: [
      {
        title: "Daily reflections",
        description:
          "Create morning intentions, evening reflections and personal check-ins.",
      },
      {
        title: "Guided journaling",
        description:
          "Explore prompts for gratitude, emotional awareness, identity and personal growth.",
      },
      {
        title: "Private writing",
        description:
          "Keep personal thoughts and experiences in your own account.",
      },
      {
        title: "Journal history",
        description:
          "Search, revisit, organize and eventually export your previous reflections.",
      },
    ],
  },

  insights: {
    id: "insights",
    title: "See how far you have come.",
    eyebrow: "Personal insights",
    description:
      "Understand your patterns, recognize meaningful progress and make informed adjustments to your routines.",
    philosophy:
      "Your progress is more than a collection of numbers.",
    icon: ChartNoAxesCombined,
    capabilities: [
      {
        title: "Activity trends",
        description:
          "Review your routines, movement, learning and personal development over time.",
      },
      {
        title: "Wellness patterns",
        description:
          "Explore relationships between mood, sleep, hydration and daily experiences.",
      },
      {
        title: "Weekly and monthly reviews",
        description:
          "Reflect on achievements, challenges and opportunities for adjustment.",
      },
      {
        title: "Personal milestones",
        description:
          "Rediscover meaningful accomplishments without comparing yourself to others.",
      },
    ],
  },

  relationship: {
    id: "relationship",
    title: "Grow together, remain yourself.",
    eyebrow: "Relationship development",
    description:
      "Create intentional space for connection, communication and shared experiences while preserving individual independence.",
    philosophy:
      "Connection and individuality can flourish together.",
    icon: HeartHandshake,
    capabilities: [
      {
        title: "Connected accounts",
        description:
          "Connect with another consenting user while maintaining separate personal accounts.",
      },
      {
        title: "Shared intentions",
        description:
          "Create shared goals, activities and meaningful experiences together.",
      },
      {
        title: "Relationship check-ins",
        description:
          "Make space for appreciation, communication and thoughtful reflection.",
      },
      {
        title: "Shared memories",
        description:
          "Preserve meaningful moments and celebrate experiences together.",
      },
    ],
  },

} satisfies Record<string, ModuleDefinition>;

export type ModuleId = keyof typeof modules;

export function getModule(
  id: ModuleId
): ModuleDefinition {
  return modules[id];
}
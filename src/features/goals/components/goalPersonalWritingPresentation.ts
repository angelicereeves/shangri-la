import type {
  GoalPersonalWritingKind,
  GoalPersonalWritingEntity,
} from "@/services/goalPersonalWritingService";

export interface WritingField {
  key: string;
  label: string;
  type: "text" | "textarea" | "date" | "rating" | "period";
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
}

interface WritingPresentation {
  label: string;
  singular: string;
  description: string;
  emptyMessage: string;
  fields: WritingField[];
}

const dateField: WritingField = {
  key: "dateKey",
  label: "Date",
  type: "date",
  required: true,
};

const titleField: WritingField = {
  key: "title",
  label: "Title",
  type: "text",
  required: true,
  maxLength: 200,
};

function textField(
  key: string,
  label: string,
  placeholder: string,
  required = false,
): WritingField {
  return {
    key,
    label,
    type: "textarea",
    required,
    maxLength: 10000,
    placeholder,
  };
}

const nextSteps = textField(
  "nextSteps",
  "Next steps",
  "What will you do next?",
);

const lessonsLearned = textField(
  "lessonsLearned",
  "Lessons learned",
  "What have you learned from this experience?",
);

const challenges = textField(
  "challenges",
  "Challenges",
  "What has been difficult?",
);

export const reviewPeriods = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "annual", label: "Annual" },
  { value: "custom", label: "Custom" },
  { value: "final", label: "Final" },
] as const;

export const writingPresentation: Record<
  GoalPersonalWritingKind,
  WritingPresentation
> = {
  reflections: {
    label: "Reflections",
    singular: "reflection",
    description:
      "Explore your experiences, thoughts, and personal growth.",
    emptyMessage:
      "Take a moment to reflect on your journey toward this goal.",
    fields: [
      dateField,
      titleField,
      textField(
        "content",
        "Reflection",
        "What is on your mind?",
        true,
      ),
      lessonsLearned,
      nextSteps,
    ],
  },

  checkIns: {
    label: "Check-ins",
    singular: "check-in",
    description:
      "Check in with yourself and evaluate how your journey is going.",
    emptyMessage:
      "Record your first check-in to understand how you are progressing.",
    fields: [
      dateField,
      {
        key: "progressRating",
        label: "Progress rating",
        type: "rating",
        required: true,
      },
      {
        key: "confidenceRating",
        label: "Confidence rating",
        type: "rating",
      },
      textField(
        "wins",
        "Wins",
        "What has gone well?",
      ),
      challenges,
      nextSteps,
    ],
  },

  reviews: {
    label: "Reviews",
    singular: "review",
    description:
      "Evaluate your accomplishments and decide how to move forward.",
    emptyMessage:
      "Create a review to assess your progress over time.",
    fields: [
      dateField,
      titleField,
      {
        key: "period",
        label: "Review period",
        type: "period",
        required: true,
      },
      {
        key: "overallRating",
        label: "Overall rating",
        type: "rating",
        required: true,
      },
      textField(
        "achievements",
        "Achievements",
        "What have you accomplished?",
      ),
      challenges,
      lessonsLearned,
      nextSteps,
    ],
  },
};

export function getWritingFieldValue(
  entry: GoalPersonalWritingEntity | undefined,
  key: string,
): string {
  if (!entry) return "";

  const value = Object.entries(entry).find(
    ([name]) => name === key,
  )?.[1];

  return typeof value === "string" ||
    typeof value === "number"
    ? String(value)
    : "";
}

export function getWritingEntryTitle(
  entry: GoalPersonalWritingEntity,
): string {
  return "title" in entry
    ? entry.title
    : "Progress check-in";
}

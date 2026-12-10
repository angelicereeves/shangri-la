import type {
  GoalOrganizationKind,
  GoalOrganizationEntity,
} from "@/services/goalOrganizationService";

export interface OrganizationField {
  key: string;
  label: string;
  type: "text" | "textarea" | "date" | "rating";
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
}

interface OrganizationPresentation {
  label: string;
  singular: string;
  description: string;
  emptyMessage: string;
  fields: readonly OrganizationField[];
}

const appearanceFields: OrganizationField[] = [
  {
    key: "icon",
    label: "Icon or emoji",
    type: "text",
    maxLength: 100,
    placeholder: "🌱",
  },
  {
    key: "color",
    label: "Color",
    type: "text",
    maxLength: 100,
    placeholder: "#10b981",
  },
];

export const organizationPresentation: Record<
  GoalOrganizationKind,
  OrganizationPresentation
> = {
  goalCategories: {
    label: "Categories",
    singular: "category",
    description:
      "Organize your goals into meaningful areas of your life.",
    emptyMessage:
      "Create categories such as Health, Career, Relationships or Personal Growth.",
    fields: [
      {
        key: "name",
        label: "Name",
        type: "text",
        required: true,
        maxLength: 100,
      },
      {
        key: "description",
        label: "Description",
        type: "textarea",
        maxLength: 5000,
      },
      ...appearanceFields,
    ],
  },

  goalVisions: {
    label: "Visions",
    singular: "vision",
    description:
      "Define the future you want to create for yourself.",
    emptyMessage:
      "Describe your ideal future and what you want your life to become.",
    fields: [
      {
        key: "title",
        label: "Title",
        type: "text",
        required: true,
        maxLength: 200,
      },
      {
        key: "statement",
        label: "Vision statement",
        type: "textarea",
        required: true,
        maxLength: 5000,
      },
      {
        key: "motivation",
        label: "Why this matters",
        type: "textarea",
        maxLength: 5000,
      },
      {
        key: "futureDescription",
        label: "What this future looks like",
        type: "textarea",
        maxLength: 5000,
      },
      {
        key: "reviewDate",
        label: "Review date",
        type: "date",
      },
    ],
  },

  goalValues: {
    label: "Personal Values",
    singular: "value",
    description:
      "Identify the principles that guide your decisions and goals.",
    emptyMessage:
      "Explore values such as honesty, freedom, compassion or creativity.",
    fields: [
      {
        key: "name",
        label: "Name",
        type: "text",
        required: true,
        maxLength: 100,
      },
      {
        key: "meaning",
        label: "What this value means to you",
        type: "textarea",
        required: true,
        maxLength: 5000,
      },
      {
        key: "importance",
        label: "Importance",
        type: "rating",
      },
      ...appearanceFields,
    ],
  },

  goalAspirations: {
    label: "Aspirations",
    singular: "aspiration",
    description:
      "Capture ambitions and possibilities you may want to pursue.",
    emptyMessage:
      "Save your dreams and ambitions, even if you are not ready to turn them into goals.",
    fields: [
      {
        key: "title",
        label: "Title",
        type: "text",
        required: true,
        maxLength: 200,
      },
      {
        key: "description",
        label: "Description",
        type: "textarea",
        maxLength: 5000,
      },
      {
        key: "motivation",
        label: "Why this matters",
        type: "textarea",
        maxLength: 5000,
      },
      {
        key: "reviewDate",
        label: "Review date",
        type: "date",
      },
    ],
  },
};

export function getOrganizationEntityTitle(
  entity: GoalOrganizationEntity,
): string {
  return "name" in entity
    ? entity.name
    : entity.title;
}

export function getOrganizationFieldValue(
  entity: GoalOrganizationEntity | undefined,
  key: string,
): string {
  if (!entity) return "";

  const value = Object.entries(entity).find(
    ([field]) => field === key,
  )?.[1];

  return typeof value === "string" ||
    typeof value === "number"
    ? String(value)
    : "";
}

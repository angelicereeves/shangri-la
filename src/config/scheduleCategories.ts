import type {
  ScheduleCategoryDefinition,
  ScheduleCategoryId,
} from "@/types/schedule";

export const scheduleCategories:
  ScheduleCategoryDefinition[] = [
  {
    id: "routine",
    name: "Daily routine",
    description: "Everyday routines and personal care.",
    defaultColor: "emerald",
    defaultIcon: "sun",
  },
  {
    id: "physical",
    name: "Physical wellness",
    description: "Exercise, movement and physical care.",
    defaultColor: "teal",
    defaultIcon: "dumbbell",
    linkedFeature: "physical-wellness",
  },
  {
    id: "mental",
    name: "Mental wellness",
    description: "Emotional and psychological development.",
    defaultColor: "violet",
    defaultIcon: "brain",
    linkedFeature: "mental-wellness",
  },
  {
    id: "career",
    name: "Career",
    description: "Employment and career development.",
    defaultColor: "blue",
    defaultIcon: "briefcase",
    linkedFeature: "professional-growth",
  },
  {
    id: "business",
    name: "Business",
    description: "Business responsibilities and projects.",
    defaultColor: "indigo",
    defaultIcon: "computer",
    linkedFeature: "projects",
  },
  {
    id: "learning",
    name: "Learning",
    description: "Education, study and skill development.",
    defaultColor: "cyan",
    defaultIcon: "graduation-cap",
    linkedFeature: "learning",
  },
  {
    id: "creativity",
    name: "Creativity",
    description: "Creative hobbies and artistic expression.",
    defaultColor: "fuchsia",
    defaultIcon: "palette",
    linkedFeature: "hobbies",
  },
  {
    id: "reading",
    name: "Reading",
    description: "Books, articles and personal reading.",
    defaultColor: "purple",
    defaultIcon: "book",
    linkedFeature: "reading",
  },
  {
    id: "personal",
    name: "Personal time",
    description: "Individual interests, enjoyment and free time.",
    defaultColor: "sky",
    defaultIcon: "sparkles",
    linkedFeature: "personal-growth",
  },
  {
    id: "relationship",
    name: "Relationships",
    description: "Meaningful time and connection with others.",
    defaultColor: "rose",
    defaultIcon: "heart",
    linkedFeature: "relationship",
  },
  {
    id: "journal",
    name: "Journaling",
    description: "Reflection, gratitude and personal writing.",
    defaultColor: "pink",
    defaultIcon: "notebook",
    linkedFeature: "journal",
  },
  {
    id: "hydration",
    name: "Hydration",
    description: "Water intake and hydration reminders.",
    defaultColor: "cyan",
    defaultIcon: "droplets",
    linkedFeature: "hydration",
  },
  {
    id: "nutrition",
    name: "Nutrition",
    description: "Meals, cooking and nutritional routines.",
    defaultColor: "lime",
    defaultIcon: "utensils",
  },
  {
    id: "household",
    name: "Household",
    description: "Cleaning, organizing and maintaining your home.",
    defaultColor: "teal",
    defaultIcon: "home",
  },
  {
    id: "social",
    name: "Social",
    description: "Friends, family and social activities.",
    defaultColor: "pink",
    defaultIcon: "users",
  },
  {
    id: "errands",
    name: "Errands",
    description: "Shopping, appointments and everyday tasks.",
    defaultColor: "amber",
    defaultIcon: "shopping-bag",
  },
  {
    id: "rest",
    name: "Rest and recovery",
    description: "Sleep, relaxation and restorative time.",
    defaultColor: "indigo",
    defaultIcon: "moon",
  },
  {
    id: "other",
    name: "Other",
    description: "Anything that does not fit another category.",
    defaultColor: "slate",
    defaultIcon: "activity",
  },
];

export function getScheduleCategory(
  categoryId: ScheduleCategoryId
): ScheduleCategoryDefinition {
  return (
    scheduleCategories.find(
      (category) => category.id === categoryId
    ) ?? scheduleCategories[17]
  );
}

export function getScheduleCategoryDefaults(
  categoryId: ScheduleCategoryId
) {
  const category = getScheduleCategory(categoryId);

  return {
    color: category.defaultColor,
    icon: category.defaultIcon,
  };
}
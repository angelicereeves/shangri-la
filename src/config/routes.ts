export const ROUTES = {
  HOME: "/",

  AUTH: {
    LOGIN: "/login",
    REGISTER: "/register",
    FORGOT_PASSWORD: "/forgot-password",
  },

  ONBOARDING: "/onboarding",

  DASHBOARD: "/dashboard",

  SCHEDULE: "/schedule",

  WELLNESS: {
    ROOT: "/wellness",
    PHYSICAL: "/wellness/physical",
    MENTAL: "/wellness/mental",
  },

  GROWTH: {
    ROOT: "/growth",
    PROFESSIONAL: "/growth/professional",
    PERSONAL: "/growth/personal",
  },

  HABITS: "/habits",

  GOALS: "/goals",

  JOURNAL: "/journal",

  INSIGHTS: "/insights",

  RELATIONSHIP: "/relationship",

  NOTIFICATIONS: "/notifications",


  SETTINGS: {
    ROOT: "/settings",
    APPEARANCE: "/settings/appearance",
    PROFILE: "/settings/profile",
    ACCOUNT: "/settings/account",
    DASHBOARD: "/settings/dashboard",
    WELLNESS: "/settings/wellness",
    DATA: "/settings/data",
    ABOUT: "/settings/about",
    PREFERENCES: "/settings/preferences",
    FEATURES: "/settings/features",
    PRIVACY: "/settings/privacy",
    NOTIFICATIONS: "/settings/notifications",
  },

  ADMIN: "/admin",
} as const;
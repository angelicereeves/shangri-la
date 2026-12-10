import type {
  RegionalPreferences,
} from "@/types/user";

export const LOCALE_OPTIONS = [
  { value: "en-US", label: "English — United States" },
  { value: "en-GB", label: "English — United Kingdom" },
  { value: "en-CA", label: "English — Canada" },
  { value: "en-AU", label: "English — Australia" },
  { value: "sq-AL", label: "Albanian — Albania" },
  { value: "it-IT", label: "Italian — Italy" },
  { value: "fr-FR", label: "French — France" },
  { value: "de-DE", label: "German — Germany" },
  { value: "es-ES", label: "Spanish — Spain" },
  { value: "pt-PT", label: "Portuguese — Portugal" },
  { value: "el-GR", label: "Greek — Greece" },
  { value: "ja-JP", label: "Japanese — Japan" },
] as const;

export const WEEK_START_OPTIONS = [
  { value: "monday", label: "Monday" },
  { value: "tuesday", label: "Tuesday" },
  { value: "wednesday", label: "Wednesday" },
  { value: "thursday", label: "Thursday" },
  { value: "friday", label: "Friday" },
  { value: "saturday", label: "Saturday" },
  { value: "sunday", label: "Sunday" },
] as const satisfies readonly {
  value: RegionalPreferences["weekStartsOn"];
  label: string;
}[];

export function getTimezoneOptions(
  currentTimezone: string
): string[] {
  const fallback = [
    "UTC",
    "Europe/Tirane",
    "Europe/Rome",
    "Europe/Berlin",
    "Europe/London",
    "Europe/Paris",
    "Europe/Athens",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "Asia/Tokyo",
    "Australia/Sydney",
  ];

  const supported =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : fallback;

  return Array.from(
    new Set([
      "UTC",
      ...supported,
      currentTimezone,
    ])
  ).sort((a, b) => a.localeCompare(b));
}

export function getLocaleOptions(
  currentLocale: string
): {
  value: string;
  label: string;
}[] {
  const options = [...LOCALE_OPTIONS].map(
    (option) => ({
      value: String(option.value),
      label: String(option.label),
    })
  );

  if (
    !options.some(
      (option) => option.value === currentLocale
    )
  ) {
    options.push({
      value: currentLocale,
      label: currentLocale,
    });
  }

  return options;
}

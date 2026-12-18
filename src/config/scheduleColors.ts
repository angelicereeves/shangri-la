import type {
  ScheduleColorId,
  SchedulePresetColorId,
} from "@/types/schedule";

import { isHexColor } from "@/lib/appearance/accentColor";
import { createItemColorPalette } from "@/lib/appearance/itemColor";

export interface ScheduleColorDefinition {
  id: ScheduleColorId;
  name: string;
  hex: string;
  background: string;
  foreground: string;
  border: string;
}

export const scheduleColors: Record<
  SchedulePresetColorId,
  ScheduleColorDefinition
> = {
  emerald: {
    id: "emerald",
    name: "Emerald",
    hex: "#059669",
    background: "#ecfdf5",
    foreground: "#065f46",
    border: "#a7f3d0",
  },
  teal: {
    id: "teal",
    name: "Teal",
    hex: "#0d9488",
    background: "#f0fdfa",
    foreground: "#115e59",
    border: "#99f6e4",
  },
  cyan: {
    id: "cyan",
    name: "Cyan",
    hex: "#0891b2",
    background: "#ecfeff",
    foreground: "#155e75",
    border: "#a5f3fc",
  },
  sky: {
    id: "sky",
    name: "Sky",
    hex: "#0284c7",
    background: "#f0f9ff",
    foreground: "#075985",
    border: "#bae6fd",
  },
  blue: {
    id: "blue",
    name: "Blue",
    hex: "#2563eb",
    background: "#eff6ff",
    foreground: "#1e40af",
    border: "#bfdbfe",
  },
  indigo: {
    id: "indigo",
    name: "Indigo",
    hex: "#4f46e5",
    background: "#eef2ff",
    foreground: "#3730a3",
    border: "#c7d2fe",
  },
  violet: {
    id: "violet",
    name: "Violet",
    hex: "#7c3aed",
    background: "#f5f3ff",
    foreground: "#5b21b6",
    border: "#ddd6fe",
  },
  purple: {
    id: "purple",
    name: "Purple",
    hex: "#9333ea",
    background: "#faf5ff",
    foreground: "#6b21a8",
    border: "#e9d5ff",
  },
  fuchsia: {
    id: "fuchsia",
    name: "Fuchsia",
    hex: "#c026d3",
    background: "#fdf4ff",
    foreground: "#86198f",
    border: "#f5d0fe",
  },
  pink: {
    id: "pink",
    name: "Pink",
    hex: "#db2777",
    background: "#fdf2f8",
    foreground: "#9d174d",
    border: "#fbcfe8",
  },
  rose: {
    id: "rose",
    name: "Rose",
    hex: "#e11d48",
    background: "#fff1f2",
    foreground: "#9f1239",
    border: "#fecdd3",
  },
  red: {
    id: "red",
    name: "Red",
    hex: "#dc2626",
    background: "#fef2f2",
    foreground: "#991b1b",
    border: "#fecaca",
  },
  amber: {
    id: "amber",
    name: "Amber",
    hex: "#d97706",
    background: "#fffbeb",
    foreground: "#92400e",
    border: "#fde68a",
  },
  yellow: {
    id: "yellow",
    name: "Yellow",
    hex: "#ca8a04",
    background: "#fefce8",
    foreground: "#854d0e",
    border: "#fef08a",
  },
  lime: {
    id: "lime",
    name: "Lime",
    hex: "#65a30d",
    background: "#f7fee7",
    foreground: "#3f6212",
    border: "#d9f99d",
  },
  green: {
    id: "green",
    name: "Green",
    hex: "#16a34a",
    background: "#f0fdf4",
    foreground: "#166534",
    border: "#bbf7d0",
  },
  slate: {
    id: "slate",
    name: "Slate",
    hex: "#64748b",
    background: "#f8fafc",
    foreground: "#334155",
    border: "#cbd5e1",
  },
};

export const scheduleColorOptions =
  Object.values(scheduleColors);

export function getScheduleColor(
  colorId: ScheduleColorId
): ScheduleColorDefinition {
  if (isHexColor(colorId)) {
    return {
      id: colorId,
      name: colorId.toUpperCase(),
      ...createItemColorPalette(colorId),
    };
  }

  return Object.prototype.hasOwnProperty.call(
    scheduleColors,
    colorId
  )
    ? scheduleColors[colorId as SchedulePresetColorId]
    : scheduleColors.slate;
}
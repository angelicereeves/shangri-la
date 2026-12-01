"use client";

import {
  themes,
} from "@/config/themes";

import type {
  ThemeId,
} from "@/config/themes";

import ThemeCard from "./ThemeCard";

interface ThemeSelectorProps {
  selectedTheme: ThemeId;

  onSelect: (themeId: ThemeId) => void;

  disabled?: boolean;
}

export default function ThemeSelector({
  selectedTheme,
  onSelect,
  disabled = false,
}: ThemeSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Choose your Shangri-La theme"
      className="
        grid grid-cols-1 gap-4
        sm:grid-cols-2
        xl:grid-cols-4
      "
    >
      {themes.map((theme) => (
        <ThemeCard
          key={theme.id}
          theme={theme}
          selected={
            selectedTheme === theme.id
          }
          onSelect={() => onSelect(theme.id)}
          disabled={disabled}
        />
      ))}
    </div>
  );
}
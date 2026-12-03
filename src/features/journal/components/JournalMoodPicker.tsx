"use client";

import { JOURNAL_MOOD_OPTIONS } from "@/config/journal";

import type { JournalMood } from "@/types/journal";

interface JournalMoodPickerProps {
  value: JournalMood | null;
  onChange: (mood: JournalMood | null) => void;
  disabled?: boolean;
}

export default function JournalMoodPicker({
  value,
  onChange,
  disabled = false,
}: JournalMoodPickerProps) {
  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-3"
    >
      <legend className="field-label">
        How are you feeling?
      </legend>

      <p className="text-xs leading-relaxed text-muted">
        Optional. Choose the emotion that best
        reflects how you feel right now.
      </p>

      <div className="grid grid-cols-3 gap-2">
        {JOURNAL_MOOD_OPTIONS.map((mood) => {
          const selected = value === mood.value;

          return (
            <button
              key={mood.value}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                onChange(
                  selected ? null : mood.value
                )
              }
              className={`flex min-h-[82px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border px-1 py-3 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
                selected
                  ? "border-primary bg-primary/10 text-primary ring-1 ring-primary/20"
                  : "border-border bg-surface-secondary/40 text-muted hover:border-primary/30 hover:bg-primary/5"
              }`}
            >
              <span
                aria-hidden="true"
                className="text-2xl leading-none"
              >
                {mood.emoji}
              </span>

              <span className="w-full text-center text-[11px] font-medium leading-tight [overflow-wrap:anywhere]">
                {mood.label}
              </span>
            </button>
          );
        })}
      </div>

      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs font-medium text-muted transition-colors hover:text-primary disabled:opacity-50"
        >
          Clear mood
        </button>
      )}
    </fieldset>
  );
}
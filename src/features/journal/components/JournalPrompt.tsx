"use client";

import {
  ArrowRight,
  Quote,
  Shuffle,
  Sparkles,
} from "lucide-react";

import {
  getJournalCategoryLabel,
} from "@/features/journal/utils/entries";

import type {
  JournalPrompt as JournalPromptData,
} from "@/types/journal";

interface JournalPromptProps {
  prompt: JournalPromptData;
  onWrite: (prompt: JournalPromptData) => void;
  onShuffle: () => void;
  disabled?: boolean;
}

export default function JournalPrompt({
  prompt,
  onWrite,
  onShuffle,
  disabled = false,
}: JournalPromptProps) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl border border-primary/15 bg-primary/5 p-6 sm:p-8 lg:p-10">
      {/* Decorative elements */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-24 -z-10 h-72 w-72 rounded-full bg-primary/10 blur-3xl"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 -z-10 h-56 w-56 rounded-full bg-secondary/10 blur-3xl"
      />

      <Quote
        aria-hidden="true"
        className="pointer-events-none absolute right-6 top-16 -z-10 h-28 w-28 text-primary/5 sm:right-12 sm:h-40 sm:w-40"
      />

      {/* Header */}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>

          <div>
            <p className="text-sm font-semibold text-primary">
              A moment for yourself
            </p>

            <p className="text-xs text-muted">
              Guided writing prompt
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onShuffle}
          disabled={disabled}
          className="button-ghost inline-flex items-center gap-2 text-sm disabled:opacity-50"
        >
          <Shuffle className="h-4 w-4" />

          Another prompt
        </button>
      </div>

      {/* Prompt */}

      <div className="max-w-3xl">
        <span className="mb-4 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          {getJournalCategoryLabel(
            prompt.category
          )}
        </span>

        <p className="text-xl font-medium leading-relaxed tracking-tight text-foreground sm:text-2xl lg:text-3xl">
          &ldquo;{prompt.text}&rdquo;
        </p>

        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          There is no right or wrong answer.
          Take a moment to explore whatever comes
          to mind.
        </p>
      </div>

      {/* Action */}

      <button
        type="button"
        onClick={() => onWrite(prompt)}
        disabled={disabled}
        className="button-primary mt-7 inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Write about this

        <ArrowRight className="h-4 w-4" />
      </button>
    </section>
  );
}
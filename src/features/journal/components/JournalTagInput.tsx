"use client";

import {
  useState,
  type KeyboardEvent,
} from "react";

import {
  Hash,
  Plus,
  X,
} from "lucide-react";

import {
  JOURNAL_LIMITS,
} from "@/config/journal";

interface JournalTagInputProps {
  tags: string[];
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
  disabled?: boolean;
}

export default function JournalTagInput({
  tags,
  onAdd,
  onRemove,
  disabled = false,
}: JournalTagInputProps) {
  const [input, setInput] = useState("");

  const [error, setError] =
    useState<string | null>(null);

  const limitReached =
    tags.length >= JOURNAL_LIMITS.MAX_TAGS;

  function handleAdd() {
    if (
      disabled ||
      limitReached ||
      !input.trim()
    ) {
      return;
    }

    try {
      onAdd(input);

      setInput("");
      setError(null);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to add this tag."
      );
    }
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLInputElement>
  ) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (
      event.key === "Enter" ||
      event.key === ","
    ) {
      event.preventDefault();

      handleAdd();
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor="journal-tag-input"
          className="field-label"
        >
          Tags
        </label>

        <span className="text-xs text-muted">
          {tags.length}/{JOURNAL_LIMITS.MAX_TAGS}
        </span>
      </div>

      <p className="text-xs text-muted">
        Add your own keywords to make meaningful
        entries easier to find later.
      </p>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-primary/10 bg-primary/10 px-3 py-1.5 text-sm text-primary"
            >
              <Hash className="h-3.5 w-3.5 shrink-0" />

              <span className="truncate">
                {tag}
              </span>

              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove tag ${tag}`}
                onClick={() => {
                  onRemove(tag);
                  setError(null);
                }}
                className="ml-1 rounded p-0.5 transition-colors hover:bg-primary/10 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

          <input
            id="journal-tag-input"
            type="text"
            value={input}
            disabled={disabled || limitReached}
            maxLength={
              JOURNAL_LIMITS.TAG_LENGTH + 1
            }
            placeholder={
              limitReached
                ? "Tag limit reached"
                : "Add a tag..."
            }
            onChange={(event) => {
              setInput(event.target.value);
              setError(null);
            }}
            onKeyDown={handleKeyDown}
            className="input-field w-full pl-10"
          />
        </div>

        <button
          type="button"
          disabled={
            disabled ||
            limitReached ||
            !input.trim()
          }
          onClick={handleAdd}
          className="button-secondary inline-flex shrink-0 items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />

          Add
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs text-danger"
        >
          {error}
        </p>
      )}

      <p className="text-xs text-muted">
        Press Enter or comma to add a tag.
      </p>
    </div>
  );
}
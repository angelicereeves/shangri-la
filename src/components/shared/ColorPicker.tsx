"use client";

import { useEffect, useId, useState } from "react";
import { Check } from "lucide-react";

import {
  isHexColor,
  readableForeground,
} from "@/lib/appearance/accentColor";

export interface ColorPickerPreset {
  value: string;
  color: string;
  label?: string;
}

interface ColorPickerProps {
  value: string;
  presets: readonly ColorPickerPreset[];
  onChange: (value: string) => void;
  onInvalidInputChange?: (invalid: boolean) => void;
  label?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  emptyValue?: string;
  fallbackColor?: string;
}

function equalColor(first: string, second: string) {
  return isHexColor(first) && isHexColor(second)
    ? first.toLowerCase() === second.toLowerCase()
    : first === second;
}

export default function ColorPicker({
  value,
  presets,
  onChange,
  onInvalidInputChange,
  label = "Color",
  disabled = false,
  allowCustom = true,
  allowEmpty = false,
  emptyLabel = "No color",
  emptyValue = "",
  fallbackColor = "#22c55e",
}: ColorPickerProps) {
  const id = useId();

  const [draft, setDraft] = useState<{
    source: string;
    text: string;
  } | null>(null);

  const selectedPreset = presets.find((preset) =>
    equalColor(preset.value, value),
  );

  const resolvedColor =
    selectedPreset?.color ??
    (isHexColor(value) ? value : null);

  const customText =
    draft?.source === value
      ? draft.text
      : resolvedColor ?? "";

  const invalid =
    draft?.source === value &&
    !isHexColor(draft.text);

  // Discard drafts belonging to a previous external value.
  if (draft !== null && draft.source !== value) {
    setDraft(null);
  }

  // Keep the parent validation state synchronized with
  // the currently displayed input.
  useEffect(() => {
    onInvalidInputChange?.(invalid);
  }, [invalid, onInvalidInputChange]);

  const previewColor =
    resolvedColor && isHexColor(resolvedColor)
      ? resolvedColor
      : isHexColor(fallbackColor)
        ? fallbackColor
        : "#22c55e";

  function select(next: string) {
    setDraft(null);
    onInvalidInputChange?.(false);
    onChange(next);
  }

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-3 disabled:opacity-60"
    >
      <legend className="mb-2 text-sm font-medium">
        {label}
      </legend>

      <div className="flex flex-wrap items-center gap-3">
        {presets.map((preset) => {
          const selected = equalColor(
            preset.value,
            value,
          );

          return (
            <button
              key={preset.value}
              type="button"
              disabled={disabled}
              aria-label={`Select color ${
                preset.label ?? preset.color
              }`}
              aria-pressed={selected}
              title={preset.label ?? preset.color}
              onClick={() => select(preset.value)}
              style={{
                backgroundColor: preset.color,
              }}
              className={`flex h-10 w-10 shrink-0 items-center
                justify-center rounded-full border border-border
                transition-transform hover:scale-105
                focus-visible:outline-2
                focus-visible:outline-offset-4
                focus-visible:outline-primary
                disabled:cursor-not-allowed
                disabled:hover:scale-100 ${
                  selected
                    ? "ring-2 ring-primary ring-offset-2 ring-offset-surface"
                    : ""
                }`}
            >
              {selected && (
                <Check
                  aria-hidden="true"
                  className="h-5 w-5"
                  style={{
                    color: isHexColor(preset.color)
                      ? readableForeground(preset.color)
                      : "#FFFFFF",
                  }}
                />
              )}
            </button>
          );
        })}

        {allowEmpty && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={value === emptyValue}
            onClick={() => select(emptyValue)}
            className={`rounded-xl border px-3 py-2
              text-xs font-medium transition-colors ${
                value === emptyValue
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted hover:bg-surface-secondary"
              }`}
          >
            {emptyLabel}
          </button>
        )}
      </div>

      {allowCustom && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <div className="shrink-0">
              <label
                htmlFor={`${id}-picker`}
                className="mb-2 block text-xs font-medium text-muted"
              >
                Custom color
              </label>

              <input
                id={`${id}-picker`}
                type="color"
                value={previewColor}
                disabled={disabled}
                onChange={(event) =>
                  select(event.target.value)
                }
                className="h-11 w-16 cursor-pointer
                  rounded-lg border border-border
                  bg-surface-secondary p-1
                  disabled:cursor-not-allowed"
              />
            </div>

            <div className="min-w-32 flex-1">
              <label
                htmlFor={`${id}-hex`}
                className="mb-2 block text-xs font-medium text-muted"
              >
                Hexadecimal color
              </label>

              <input
                id={`${id}-hex`}
                type="text"
                value={customText}
                placeholder="#22c55e"
                maxLength={7}
                autoComplete="off"
                spellCheck={false}
                disabled={disabled}
                aria-invalid={invalid}
                aria-describedby={
                  invalid ? `${id}-error` : undefined
                }
                onChange={(event) => {
                  const next = event.target.value;

                  if (isHexColor(next)) {
                    select(next.toLowerCase());
                  } else {
                    setDraft({
                      source: value,
                      text: next,
                    });

                    onInvalidInputChange?.(true);
                  }
                }}
                className="input-field h-11 w-full font-mono"
              />
            </div>
          </div>

          {invalid && (
            <p
              id={`${id}-error`}
              role="alert"
              className="text-xs text-danger"
            >
              Enter a valid six-digit hexadecimal color,
              such as #22c55e.
            </p>
          )}
        </div>
      )}

      <div
        aria-live="polite"
        className="flex items-center gap-2 text-xs text-muted"
      >
        {resolvedColor && (
          <span
            aria-hidden="true"
            className="h-4 w-4 rounded-full border border-border"
            style={{
              backgroundColor: resolvedColor,
            }}
          />
        )}

        {selectedPreset
          ? selectedPreset.label ?? selectedPreset.color
          : resolvedColor
            ? `Custom color · ${resolvedColor}`
            : allowEmpty && value === emptyValue
              ? emptyLabel
              : "No color selected"}
      </div>
    </fieldset>
  );
}

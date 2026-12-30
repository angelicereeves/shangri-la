"use client";

import { useId } from "react";

import ColorPicker from "@/components/shared/ColorPicker";

import {
  SCHEDULE_LIMITS,
  SCHEDULE_PRIORITIES,
} from "@/config/schedule";

import {
  ACTIVITY_CATEGORY_OPTIONS,
  ACTIVITY_COLOR_OPTIONS,
  ACTIVITY_ICON_OPTIONS,
  ACTIVITY_ICONS,
} from "@/features/schedule/utils/activityAppearance";

import type {
  ScheduleTemplateActivityFormDraft,
} from "../../client/collaboration/scheduleTemplateActivityForm";

import SharedScheduleTimingFields from "./SharedScheduleTimingFields";

interface Props {
  draft: ScheduleTemplateActivityFormDraft;
  disabled?: boolean;
  onChange: (
    draft: ScheduleTemplateActivityFormDraft,
  ) => void;
  onInvalidColorChange: (
    invalid: boolean,
  ) => void;
}

const INPUT_CLASS_NAME =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

const COLOR_PRESETS =
  ACTIVITY_COLOR_OPTIONS.map((option) => ({
    value: option.id,
    color: option.hex,
    label: option.label,
  }));

export default function SharedScheduleTemplateActivityFields({
  draft,
  disabled = false,
  onChange,
  onInvalidColorChange,
}: Props) {
  const id = useId();

  function update<
    K extends keyof ScheduleTemplateActivityFormDraft,
  >(
    field: K,
    value: ScheduleTemplateActivityFormDraft[K],
  ) {
    if (disabled) return;

    onChange({
      ...draft,
      [field]: value,
    });
  }

  const titleInvalid =
    !draft.title.trim() ||
    draft.title.length > SCHEDULE_LIMITS.activityTitle;

  const descriptionInvalid =
    draft.description.length >
    SCHEDULE_LIMITS.activityDescription;

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-6"
    >
      {/* Activity details */}

      <section className="min-w-0 space-y-4">
        <h5 className="font-semibold text-foreground">
          Activity details
        </h5>

        <div className="space-y-2">
          <label
            htmlFor={`${id}-title`}
            className="block text-sm font-medium text-foreground"
          >
            Activity title
          </label>

          <input
            id={`${id}-title`}
            type="text"
            required
            value={draft.title}
            maxLength={SCHEDULE_LIMITS.activityTitle}
            aria-invalid={titleInvalid}
            aria-describedby={`${id}-title-help`}
            placeholder="e.g. Morning walk"
            onChange={(event) =>
              update("title", event.target.value)
            }
            className={INPUT_CLASS_NAME}
          />

          <p
            id={`${id}-title-help`}
            className="text-xs text-muted"
          >
            Required · {draft.title.length} /{" "}
            {SCHEDULE_LIMITS.activityTitle}
          </p>
        </div>

        <div className="space-y-2">
          <label
            htmlFor={`${id}-description`}
            className="block text-sm font-medium text-foreground"
          >
            Description
            <span className="ml-2 text-xs font-normal text-muted">
              Optional
            </span>
          </label>

          <textarea
            id={`${id}-description`}
            value={draft.description}
            maxLength={SCHEDULE_LIMITS.activityDescription}
            rows={3}
            aria-invalid={descriptionInvalid}
            aria-describedby={`${id}-description-help`}
            placeholder="Add a description for this activity"
            onChange={(event) =>
              update("description", event.target.value)
            }
            className={`${INPUT_CLASS_NAME} resize-y`}
          />

          <p
            id={`${id}-description-help`}
            className="text-xs text-muted"
          >
            {draft.description.length} /{" "}
            {SCHEDULE_LIMITS.activityDescription}
          </p>
        </div>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <label
              htmlFor={`${id}-category`}
              className="block text-sm font-medium text-foreground"
            >
              Category
            </label>

            <select
              id={`${id}-category`}
              value={draft.category}
              onChange={(event) => {
                const option =
                  ACTIVITY_CATEGORY_OPTIONS.find(
                    (item) =>
                      item.id === event.target.value,
                  );

                if (option) {
                  update("category", option.id);
                }
              }}
              className={INPUT_CLASS_NAME}
            >
              {ACTIVITY_CATEGORY_OPTIONS.map(
                (option) => (
                  <option
                    key={option.id}
                    value={option.id}
                  >
                    {option.label}
                  </option>
                ),
              )}
            </select>
          </div>

          <div className="min-w-0 space-y-2">
            <label
              htmlFor={`${id}-priority`}
              className="block text-sm font-medium text-foreground"
            >
              Priority
            </label>

            <select
              id={`${id}-priority`}
              value={draft.priority}
              aria-describedby={`${id}-priority-help`}
              onChange={(event) => {
                const option =
                  SCHEDULE_PRIORITIES.find(
                    (item) =>
                      item.id === event.target.value,
                  );

                if (option) {
                  update("priority", option.id);
                }
              }}
              className={INPUT_CLASS_NAME}
            >
              {SCHEDULE_PRIORITIES.map(
                (option) => (
                  <option
                    key={option.id}
                    value={option.id}
                  >
                    {option.label}
                  </option>
                ),
              )}
            </select>

            <p
              id={`${id}-priority-help`}
              className="text-xs text-muted"
            >
              {
                SCHEDULE_PRIORITIES.find(
                  (option) =>
                    option.id === draft.priority,
                )?.description
              }
            </p>
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-3">
          <input
            type="checkbox"
            checked={draft.optional}
            onChange={(event) =>
              update("optional", event.target.checked)
            }
            className="mt-1 size-4 shrink-0 accent-primary"
          />

          <span>
            <span className="block text-sm font-medium text-foreground">
              Optional activity
            </span>

            <span className="mt-1 block text-xs leading-relaxed text-muted">
              This activity can be left out when time
              or energy is limited.
            </span>
          </span>
        </label>
      </section>

      {/* Timing */}

      <section className="min-w-0 space-y-4 border-t border-border pt-5">
        <h5 className="font-semibold text-foreground">
          Activity timing
        </h5>

        <SharedScheduleTimingFields
          draft={draft.timing}
          disabled={disabled}
          onChange={(timing) =>
            update("timing", timing)
          }
        />
      </section>

      {/* Appearance */}

      <section className="min-w-0 space-y-5 border-t border-border pt-5">
        <h5 className="font-semibold text-foreground">
          Activity appearance
        </h5>

        <ColorPicker
          label="Activity color"
          value={draft.color}
          presets={COLOR_PRESETS}
          disabled={disabled}
          onInvalidInputChange={onInvalidColorChange}
          onChange={(color) =>
            update(
              "color",
              color as ScheduleTemplateActivityFormDraft["color"],
            )
          }
        />

        <fieldset
          disabled={disabled}
          className="min-w-0 space-y-3"
        >
          <legend className="text-sm font-medium text-foreground">
            Activity icon
          </legend>

          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            {ACTIVITY_ICON_OPTIONS.map((option) => {
              const Icon = option.icon;
              const selected =
                draft.icon === option.id;

              return (
                <label
                  key={option.id}
                  title={option.label}
                  className={`relative flex aspect-square min-h-11 items-center justify-center rounded-xl border transition-colors focus-within:ring-2 focus-within:ring-primary ${
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted hover:border-primary/30 hover:text-foreground"
                  } ${
                    disabled
                      ? "cursor-not-allowed opacity-60"
                      : "cursor-pointer"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-icon`}
                    value={option.id}
                    checked={selected}
                    aria-label={option.label}
                    onChange={() =>
                      update("icon", option.id)
                    }
                    className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                  />

                  <Icon
                    size={21}
                    aria-hidden="true"
                  />
                </label>
              );
            })}
          </div>

          <p
            aria-live="polite"
            className="text-xs text-muted"
          >
            Selected icon:{" "}
            {ACTIVITY_ICONS[draft.icon].label}
          </p>
        </fieldset>
      </section>
    </fieldset>
  );
}

"use client";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  Plus,
  Trash2,
  LockKeyhole,
  X,
  Save,
} from "lucide-react";

import ColorPicker from "@/components/shared/ColorPicker";
import ScrollSection from "@/components/shared/ScrollSection";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  createRelationshipSchema,
} from "@/lib/validation/relationship/connections";

import {
  RELATIONSHIP_CATEGORIES,
  type RelationshipRecord,
  type RelationshipCategory,
  type RelationshipImportantDate,
} from "@/types/relationship/connections";

import type {
  CreateRelationshipInput,
} from "@/lib/validation/relationship/connections";

const colorPresets = [
  { value: "#e11d48", color: "#e11d48", label: "Rose" },
  { value: "#db2777", color: "#db2777", label: "Pink" },
  { value: "#9333ea", color: "#9333ea", label: "Purple" },
  { value: "#2563eb", color: "#2563eb", label: "Blue" },
  { value: "#0891b2", color: "#0891b2", label: "Teal" },
  { value: "#059669", color: "#059669", label: "Green" },
  { value: "#d97706", color: "#d97706", label: "Amber" },
  { value: "#64748b", color: "#64748b", label: "Slate" },
];

interface RelationshipDraft {
  name: string;
  category: RelationshipCategory;
  customCategory: string;
  description: string;
  color: string;
  icon: string;
  startDate: string;
  importantDates: RelationshipImportantDate[];
  privateNotes: string;
}

function createDraft(
  record?: RelationshipRecord,
): RelationshipDraft {
  return {
    name: record?.name ?? "",
    category: record?.category ?? "friendship",
    customCategory: record?.customCategory ?? "",
    description: record?.description ?? "",
    color: record?.color ?? "",
    icon: record?.icon ?? "",
    startDate: record?.startDate ?? "",
    importantDates: record
      ? record.importantDates.map((date) => ({ ...date }))
      : [],
    privateNotes: record?.privateNotes ?? "",
  };
}

interface RelationshipEditorProps {
  record?: RelationshipRecord;
  saving: boolean;
  error: string | null;
  onSave: (input: CreateRelationshipInput) => Promise<void>;
  onClose: () => void;
}

export default function RelationshipEditor({
  record,
  saving,
  error,
  onSave,
  onClose,
}: RelationshipEditorProps) {
  const [initial] = useState(() => createDraft(record));
  const [draft, setDraft] = useState(initial);
  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [invalidColor, setInvalidColor] = useState(false);
  const submissionLock = useRef(false);

  const dirty =
    invalidColor ||
    JSON.stringify(draft) !== JSON.stringify(initial);

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving,
    description: "Your relationship changes have not been saved.",
    isSubmissionLocked: () => submissionLock.current,
  });

  function update<Key extends keyof RelationshipDraft>(
    key: Key,
    value: RelationshipDraft[Key],
  ) {
    setDraft((previous) => ({
      ...previous,
      [key]: value,
    }));

    setValidationError(null);
  }

  function addDate() {
    if (draft.importantDates.length >= 100) return;

    update("importantDates", [
      ...draft.importantDates,
      {
        id: crypto.randomUUID(),
        label: "",
        date: "",
        repeatsAnnually: true,
      },
    ]);
  }

  function updateDate(
    id: string,
    changes: Partial<RelationshipImportantDate>,
  ) {
    update(
      "importantDates",
      draft.importantDates.map((date) =>
        date.id === id
          ? { ...date, ...changes }
          : date,
      ),
    );
  }

  async function close() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving || submissionLock.current || invalidColor) {
      return;
    }

    const result = createRelationshipSchema.safeParse({
      name: draft.name,
      category: draft.category,
      customCategory:
        draft.category === "custom"
          ? draft.customCategory
          : null,
      description: draft.description || null,
      color: draft.color || null,
      icon: draft.icon || null,
      startDate: draft.startDate || null,
      importantDates: draft.importantDates,
      privateNotes: draft.privateNotes || null,
    });

    if (!result.success) {
      setValidationError(
        result.error.issues[0]?.message ??
          "Please check your relationship details.",
      );

      return;
    }

    submissionLock.current = true;
    setValidationError(null);

    try {
      await onSave(result.data);
    } finally {
      submissionLock.current = false;
    }
  }

  return (
    <ScrollSection
      trigger={record?.id ?? "new-relationship"}
      label={record ? "Edit relationship" : "Add relationship"}
      className="surface-card space-y-6 p-5 sm:p-7"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="section-heading">
            {record ? "Edit relationship" : "New relationship"}
          </h2>

          <p className="muted-text mt-2">
            Keep track of the people and moments that matter.
          </p>
        </div>

        <button
          type="button"
          aria-label="Close relationship editor"
          className="button-ghost"
          disabled={saving}
          onClick={() => void close()}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={submit} className="space-y-6">
        <fieldset
          disabled={saving}
          className="min-w-0 space-y-6"
        >
          <div className="grid gap-5 md:grid-cols-2">
            <label>
              <span className="field-label">Name</span>
              <input
                required
                maxLength={100}
                className="input-field"
                value={draft.name}
                placeholder="Who is this relationship with?"
                onChange={(event) =>
                  update("name", event.target.value)
                }
              />
            </label>

            <label>
              <span className="field-label">Category</span>
              <select
                className="input-field capitalize"
                value={draft.category}
                onChange={(event) =>
                  update(
                    "category",
                    event.target.value as RelationshipCategory,
                  )
                }
              >
                {RELATIONSHIP_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category.charAt(0).toUpperCase() +
                      category.slice(1)}
                  </option>
                ))}
              </select>
            </label>

            {draft.category === "custom" && (
              <label>
                <span className="field-label">Custom category</span>
                <input
                  required
                  maxLength={80}
                  className="input-field"
                  value={draft.customCategory}
                  onChange={(event) =>
                    update("customCategory", event.target.value)
                  }
                />
              </label>
            )}

            <label>
              <span className="field-label">
                Relationship start date
              </span>
              <input
                type="date"
                className="input-field"
                value={draft.startDate}
                onChange={(event) =>
                  update("startDate", event.target.value)
                }
              />
            </label>
          </div>

          <label className="block">
            <span className="field-label">Description</span>
            <textarea
              rows={3}
              maxLength={2000}
              className="input-field resize-y"
              value={draft.description}
              placeholder="What makes this relationship meaningful?"
              onChange={(event) =>
                update("description", event.target.value)
              }
            />
          </label>

          <ColorPicker
            label="Relationship color"
            value={draft.color}
            presets={colorPresets}
            allowEmpty
            allowCustom
            disabled={saving}
            onInvalidInputChange={setInvalidColor}
            onChange={(value) => update("color", value)}
          />

          <section className="space-y-4 border-t border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-heading text-xl">
                  Important dates
                </h3>
                <p className="muted-text mt-1">
                  Birthdays, anniversaries and meaningful milestones.
                </p>
              </div>

              <button
                type="button"
                className="button-secondary"
                onClick={addDate}
                disabled={draft.importantDates.length >= 100}
              >
                <Plus size={16} aria-hidden="true" />
                Add date
              </button>
            </div>

            {draft.importantDates.length === 0 && (
              <p className="rounded-xl bg-surface-secondary p-4 text-sm text-muted">
                No important dates added yet.
              </p>
            )}

            {draft.importantDates.map((date) => (
              <div
                key={date.id}
                className="space-y-3 rounded-2xl border border-border p-4"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <label>
                    <span className="field-label">Event name</span>
                    <input
                      required
                      maxLength={100}
                      className="input-field"
                      value={date.label}
                      placeholder="Anniversary"
                      onChange={(event) =>
                        updateDate(date.id, {
                          label: event.target.value,
                        })
                      }
                    />
                  </label>

                  <label>
                    <span className="field-label">Date</span>
                    <input
                      required
                      type="date"
                      className="input-field"
                      value={date.date}
                      onChange={(event) =>
                        updateDate(date.id, {
                          date: event.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={date.repeatsAnnually}
                      onChange={(event) =>
                        updateDate(date.id, {
                          repeatsAnnually: event.target.checked,
                        })
                      }
                    />
                    Repeat annually
                  </label>

                  <button
                    type="button"
                    className="button-ghost text-danger"
                    aria-label={`Remove ${date.label || "important date"}`}
                    onClick={() =>
                      update(
                        "importantDates",
                        draft.importantDates.filter(
                          (item) => item.id !== date.id,
                        ),
                      )
                    }
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </section>

          <label className="block border-t border-border pt-6">
            <span className="field-label flex items-center gap-2">
              <LockKeyhole size={16} aria-hidden="true" />
              Private notes
            </span>

            <p className="muted-text mb-3">
              These notes belong to your private relationship record.
              They are not shared with your connections.
            </p>

            <textarea
              rows={5}
              maxLength={10000}
              className="input-field resize-y"
              value={draft.privateNotes}
              placeholder="Personal thoughts, memories or things to remember..."
              onChange={(event) =>
                update("privateNotes", event.target.value)
              }
            />
          </label>
        </fieldset>

        {(validationError || error) && (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger"
          >
            {validationError || error}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
          <button
            type="button"
            className="button-secondary"
            disabled={saving}
            onClick={() => void close()}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="button-primary"
            disabled={saving || invalidColor || (!!record && !dirty)}
          >
            <Save size={17} aria-hidden="true" />
            {saving
              ? "Saving..."
              : record
                ? "Save changes"
                : "Create relationship"}
          </button>
        </div>
      </form>
    </ScrollSection>
  );
}

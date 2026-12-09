"use client";

import type { GoalAssociations } from "@/types/goals";

import {
  useGoalCategories,
  useGoalVisions,
  useGoalValues,
  useGoalAspirations,
} from "../hooks/useGoalOrganization";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

import {
  getOrganizationEntityTitle,
} from "./goalOrganizationPresentation";

import type {
  GoalOrganizationEntity,
} from "@/services/goalOrganizationService";

interface GoalAssociationFieldsProps {
  value: GoalAssociations;
  onChange: (value: GoalAssociations) => void;
  disabled?: boolean;
}

interface AssociationOptionsProps {
  label: string;
  entities: readonly GoalOrganizationEntity[];
  selected: readonly string[];
  loading: boolean;
  error: string | null;
  disabled: boolean;
  onChange: (ids: string[]) => void;
  onRefresh: () => void;
}

function AssociationOptions({
  label,
  entities,
  selected,
  loading,
  error,
  disabled,
  onChange,
  onRefresh,
}: AssociationOptionsProps) {
  const available = entities.filter(
    (entity) =>
      entity.archivedAt === undefined ||
      selected.includes(entity.id),
  );

  const unavailable = selected.filter(
    (id) => !entities.some((entity) => entity.id === id),
  );

  function toggle(id: string) {
    onChange(
      selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id],
    );
  }

  return (
    <fieldset
      disabled={disabled || loading || Boolean(error)}
      className="min-w-0 space-y-3"
    >
      <legend className="text-sm font-medium">
        {label}
      </legend>

      {loading ? (
        <p className="text-sm text-muted">
          Loading...
        </p>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : (
        <>
          {available.length === 0 &&
            unavailable.length === 0 && (
              <p className="text-sm text-muted">
                No items available. Create some in
                Organization.
              </p>
            )}

          <div className="grid gap-2 sm:grid-cols-2">
            {available.map((entity) => (
              <label
                key={entity.id}
                className="flex items-start gap-3 rounded-xl border border-primary/15 p-3 text-sm"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(entity.id)}
                  disabled={
                    entity.archivedAt !== undefined &&
                    !selected.includes(entity.id)
                  }
                  onChange={() => toggle(entity.id)}
                  className="mt-0.5 accent-primary"
                />

                <span className="min-w-0 break-words">
                  {getOrganizationEntityTitle(entity)}

                  {entity.archivedAt !== undefined && (
                    <span className="ml-1 text-xs text-muted">
                      (Archived)
                    </span>
                  )}
                </span>
              </label>
            ))}

            {unavailable.map((id) => (
              <label
                key={id}
                className="flex items-start gap-3 rounded-xl border border-primary/15 p-3 text-sm"
              >
                <input
                  type="checkbox"
                  checked
                  onChange={() => toggle(id)}
                  className="mt-0.5 accent-primary"
                />

                <span className="text-muted">
                  Unavailable association — remove
                </span>
              </label>
            ))}
          </div>
        </>
      )}

      {error && (
        <button
          type="button"
          disabled={disabled}
          onClick={onRefresh}
          className="text-sm font-medium text-primary"
        >
          Retry loading
        </button>
      )}
    </fieldset>
  );
}

export default function GoalAssociationFields({
  value,
  onChange,
  disabled = false,
}: GoalAssociationFieldsProps) {
  const categories = useGoalCategories();
  const visions = useGoalVisions();
  const values = useGoalValues();
  const aspirations = useGoalAspirations();

  const categoryOptions = categories.allEntities.filter(
    (entity) =>
      entity.archivedAt === undefined ||
      entity.id === value.categoryId,
  );

  const missingCategory =
    value.categoryId !== undefined &&
    !categories.allEntities.some(
      (entity) => entity.id === value.categoryId,
    );

  return (
    <section className="space-y-5 rounded-2xl border border-primary/15 bg-primary/5 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">
          Organization
        </h2>

        <p className="mt-1 text-sm text-muted">
          Connect this goal to the areas, visions,
          values and aspirations that matter to you.
          All associations are optional.
        </p>
      </div>

      <label className={goalLabelClass}>
        Category

        <select
          value={value.categoryId ?? ""}
          disabled={
            disabled ||
            categories.loading ||
            Boolean(categories.error)
          }
          onChange={(event) =>
            onChange({
              ...value,
              categoryId: event.target.value || undefined,
            })
          }
          className={goalInputClass}
        >
          <option value="">No category</option>

          {missingCategory && value.categoryId && (
            <option value={value.categoryId}>
              Unavailable category
            </option>
          )}

          {categoryOptions.map((entity) => (
            <option key={entity.id} value={entity.id}>
              {entity.name}
              {entity.archivedAt !== undefined
                ? " (Archived)"
                : ""}
            </option>
          ))}
        </select>
      </label>

      {categories.error && (
        <div className="space-y-2 text-sm text-danger">
          <p role="alert">{categories.error}</p>

          <button
            type="button"
            disabled={disabled}
            onClick={categories.refresh}
            className="font-medium text-primary"
          >
            Retry loading categories
          </button>
        </div>
      )}

      <AssociationOptions
        label="Visions"
        entities={visions.allEntities}
        selected={value.visionIds}
        loading={visions.loading}
        error={visions.error}
        disabled={disabled}
        onRefresh={visions.refresh}
        onChange={(visionIds) =>
          onChange({ ...value, visionIds })
        }
      />

      <AssociationOptions
        label="Personal values"
        entities={values.allEntities}
        selected={value.valueIds}
        loading={values.loading}
        error={values.error}
        disabled={disabled}
        onRefresh={values.refresh}
        onChange={(valueIds) =>
          onChange({ ...value, valueIds })
        }
      />

      <AssociationOptions
        label="Aspirations"
        entities={aspirations.allEntities}
        selected={value.aspirationIds}
        loading={aspirations.loading}
        error={aspirations.error}
        disabled={disabled}
        onRefresh={aspirations.refresh}
        onChange={(aspirationIds) =>
          onChange({ ...value, aspirationIds })
        }
      />
    </section>
  );
}

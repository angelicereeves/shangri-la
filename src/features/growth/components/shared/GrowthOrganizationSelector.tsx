"use client";

import { useId } from "react";

import { Layers } from "lucide-react";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  getOrganizationReferenceKey,
  type GrowthOrganizationOption,
} from "../../shared/organizationSelection";

interface Props {
  value: GrowthOrganizationReference | null;
  options: readonly GrowthOrganizationOption[];
  disabled?: boolean;
  onChange: (
    value: GrowthOrganizationReference | null,
  ) => void;
}

export default function GrowthOrganizationSelector({
  value,
  options,
  disabled = false,
  onChange,
}: Props) {
  const id = useId();

  const selectedKey = value
    ? getOrganizationReferenceKey(value)
    : "";

  const selectedOption = options.find(
    (option) =>
      getOrganizationReferenceKey(
        option.reference,
      ) === selectedKey,
  );

  const availableOptions = options.filter(
    (option) => option.available,
  );

  return (
    <div className="min-w-0 space-y-2">
      <label
        htmlFor={id}
        className="flex items-center gap-2 text-sm font-medium"
      >
        <Layers className="h-4 w-4 text-primary" />
        Organization
      </label>

      <select
        id={id}
        value={selectedKey}
        disabled={disabled}
        className="input-field w-full"
        onChange={(event) => {
          const key = event.target.value;

          if (!key) {
            onChange(null);
            return;
          }

          const option = availableOptions.find(
            (item) =>
              getOrganizationReferenceKey(
                item.reference,
              ) === key,
          );

          if (option) {
            onChange({ ...option.reference });
          }
        }}
      >
        <option value="">
          No organization assigned
        </option>

        {value && !selectedOption?.available && (
          <option value={selectedKey} disabled>
            {selectedOption?.label ??
              "Unavailable organization"}{" "}
            (unavailable)
          </option>
        )}

        {availableOptions.map((option) => {
          const key =
            getOrganizationReferenceKey(
              option.reference,
            );

          return (
            <option key={key} value={key}>
              {option.label}
            </option>
          );
        })}
      </select>

      <p className="text-xs leading-relaxed text-muted">
        Assign this item to a domain, category or
        subcategory.
      </p>

      {availableOptions.length === 0 && (
        <p className="text-xs text-muted">
          Create organizational areas in the
          Organization workspace to use them here.
        </p>
      )}

      {value && !selectedOption?.available && (
        <p className="text-xs text-warning">
          The existing organization is unavailable.
          You can remove or replace this association.
        </p>
      )}
    </div>
  );
}

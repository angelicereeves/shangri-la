"use client";

import { useId } from "react";

import type {
  GrowthCareerDate,
  GrowthCareerDatePrecision,
} from "@/types/growth/career";

interface Props {
  label: string;
  value: GrowthCareerDate | null;
  disabled?: boolean;
  onChange: (value: GrowthCareerDate | null) => void;
}

export default function CareerDateEditor({
  label,
  value,
  disabled = false,
  onChange,
}: Props) {
  const id = useId();

  function changePrecision(
    precision: GrowthCareerDatePrecision | "",
  ) {
    if (!precision) {
      onChange(null);
      return;
    }

    const previous = value?.value ?? "";

    const next =
      precision === "year"
        ? previous.slice(0, 4)
        : precision === "month"
          ? previous.slice(0, 7)
          : previous;

    onChange({
      precision,
      value: next,
    } as GrowthCareerDate);
  }

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-3 rounded-xl border border-border p-4"
    >
      <legend className="px-1 text-sm font-medium">
        {label}
      </legend>

      <label className="block space-y-1">
        <span className="text-xs text-muted">
          Date precision
        </span>

        <select
          className="input-field w-full"
          value={value?.precision ?? ""}
          onChange={event =>
            changePrecision(
              event.target.value as
                GrowthCareerDatePrecision | "",
            )
          }
        >
          <option value="">Unknown / unspecified</option>
          <option value="year">Year only</option>
          <option value="month">Month and year</option>
          <option value="day">Exact date</option>
        </select>
      </label>

      {value && (
        <div className="space-y-1">
          <label
            htmlFor={id}
            className="text-xs text-muted"
          >
            {value.precision === "year"
              ? "Year"
              : value.precision === "month"
                ? "Month and year"
                : "Date"}
          </label>

          <input
            id={id}
            required
            className="input-field w-full"
            type={
              value.precision === "year"
                ? "text"
                : value.precision === "month"
                  ? "month"
                  : "date"
            }
            inputMode={
              value.precision === "year"
                ? "numeric"
                : undefined
            }
            maxLength={
              value.precision === "year"
                ? 4
                : undefined
            }
            pattern={
              value.precision === "year"
                ? "[0-9]{4}"
                : undefined
            }
            placeholder={
              value.precision === "year"
                ? "YYYY"
                : undefined
            }
            value={value.value}
            onChange={event =>
              onChange({
                precision: value.precision,
                value:
                  value.precision === "year"
                    ? event.target.value
                        .replace(/\D/g, "")
                        .slice(0, 4)
                    : event.target.value,
              } as GrowthCareerDate)
            }
          />
        </div>
      )}
    </fieldset>
  );
}

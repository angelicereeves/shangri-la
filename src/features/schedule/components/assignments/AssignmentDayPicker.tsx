"use client";

import { SCHEDULE_DAYS } from "@/config/schedule";
import type { DayOfWeek } from "@/types/common";

interface Props {
  value: DayOfWeek[];
  onChange: (days: DayOfWeek[]) => void;
  disabled?: boolean;
}

export default function AssignmentDayPicker({ value, onChange, disabled }: Props) {
  return <fieldset disabled={disabled} className="space-y-3">
    <legend className="field-label">Repeat on</legend>
    <div className="flex flex-wrap gap-2">
      {SCHEDULE_DAYS.map(day => <button key={day.id} type="button" aria-label={day.label} aria-pressed={value.includes(day.id)} onClick={() => onChange(SCHEDULE_DAYS.filter(item => item.id === day.id ? !value.includes(item.id) : value.includes(item.id)).map(item => item.id))} className={`min-h-11 rounded-xl border px-3 text-sm font-medium disabled:opacity-50 ${value.includes(day.id) ? "border-primary bg-primary/10 text-primary" : "border-border bg-surface-secondary text-muted"}`}>{day.shortLabel}</button>)}
    </div>
    <div className="flex flex-wrap gap-3 text-sm text-primary">
      <button type="button" onClick={() => onChange(SCHEDULE_DAYS.slice(0, 5).map(day => day.id))}>Weekdays</button>
      <button type="button" onClick={() => onChange(SCHEDULE_DAYS.slice(5).map(day => day.id))}>Weekend</button>
      <button type="button" onClick={() => onChange(SCHEDULE_DAYS.map(day => day.id))}>Every day</button>
    </div>
  </fieldset>;
}

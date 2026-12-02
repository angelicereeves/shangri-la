"use client";

import type { AssignmentDraft } from "@/features/schedule/hooks/useAssignmentDraft";
import type { ScheduleRecurrenceType } from "@/types/schedule";
import type { DateKey } from "@/types/common";
import AssignmentDayPicker from "./AssignmentDayPicker";

interface Props {
  draft: AssignmentDraft;
  today: DateKey;
  onChange: <K extends keyof AssignmentDraft>(key: K, value: AssignmentDraft[K]) => void;
  disabled?: boolean;
}

const options: { value: ScheduleRecurrenceType; label: string; description: string }[] = [
  { value: "weekly", label: "Selected weekdays", description: "Repeat on the days you choose." },
  { value: "daily", label: "Every day", description: "Use the same routine each day." },
  { value: "date-range", label: "Date range", description: "Use this routine for a limited period." },
];

export default function AssignmentRecurrencePicker({ draft, today, onChange, disabled }: Props) {
  return <fieldset disabled={disabled} className="space-y-5 rounded-2xl border border-border bg-surface p-5">
    <legend className="sr-only">Recurrence</legend>
    <h3 className="text-lg font-semibold text-foreground">When should this routine repeat?</h3>
    <div className="grid gap-3 sm:grid-cols-3">
      {options.map(option => <button type="button" key={option.value} aria-pressed={draft.type === option.value} onClick={() => onChange("type", option.value)} className={`rounded-xl border p-4 text-left ${draft.type === option.value ? "border-primary bg-primary/10" : "border-border bg-surface-secondary"}`}><span className="block text-sm font-semibold text-foreground">{option.label}</span><span className="mt-1 block text-xs text-muted">{option.description}</span></button>)}
    </div>
    {draft.type === "weekly" && <AssignmentDayPicker value={draft.daysOfWeek} onChange={days => onChange("daysOfWeek", days)} disabled={disabled} />}
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2"><span className="field-label">Start date</span><input className="input-field" type="date" min={today} value={draft.startDate} onChange={event => onChange("startDate", event.target.value as DateKey)} required /></label>
      <label className="space-y-2"><span className="field-label">End date {draft.type !== "date-range" && "(optional)"}</span><input className="input-field" type="date" min={draft.startDate || today} value={draft.endDate} onChange={event => onChange("endDate", event.target.value)} required={draft.type === "date-range"} /></label>
    </div>
    <p className="text-xs text-muted">Dates are inclusive. Existing recorded days retain their saved routines.</p>
  </fieldset>;
}

"use client";

import { SCHEDULE_DAYS } from "@/config/schedule";
import type { AssignmentDraft } from "@/features/schedule/hooks/useAssignmentDraft";
import type { CreateScheduleAssignmentInput, ScheduleAssignment, ScheduleTemplate } from "@/types/schedule";
import { addCalendarDays, doesRecurrenceApply, getApplicableAssignments } from "@/features/schedule/utils/recurrence";
import { getTotalPlannedMinutes } from "@/features/schedule/utils/activities";
import { formatScheduleDuration } from "@/features/schedule/utils/statistics";

export default function AssignmentPreview({ draft, input, templates, assignments }: { draft: AssignmentDraft; input: CreateScheduleAssignmentInput | null; templates: readonly ScheduleTemplate[]; assignments: readonly ScheduleAssignment[] }) {
  const template = templates.find(item => item.id === draft.templateId && !item.archived);
  const available = new Set(templates.filter(item => !item.archived).map(item => item.id));
  const minutes = template ? getTotalPlannedMinutes(template.activities) : 0;
  const frequency = draft.type === "weekly" ? draft.daysOfWeek.length : 7;
  const occurrences = input && template && input.enabled ? Array.from({ length: 14 }, (_, index) => addCalendarDays(input.recurrence.startDate, index)).filter(date => doesRecurrenceApply(input.recurrence, date)).map(date => {
    const competing = getApplicableAssignments(assignments, date).filter(item => available.has(item.templateId));
    const winner = competing[0];
    const blocked = winner && (winner.priority > input.priority || (winner.priority === input.priority && winner.recurrence.startDate > input.recurrence.startDate));
    return { date, status: blocked ? "Existing rule takes priority" : winner ? "May supersede existing rule" : "No competing rule" };
  }) : [];
  return <aside className="space-y-4 rounded-2xl border border-border bg-surface p-5">
    <h3 className="text-lg font-semibold">Assignment preview</h3>
    <p className="font-semibold text-primary">{template?.name ?? "No routine selected"}</p>
    <p className="text-sm text-muted">{template?.activities.length ?? 0} activities · {formatScheduleDuration(minutes)} per day</p>
    <div className="grid grid-cols-7 gap-1">{SCHEDULE_DAYS.map(day => <div key={day.id} className={`rounded-lg py-2 text-center text-xs ${draft.type !== "weekly" || draft.daysOfWeek.includes(day.id) ? "bg-primary/10 text-primary" : "bg-surface-secondary text-muted"}`}><span className="block">{day.shortLabel}</span><span>{draft.type !== "weekly" || draft.daysOfWeek.includes(day.id) ? "✓" : "—"}</span></div>)}</div>
    <dl className="space-y-2 text-sm"><div>Starts: {draft.startDate || "Not selected"}</div><div>Ends: {draft.endDate || "No end date"}</div><div>Typical full week: {formatScheduleDuration(minutes * frequency)}</div><div>Status: {draft.enabled ? "Enabled" : "Disabled"}</div><div>Priority: {draft.priority || "—"}</div></dl>
    <div className="border-t border-border pt-4"><h4 className="font-semibold">First 14 calendar days</h4><p className="mt-1 text-xs text-muted">Rule preview only. Saved daily records and date-specific overrides may take precedence. Conflicts beyond this window are not checked.</p>
    {occurrences.length ? <ul className="mt-3 space-y-2">{occurrences.map(item => <li key={item.date} className="rounded-lg bg-surface-secondary p-2 text-xs"><span className="font-medium">{item.date}</span><span className="block text-muted">{item.status}</span></li>)}</ul> : <p className="mt-3 text-sm text-muted">{draft.enabled ? "Complete the valid assignment details to preview occurrences." : "Disabled assignments do not apply."}</p>}</div>
  </aside>;
}

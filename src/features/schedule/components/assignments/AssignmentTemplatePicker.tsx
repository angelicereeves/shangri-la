"use client";

import { useState } from "react";
import type { ScheduleTemplate } from "@/types/schedule";
import { getTotalPlannedMinutes } from "@/features/schedule/utils/activities";
import { formatScheduleDuration } from "@/features/schedule/utils/statistics";
import ScheduleTemplatePicker from "../editing/ScheduleTemplatePicker";

export default function AssignmentTemplatePicker({ templates, value, onChange, disabled }: { templates: readonly ScheduleTemplate[]; value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const selected = templates.find(template => template.id === value && !template.archived);
  return <section className="space-y-4 rounded-2xl border border-border bg-surface p-5">
    <h3 className="text-lg font-semibold">Choose your routine</h3>
    {selected ? <div className="rounded-xl bg-surface-secondary p-4"><p className="font-semibold">{selected.name}</p><p className="mt-1 text-sm text-muted">{selected.activities.length} activities · {formatScheduleDuration(getTotalPlannedMinutes(selected.activities))} per day</p></div> : <p className="text-sm text-muted">Select an active template for this recurring assignment.</p>}
    <button type="button" className="button-secondary" disabled={disabled} onClick={() => setExpanded(!expanded)}>{expanded ? "Close routine picker" : selected ? "Change routine" : "Choose routine"}</button>
    {expanded && <ScheduleTemplatePicker templates={templates} initialSelectedTemplateId={value || null} submitting={disabled} context="assignment" onSelect={id => { onChange(id); setExpanded(false); }} onCancel={() => setExpanded(false)} />}
  </section>;
}

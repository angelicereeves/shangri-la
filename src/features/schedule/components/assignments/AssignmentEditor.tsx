"use client";

import { useEffect, useRef, useState } from "react";
import { useAssignmentDraft } from "@/features/schedule/hooks/useAssignmentDraft";
import { SCHEDULE_LIMITS } from "@/config/schedule";
import type { DateKey } from "@/types/common";
import type { CreateScheduleAssignmentInput, ScheduleAssignment, ScheduleTemplate } from "@/types/schedule";
import AssignmentTemplatePicker from "./AssignmentTemplatePicker";
import AssignmentRecurrencePicker from "./AssignmentRecurrencePicker";
import AssignmentPreview from "./AssignmentPreview";
import ConfirmationDialog from "../shared/ConfirmationDialog";

interface Props {
  today: DateKey;
  templates: readonly ScheduleTemplate[];
  assignments: readonly ScheduleAssignment[];
  saving?: boolean;
  onSave: (input: CreateScheduleAssignmentInput) => Promise<void>;
  onCancel: () => void;
}

export default function AssignmentEditor({ today, templates, assignments, saving = false, onSave, onCancel }: Props) {
  const { draft, change, errors, input, isDirty } = useAssignmentDraft(today);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"discard" | "save" | null>(null);
  const lock = useRef(false);
  const busy = saving || submitting;
  const available = templates.some(template => template.id === draft.templateId && !template.archived);
  useEffect(() => {
    if (!isDirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty, busy]);
  function cancel() { if (busy || lock.current) return; if (isDirty) setDialog("discard"); else onCancel(); }
  async function save() {
    if (!input || !available || busy || lock.current) return;
    lock.current = true; setSubmitting(true); setError(null);
    try { await onSave(input); setDialog(null); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to create assignment."); }
    finally { lock.current = false; setSubmitting(false); }
  }
  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><button type="button" className="button-ghost" disabled={busy} onClick={cancel}>← Back to assignments</button><h2 className="mt-2 text-2xl font-semibold">Create assignment</h2><p className="text-sm text-muted">Automate your daily routines.</p></div>{isDirty && <span className="badge">Unsaved draft</span>}</header>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><div className="min-w-0 space-y-5">
      <AssignmentTemplatePicker templates={templates} value={draft.templateId} onChange={id => change("templateId", id)} disabled={busy} />
      <AssignmentRecurrencePicker draft={draft} today={today} onChange={change} disabled={busy} />
      <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5"><legend className="sr-only">Assignment settings</legend><h3 className="text-lg font-semibold">Assignment settings</h3><label className="block space-y-2"><span className="field-label">Label (optional)</span><input className="input-field" maxLength={SCHEDULE_LIMITS.assignmentLabel} value={draft.label} onChange={event => change("label", event.target.value)} placeholder="My weekday routine" /></label><details><summary className="cursor-pointer text-sm font-medium">Advanced: priority</summary><label className="mt-3 block space-y-2"><span className="field-label">Priority (0–100)</span><input type="number" min={0} max={SCHEDULE_LIMITS.maximumAssignmentPriority} step={1} className="input-field" value={draft.priority} onChange={event => change("priority", event.target.value)} /></label><p className="mt-2 text-xs text-muted">Higher priority wins when recurring assignments overlap.</p></details><label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.enabled} onChange={event => change("enabled", event.target.checked)} className="accent-primary" /> Enable assignment</label></fieldset>
      {attempted && (!input || !available) && <div role="alert" className="rounded-xl border border-danger/20 p-4 text-sm text-danger">{!available && <p>Choose an available routine.</p>}{errors.map((message, index) => <p key={index}>{message}</p>)}</div>}
    </div><AssignmentPreview draft={draft} input={input} templates={templates} assignments={assignments} /></div>
    <footer className="flex flex-wrap justify-end gap-3 border-t border-border pt-5"><button type="button" className="button-secondary" disabled={busy} onClick={cancel}>Cancel</button><button type="button" className="button-primary" disabled={busy} onClick={() => { setAttempted(true); if (input && available) { setError(null); setDialog("save"); } }}>Create assignment</button></footer>
    {dialog && <ConfirmationDialog title={dialog === "discard" ? "Discard assignment draft?" : "Create recurring assignment?"} description={dialog === "discard" ? "Your unsaved changes will be lost." : "This rule may change unrecorded schedules from its start date. Existing daily records remain unchanged. Review potential overlaps before continuing."} confirmLabel={dialog === "discard" ? "Discard draft" : "Create assignment"} destructive={dialog === "discard"} busy={busy} error={error} onCancel={() => { if (!lock.current) setDialog(null); }} onConfirm={() => { if (dialog === "discard") onCancel(); else void save(); }} />}
  </div>;
}

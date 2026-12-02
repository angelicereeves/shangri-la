"use client";

import { useState } from "react";
import { createScheduleAssignmentSchema } from "@/lib/validation/schedule";
import type { DateKey, DayOfWeek } from "@/types/common";
import type { CreateScheduleAssignmentInput, ScheduleRecurrenceType } from "@/types/schedule";

export interface AssignmentDraft {
  templateId: string;
  label: string;
  type: ScheduleRecurrenceType;
  daysOfWeek: DayOfWeek[];
  startDate: DateKey;
  endDate: string;
  priority: string;
  enabled: boolean;
}

export function validateAssignmentDraft(draft: AssignmentDraft, today: DateKey) {
  return createScheduleAssignmentSchema.superRefine((input, context) => {
    if (input.recurrence.startDate < today) {
      context.addIssue({ code: "custom", path: ["recurrence", "startDate"], message: "Choose today or a future start date." });
    }
  }).safeParse({
    templateId: draft.templateId,
    label: draft.label.trim(),
    enabled: draft.enabled,
    priority: draft.priority.trim() === "" ? NaN : Number(draft.priority),
    recurrence: {
      type: draft.type,
      startDate: draft.startDate,
      ...(draft.type === "weekly" ? { daysOfWeek: draft.daysOfWeek } : {}),
      ...(draft.endDate ? { endDate: draft.endDate } : {}),
    },
  });
}

export function useAssignmentDraft(today: DateKey) {
  const [initial] = useState<AssignmentDraft>(() => ({ templateId: "", label: "", type: "weekly", daysOfWeek: ["monday", "tuesday", "wednesday", "thursday", "friday"], startDate: today, endDate: "", priority: "0", enabled: true }));
  const [draft, setDraft] = useState(initial);
  function change<K extends keyof AssignmentDraft>(key: K, value: AssignmentDraft[K]) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }
  const validation = validateAssignmentDraft(draft, today);
  const errors = validation.success ? [] : validation.error.issues.map(issue => issue.message);
  const input: CreateScheduleAssignmentInput | null = validation.success ? validation.data : null;
  return { draft, change, errors, input, isDirty: JSON.stringify(initial) !== JSON.stringify(draft), reset: () => setDraft(initial) };
}

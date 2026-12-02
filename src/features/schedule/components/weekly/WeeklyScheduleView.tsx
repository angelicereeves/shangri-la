"use client";

import { useState } from "react";
import { RefreshCw, AlertCircle } from "lucide-react";
import { useScheduleSelection } from "@/features/schedule/hooks/useScheduleSelection";
import { useWeeklySchedule } from "@/features/schedule/hooks/useWeeklySchedule";
import AssignmentManager from "../assignments/AssignmentManager";
import WeeklyScheduleHeader from "./WeeklyScheduleHeader";
import WeeklyScheduleOverview from "./WeeklyScheduleOverview";
import WeeklyScheduleGrid from "./WeeklyScheduleGrid";
import WeeklyScheduleSkeleton from "./WeeklyScheduleSkeleton";

export default function WeeklyScheduleView() {
  const { selectedDate, today, openDay, openTemplates } = useScheduleSelection();
  const { schedule, summary, loading, refreshing, error, refresh } = useWeeklySchedule(selectedDate);
  const [manageAssignments, setManageAssignments] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  async function retry() {
    setRefreshError(false);
    try { await refresh(); } catch { setRefreshError(true); }
  }
  if (manageAssignments) return <AssignmentManager today={today} onBack={() => setManageAssignments(false)} onOpenTemplates={openTemplates} />;
  return (
    <div className="min-w-0 space-y-6">
      <WeeklyScheduleHeader onOpenTemplates={openTemplates} />
      <button type="button" className="button-primary" onClick={() => setManageAssignments(true)}>Manage assignments</button>
      {(error || refreshError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-surface p-4">
          <AlertCircle size={20} className="text-warning" aria-hidden="true" />
          <p className="flex-1 text-sm text-foreground">{schedule ? "Some weekly information may be out of date." : "Unable to load this week."}</p>
          <button type="button" className="button-secondary" disabled={refreshing} onClick={() => void retry()}><RefreshCw size={16} aria-hidden="true" /> Retry</button>
        </div>
      )}
      {refreshing && <p role="status" className="text-sm text-muted">Updating weekly schedule…</p>}
      {loading && !schedule ? <WeeklyScheduleSkeleton /> : schedule && summary ? (
        <>
          <WeeklyScheduleOverview summary={summary} />
          <WeeklyScheduleGrid days={schedule.days} today={today} selectedDate={selectedDate} onOpenDay={openDay} />
        </>
      ) : !error && <p className="surface-card p-6 text-muted">Weekly schedule is not available yet.</p>}
    </div>
  );
}

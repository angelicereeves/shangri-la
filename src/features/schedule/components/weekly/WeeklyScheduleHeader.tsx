"use client";
import { CalendarDays } from "lucide-react";
import ScheduleDateNavigator from "../shared/ScheduleDateNavigator";

export default function WeeklyScheduleHeader({ onOpenTemplates }: { onOpenTemplates: () => void }) {
  return <div className="space-y-4">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="text-2xl font-semibold tracking-tight text-foreground">Your week at a glance</h2><p className="mt-1 text-sm text-muted">Explore your routines, planned time and recorded progress.</p></div>
      <button type="button" className="button-secondary shrink-0" onClick={onOpenTemplates}><CalendarDays size={18} aria-hidden="true" /> Template library</button>
    </header>
    <ScheduleDateNavigator />
  </div>;
}

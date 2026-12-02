import { CalendarCheck, ListChecks, Clock, Target } from "lucide-react";
import type { WeeklyScheduleSummary } from "@/features/schedule/hooks/useWeeklySchedule";
import { formatScheduleDuration } from "@/features/schedule/utils/statistics";

export default function WeeklyScheduleOverview({ summary }: { summary: WeeklyScheduleSummary }) {
  const metrics = [
    { label: "Scheduled days", value: `${summary.scheduledDays}/7`, detail: "Days with activities", Icon: CalendarCheck },
    { label: "Activities", value: summary.totalActivities, detail: `${summary.completedActivities} completed`, Icon: ListChecks },
    { label: "Planned time", value: formatScheduleDuration(summary.plannedMinutes), detail: "Across the selected week", Icon: Clock },
    { label: "Completion", value: summary.completionPercentage === null ? "—" : `${summary.completionPercentage}%`, detail: `${summary.recordedDays} recorded days · required activities`, Icon: Target },
  ];
  return <section aria-label="Weekly statistics" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
    {metrics.map(({ label, value, detail, Icon }) => <article key={label} className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-2 text-sm text-muted"><Icon size={18} className="shrink-0 text-primary" aria-hidden="true" />{label}</div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{value}</p><p className="mt-1 text-xs leading-relaxed text-muted">{detail}</p>
    </article>)}
  </section>;
}

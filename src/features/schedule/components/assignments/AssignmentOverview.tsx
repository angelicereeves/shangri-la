import type { ScheduleAssignmentSummary } from '@/features/schedule/hooks/useScheduleAssignments';
export default function AssignmentOverview({summary}: {summary: ScheduleAssignmentSummary}) {
 const items = [['Current',summary.currentAssignments],['Upcoming',summary.upcomingAssignments],['Disabled',summary.disabledAssignments],['Expired',summary.expiredAssignments]] as const;
 return <section aria-label="Assignment statistics" className="grid grid-cols-2 gap-3 xl:grid-cols-4">{items.map(([label,value])=><article key={label} className="rounded-2xl border border-border bg-surface p-5"><p className="text-sm text-muted">{label}</p><p className="mt-2 text-3xl font-semibold text-primary">{value}</p></article>)}</section>;
}
